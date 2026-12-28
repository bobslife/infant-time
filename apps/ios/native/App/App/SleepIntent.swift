import ActivityKit
import AppIntents
import Foundation
import WidgetKit

enum SleepStore {
    static let key = "todayWidgetSummary"
    static let defaults = UserDefaults(suiteName: "group.com.infanttime.app")!
    static var summary: [String: Any] { defaults.dictionary(forKey: key) ?? [:] }

    static func date(_ value: Any?) -> Date? {
        guard let string = value as? String else { return nil }
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return formatter.date(from: string) ?? ISO8601DateFormatter().date(from: string)
    }

    static func identity(_ data: [String: Any]) -> String {
        if let id = data["babyId"] as? String { return id }
        return [data["babyName"], data["babyBirthDate"]].compactMap { $0 as? String }.joined(separator: "|")
    }

    static func version(_ data: [String: Any]) -> String {
        let time = date(data["activeSleepStartedAt"] ?? data["awakeStartedAt"])?.timeIntervalSince1970 ?? 0
        return "\(identity(data))|\(data["activeSleepStartedAt"] != nil)|\(time)"
    }
}

@available(iOS 16.1, *)
struct SleepAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        let name: String
        var notice: String?
    }
    let start: Date
    let version: String
}

@available(iOS 17.0, *)
struct SleepIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "앙팡타임 수면 기록"
    static var isDiscoverable: Bool { false }
    @Parameter(title: "동작") var action: String
    @Parameter(title: "상태") var version: String

    init() {}
    init(_ action: String, _ version: String) {
        self.action = action
        self.version = version
    }

    @MainActor
    func perform() async throws -> some IntentResult {
        #if APP_TARGET
        await SleepActions.perform(action, version: version)
        #endif
        return .result()
    }
}

#if APP_TARGET
import WebKit

@MainActor
enum SleepActions {
    private static var busy = false

    static func save(_ data: [String: Any]) async {
        SleepStore.defaults.set(data, forKey: SleepStore.key)
        SleepStore.defaults.synchronize()
        WidgetCenter.shared.reloadTimelines(ofKind: "InfantTimeWidgetHome")
        if #available(iOS 16.2, *) { await reconcile() }
    }

    @available(iOS 16.2, *)
    static func reconcile() async {
        let data = SleepStore.summary
        let version = SleepStore.version(data)
        let start = SleepStore.date(data["activeSleepStartedAt"])
        let state = SleepAttributes.ContentState(name: data["babyName"] as? String ?? "아기",
                                                 notice: data["notice"] as? String)
        let content = ActivityContent(state: state, staleDate: nil)
        var found = false
        for activity in Activity<SleepAttributes>.activities {
            if activity.attributes.version == version && start != nil && !found {
                found = true
                if activity.content.state != state { await activity.update(content) }
            } else {
                await activity.end(nil, dismissalPolicy: .immediate)
            }
        }
        guard !found, let start, ActivityAuthorizationInfo().areActivitiesEnabled,
              SleepStore.version(SleepStore.summary) == version,
              !Activity<SleepAttributes>.activities.contains(where: { $0.attributes.version == version })
        else { return }
        do {
            _ = try Activity.request(attributes: SleepAttributes(start: start, version: version),
                                     content: content, pushType: nil)
        } catch {
            NSLog("Sleep Live Activity unavailable: %@", error.localizedDescription)
        }
    }

    static func perform(_ action: String, version: String) async {
        let previous = SleepStore.summary
        guard !busy, !previous.isEmpty, version == SleepStore.version(previous) else { return }
        busy = true
        defer { busy = false }
        do {
            let result = try await WidgetPage().run(previous.merging(["action": action]) { _, new in new })
            guard version == SleepStore.version(SleepStore.summary) else { return }
            await save(result)
        } catch {
            guard version == SleepStore.version(SleepStore.summary) else { return }
            var failed = previous
            failed["notice"] = "실패 · 앱 확인"
            await save(failed)
        }
    }
}

// Use only bundled JavaScript in an empty document. WebKit shares the app's
// origin and session, including Supabase's token refresh and local-only records.
@MainActor
final class WidgetPage: NSObject, WKNavigationDelegate {
    let webView: WKWebView
    private var ready: CheckedContinuation<Void, Error>?

    init(store: WKWebsiteDataStore? = nil) {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = store ?? .default()
        if #available(iOS 17.0, *) {
            configuration.preferences.inactiveSchedulingPolicy = .none
        }
        webView = WKWebView(frame: .zero, configuration: configuration)
        super.init()
        webView.navigationDelegate = self
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        ready?.resume()
        ready = nil
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        ready?.resume(throwing: error)
        ready = nil
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        ready?.resume(throwing: error)
        ready = nil
    }

    func open() async throws {
        guard let file = Bundle.main.url(forResource: "capacitor.config", withExtension: "json"),
              let config = try JSONSerialization.jsonObject(with: Data(contentsOf: file)) as? [String: Any]
        else { throw URLError(.badURL) }
        let server = config["server"] as? [String: Any]
        let origin = URL(string: server?["url"] as? String ?? "capacitor://localhost")
        try await withCheckedThrowingContinuation { continuation in
            ready = continuation
            webView.loadHTMLString("<!doctype html><title>Widget</title>", baseURL: origin)
            DispatchQueue.main.asyncAfter(deadline: .now() + 4) { [weak self] in
                self?.ready?.resume(throwing: URLError(.timedOut))
                self?.ready = nil
            }
        }
    }

    func run(_ input: [String: Any]) async throws -> [String: Any] {
        try await open()
        guard let url = Bundle.main.url(forResource: "widget-actions", withExtension: "js", subdirectory: "public")
        else { throw URLError(.fileDoesNotExist) }
        let script = try String(contentsOf: url, encoding: .utf8)
        let code = script + """

        const timeout = new Promise((_, reject) => setTimeout(() => reject(Error("timeout")), 12000));
        return JSON.stringify(await Promise.race([WidgetActions.runWidgetAction(input), timeout]));
        """
        let raw: Any? = try await withCheckedThrowingContinuation { continuation in
            webView.callAsyncJavaScript(code, arguments: ["input": input], in: nil, in: .page) {
                continuation.resume(with: $0)
            }
        }
        guard let json = raw as? String,
              var result = try JSONSerialization.jsonObject(with: Data(json.utf8)) as? [String: Any]
        else { throw URLError(.cannotParseResponse) }
        if let undo = result["undo"] as? [String: Any] {
            result["undo"] = undo.filter { !($0.value is NSNull) }
        }
        return result.filter { !($0.value is NSNull) }
    }
}
#endif
