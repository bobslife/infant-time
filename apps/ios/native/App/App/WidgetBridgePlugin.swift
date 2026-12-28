import Foundation
import Capacitor
import WidgetKit

@objc(WidgetBridgePlugin)
public class WidgetBridgePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "WidgetBridgePlugin"
    public let jsName = "WidgetBridge"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "saveSummary", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clearSummary", returnType: CAPPluginReturnPromise)
    ]

    @objc func saveSummary(_ call: CAPPluginCall) {
        guard let summary = call.getObject("summary") else {
            call.reject("요약 데이터를 받지 못했어요.")
            return
        }

        let clean = sanitizedSummary(summary)
        Task { @MainActor in
            var next = clean
            let previous = SleepStore.summary
            // Older hosted clients send the profile without its ID.
            if next["babyId"] == nil, (next["babyName"] as? String) == (previous["babyName"] as? String),
               (next["babyBirthDate"] as? String) == (previous["babyBirthDate"] as? String) {
                next["babyId"] = previous["babyId"]
            }
            if SleepStore.version(previous) == SleepStore.version(next) {
                next["undo"] = previous["undo"]
            }
            await SleepActions.save(next)
            call.resolve()
        }
    }

    @objc func clearSummary(_ call: CAPPluginCall) {
        Task { @MainActor in
            let defaults = SleepStore.defaults
            // Remove the previous widget's per-field cache without touching other group data.
            let legacyKeys = [
                "babyName", "babyBirthDate", "babyGender", "feedIntervalMinutes", "todayFeedingMl",
                "todayBreastfeedingMinutes", "todaySleepMinutes", "lastFeedAt", "lastFeedAmountMl",
                "lastFeedingMethod", "lastBreastLeftMinutes", "lastBreastRightMinutes", "lastMealAt",
                "lastMealName", "lastMealAmountG", "lastDiaperAt", "todayMealTotalG", "activeSleepStartedAt",
                "awakeStartedAt", "todayDiaperCount", "todayMealCount", "todayPlayMinutes", "todayMedicineCount",
                "todayTemperatureCount", "lastEventLabel", "lastEventTime", "todayWidgetUpdatedAt"
            ]
            legacyKeys.forEach { defaults.removeObject(forKey: $0) }
            await SleepActions.save([:])
            call.resolve()
        }
    }

    private func sanitizedSummary(_ summary: JSObject) -> [String: Any] {
        summary.reduce(into: [String: Any]()) { result, pair in
            guard !(pair.value is NSNull) else {
                return
            }

            result[pair.key] = pair.value
        }
    }

}
