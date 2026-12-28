import Foundation
import SwiftUI
import UIKit
import WidgetKit

struct InfantTimeWidgetEntry: TimelineEntry {
    var date: Date
    let babyName: String
    let babyBirthDate: String?
    let babyGender: BabyGender
    let feedIntervalMinutes: Int
    let feedingMl: Int
    let breastfeedingMinutes: Int
    let sleepMinutes: Int
    let lastFeedAt: Date?
    let lastFeedAmountMl: Int?
    let lastFeedingMethod: String
    let lastBreastLeftMinutes: Int
    let lastBreastRightMinutes: Int
    let lastMealAt: Date?
    let lastMealName: String?
    let lastMealAmountG: Int?
    let lastDiaperAt: Date?
    var peeCount: Int
    var poopCount: Int
    let mealTotalG: Int
    let activeSleepStartedAt: Date?
    let awakeStartedAt: Date?
    var updatedAt: Date?
    var version = ""
    var notice: String?
    var canUndo = false
}

struct InfantTimeWidgetProvider: TimelineProvider {
    func placeholder(in context: Context) -> InfantTimeWidgetEntry {
        InfantTimeWidgetEntry(
            date: Date(),
            babyName: "아기천사",
            babyBirthDate: "2026-05-01",
            babyGender: .boy,
            feedIntervalMinutes: 180,
            feedingMl: 720,
            breastfeedingMinutes: 24,
            sleepMinutes: 520,
            lastFeedAt: Calendar.current.date(byAdding: .minute, value: -135, to: Date()),
            lastFeedAmountMl: 120,
            lastFeedingMethod: "bottle",
            lastBreastLeftMinutes: 0,
            lastBreastRightMinutes: 0,
            lastMealAt: nil,
            lastMealName: nil,
            lastMealAmountG: 110,
            lastDiaperAt: Calendar.current.date(byAdding: .minute, value: -55, to: Date()),
            peeCount: 3,
            poopCount: 1,
            mealTotalG: 0,
            activeSleepStartedAt: nil,
            awakeStartedAt: Calendar.current.date(byAdding: .minute, value: -50, to: Date())
        )
    }

    func getSnapshot(in context: Context, completion: @escaping (InfantTimeWidgetEntry) -> Void) {
        completion(loadEntry(date: Date()))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<InfantTimeWidgetEntry>) -> Void) {
        let now = Date()
        let summary = SleepStore.summary
        let base = loadEntry(date: now, summary: summary)
        var dates = (0..<60).map { now.addingTimeInterval(Double($0 * 60)) }
        if let receipt = summary["undo"] as? [String: Any], let ms = receipt["expires"] as? Double {
            let expiry = Date(timeIntervalSince1970: ms / 1000)
            if expiry > now && expiry < dates[1] { dates.insert(expiry, at: 1) }
        }
        let entries = dates.map { date in
            var entry = base
            entry.date = date
            entry.canUndo = base.canUndo && date == now
            if !Calendar.current.isDate(now, inSameDayAs: date) {
                entry.peeCount = 0
                entry.poopCount = 0
            }
            return entry
        }
        completion(Timeline(entries: entries, policy: .after(now.addingTimeInterval(3600))))
    }

    private func loadEntry(date: Date, summary: [String: Any] = SleepStore.summary) -> InfantTimeWidgetEntry {
        let undo = summary["undo"] as? [String: Any]
        let expires = (undo?["expires"] as? Double ?? 0) / 1000
        let synced = SleepStore.date(summary["updatedAt"])
        let today = synced.map { Calendar.current.isDate($0, inSameDayAs: date) } ?? true
        let babyName = summary["babyName"] as? String ?? "앙팡타임"
        let babyBirthDate = summary["babyBirthDate"] as? String
        let babyGender = BabyGender(rawValue: summary["babyGender"] as? String ?? "boy") ?? .boy
        let feedIntervalMinutes = summary["feedIntervalMinutes"] as? Int ?? 180
        let feedingMl = summary["feedingMl"] as? Int ?? 0
        let breastfeedingMinutes = summary["breastfeedingMinutes"] as? Int ?? 0
        let sleepMinutes = summary["sleepMinutes"] as? Int ?? 0
        let lastFeedAtString = summary["lastFeedAt"] as? String
        let lastFeedAmountMl = summary["lastFeedAmountMl"] as? Int
        let lastFeedingMethod = summary["lastFeedingMethod"] as? String ?? "bottle"
        let lastBreastLeftMinutes = summary["lastBreastLeftMinutes"] as? Int ?? 0
        let lastBreastRightMinutes = summary["lastBreastRightMinutes"] as? Int ?? 0
        let lastMealAtString = summary["lastMealAt"] as? String
        let lastMealName = summary["lastMealName"] as? String
        let lastMealAmountG = summary["lastMealAmountG"] as? Int
        let lastDiaperAtString = summary["lastDiaperAt"] as? String
        let peeCount = summary["peeCount"] as? Int ?? 0
        let poopCount = summary["poopCount"] as? Int ?? 0
        let mealTotalG = summary["mealTotalG"] as? Int ?? 0
        let activeSleepStartedAtString = summary["activeSleepStartedAt"] as? String
        let awakeStartedAtString = summary["awakeStartedAt"] as? String

        return InfantTimeWidgetEntry(
            date: date,
            babyName: babyName,
            babyBirthDate: babyBirthDate,
            babyGender: babyGender,
            feedIntervalMinutes: feedIntervalMinutes > 0 ? feedIntervalMinutes : 180,
            feedingMl: feedingMl,
            breastfeedingMinutes: breastfeedingMinutes,
            sleepMinutes: sleepMinutes,
            lastFeedAt: SleepStore.date(lastFeedAtString),
            lastFeedAmountMl: lastFeedAmountMl == 0 ? nil : lastFeedAmountMl,
            lastFeedingMethod: lastFeedingMethod,
            lastBreastLeftMinutes: lastBreastLeftMinutes,
            lastBreastRightMinutes: lastBreastRightMinutes,
            lastMealAt: SleepStore.date(lastMealAtString),
            lastMealName: lastMealName,
            lastMealAmountG: lastMealAmountG,
            lastDiaperAt: SleepStore.date(lastDiaperAtString),
            peeCount: today ? peeCount : 0,
            poopCount: today ? poopCount : 0,
            mealTotalG: mealTotalG,
            activeSleepStartedAt: SleepStore.date(activeSleepStartedAtString),
            awakeStartedAt: SleepStore.date(awakeStartedAtString),
            updatedAt: synced,
            version: SleepStore.version(summary),
            notice: summary["notice"] as? String,
            canUndo: date.timeIntervalSince1970 < expires
        )
    }

}

struct InfantTimeWidgetView: View {
    var entry: InfantTimeWidgetProvider.Entry
    @Environment(\.widgetFamily) private var family

    private var model: FeedingWidgetViewModel {
        FeedingWidgetViewModel(entry: entry)
    }

    var body: some View {
        Group {
            if family == .systemSmall {
                BabyDayCard(model: model)
            } else {
                mediumBody
            }
        }
        .widgetBackground(model.palette.background)
    }

    private var mediumBody: some View {
        VStack(alignment: .leading, spacing: 4) {
            Header(model: model)
            HStack(alignment: .center, spacing: 8) {
                LatestCareSummary(model: model)
                    .frame(maxWidth: .infinity, alignment: .leading)
                SleepSummary(model: model)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            DiaperSummary(model: model)
        }
        .padding(.horizontal, WidgetTheme.Spacing.mediumPadding)
        .padding(.vertical, 6)
    }
}

private struct WidgetTheme {
    static let cardBackground = dynamicColor(light: UIColor(red: 1.0, green: 1.0, blue: 1.0, alpha: 0.72), dark: UIColor(red: 0.18, green: 0.19, blue: 0.22, alpha: 0.72))
    static let widgetBackground = Color(uiColor: .systemBackground)
    static let primaryText = Color.primary
    static let secondaryText = Color.secondary
    static let separator = Color(UIColor(red: 0.90, green: 0.90, blue: 0.92, alpha: 1.0))
    static let calm = dynamicColor(light: UIColor(red: 0.25, green: 0.58, blue: 0.74, alpha: 1.0), dark: UIColor(red: 0.43, green: 0.76, blue: 0.86, alpha: 1.0))
    static let soon = dynamicColor(light: UIColor(red: 0.79, green: 0.54, blue: 0.10, alpha: 1.0), dark: UIColor(red: 0.98, green: 0.74, blue: 0.28, alpha: 1.0))
    static let overdue = dynamicColor(light: UIColor(red: 0.88, green: 0.34, blue: 0.32, alpha: 1.0), dark: UIColor(red: 1.0, green: 0.52, blue: 0.48, alpha: 1.0))
    static let sleep = dynamicColor(light: UIColor(red: 0.43, green: 0.45, blue: 0.78, alpha: 1.0), dark: UIColor(red: 0.65, green: 0.66, blue: 0.94, alpha: 1.0))

    struct Spacing {
        static let mediumPadding: CGFloat = 16
        static let smallPadding: CGFloat = 18
        static let section: CGFloat = 8
        static let tight: CGFloat = 4
    }

    struct Radius {
        static let card: CGFloat = 30
        static let pill: CGFloat = 999
        static let bar: CGFloat = 5
    }

    fileprivate static func dynamicColor(light: UIColor, dark: UIColor) -> Color {
        Color(UIColor { traits in
            traits.userInterfaceStyle == .dark ? dark : light
        })
    }
}

enum BabyGender: String {
    case boy
    case girl
}

private struct WidgetPalette {
    let background: Color
    let accent: Color
    let accentSoft: Color
    let profileBorder: Color

    static func palette(for gender: BabyGender) -> WidgetPalette {
        switch gender {
        case .boy:
            return WidgetPalette(
                background: WidgetTheme.widgetBackground,
                accent: WidgetTheme.dynamicColor(light: UIColor(red: 0.27, green: 0.58, blue: 0.78, alpha: 1.0), dark: UIColor(red: 0.50, green: 0.78, blue: 0.92, alpha: 1.0)),
                accentSoft: WidgetTheme.dynamicColor(light: UIColor(red: 0.78, green: 0.90, blue: 0.98, alpha: 1.0), dark: UIColor(red: 0.16, green: 0.27, blue: 0.34, alpha: 1.0)),
                profileBorder: WidgetTheme.dynamicColor(light: UIColor(red: 0.65, green: 0.84, blue: 0.95, alpha: 1.0), dark: UIColor(red: 0.34, green: 0.55, blue: 0.68, alpha: 1.0))
            )
        case .girl:
            return WidgetPalette(
                background: WidgetTheme.widgetBackground,
                accent: WidgetTheme.dynamicColor(light: UIColor(red: 0.86, green: 0.42, blue: 0.59, alpha: 1.0), dark: UIColor(red: 1.0, green: 0.63, blue: 0.76, alpha: 1.0)),
                accentSoft: WidgetTheme.dynamicColor(light: UIColor(red: 1.0, green: 0.82, blue: 0.89, alpha: 1.0), dark: UIColor(red: 0.36, green: 0.18, blue: 0.25, alpha: 1.0)),
                profileBorder: WidgetTheme.dynamicColor(light: UIColor(red: 0.96, green: 0.70, blue: 0.82, alpha: 1.0), dark: UIColor(red: 0.68, green: 0.38, blue: 0.51, alpha: 1.0))
            )
        }
    }
}

private enum FeedUrgency {
    case calm
    case soon
    case overdue
    case empty

    var color: Color {
        switch self {
        case .calm:
            return WidgetTheme.calm
        case .soon:
            return WidgetTheme.soon
        case .overdue:
            return WidgetTheme.overdue
        case .empty:
            return WidgetTheme.secondaryText
        }
    }
}

private struct FeedingWidgetViewModel {
    let entry: InfantTimeWidgetEntry
    let ageDays: Int?
    let birthDate: Date?
    let elapsedFeedMinutes: Int?
    let remainingFeedMinutes: Int?
    let urgency: FeedUrgency
    let sleepAnchorDate: Date?
    let sleepDurationMinutes: Int?
    let isSleeping: Bool
    let palette: WidgetPalette

    init(entry: InfantTimeWidgetEntry) {
        self.entry = entry
        self.birthDate = Self.parseBirthDate(entry.babyBirthDate)
        self.ageDays = Self.calculateAgeDays(birthDate: birthDate, now: entry.date)
        self.palette = WidgetPalette.palette(for: entry.babyGender)

        if let lastFeedAt = entry.lastFeedAt {
            let elapsed = max(0, Int(entry.date.timeIntervalSince(lastFeedAt) / 60))
            let remaining = entry.feedIntervalMinutes - elapsed
            self.elapsedFeedMinutes = elapsed
            self.remainingFeedMinutes = remaining

            if remaining <= 0 {
                self.urgency = .overdue
            } else if remaining <= 30 {
                self.urgency = .soon
            } else {
                self.urgency = .calm
            }
        } else {
            self.elapsedFeedMinutes = nil
            self.remainingFeedMinutes = nil
            self.urgency = .empty
        }

        self.isSleeping = entry.activeSleepStartedAt != nil
        if let activeSleepStartedAt = entry.activeSleepStartedAt {
            self.sleepAnchorDate = activeSleepStartedAt
            self.sleepDurationMinutes = max(0, Int(entry.date.timeIntervalSince(activeSleepStartedAt) / 60))
        } else if let awakeStartedAt = entry.awakeStartedAt {
            self.sleepAnchorDate = awakeStartedAt
            self.sleepDurationMinutes = max(0, Int(entry.date.timeIntervalSince(awakeStartedAt) / 60))
        } else {
            self.sleepAnchorDate = nil
            self.sleepDurationMinutes = nil
        }
    }

    var babyName: String {
        entry.babyName.isEmpty ? "아기" : entry.babyName
    }

    var profileImageName: String {
        entry.babyGender == .girl ? "default-profile-girl" : "default-profile-boy"
    }

    var urgencyColor: Color {
        switch urgency {
        case .calm:
            return palette.accent
        case .soon:
            return WidgetTheme.soon
        case .overdue:
            return WidgetTheme.overdue
        case .empty:
            return WidgetTheme.secondaryText
        }
    }

    var ageDaysText: String {
        guard let ageDays else {
            return "생후 -일"
        }
        return "생후 \(ageDays)일"
    }

    var birthDateText: String {
        guard let birthDate else {
            return "생일 미등록"
        }

        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "ko_KR")
        formatter.dateFormat = "M월 d일 출생"
        return formatter.string(from: birthDate)
    }

    var compactBirthDateText: String {
        guard let birthDate else {
            return "생일 미등록"
        }

        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "ko_KR")
        formatter.dateFormat = "yyyy.MM.dd 출생"
        return formatter.string(from: birthDate)
    }

    var nextMilestoneText: String {
        guard let ageDays else {
            return "오늘의 기록을 남겨보세요"
        }

        let milestones = [50, 100, 365]
        if let next = milestones.first(where: { $0 > ageDays }) {
            let remainingDays = next - ageDays
            if next == 365 {
                return "첫돌 D-\(remainingDays)"
            }

            return "\(next)일 D-\(remainingDays)"
        }

        if ageDays == 365 {
            return "오늘 첫돌이에요"
        }

        guard let birthDate else {
            return "다음 생일을 기다리고 있어요"
        }

        let daysUntilBirthday = Self.daysUntilNextBirthday(birthDate: birthDate, now: entry.date)
        return "\(daysUntilBirthday)일 후 생일이에요"
    }

    var countdownText: String {
        guard let remainingFeedMinutes else {
            return "첫 수유를 기록해 주세요"
        }

        if remainingFeedMinutes <= 0 {
            return "\(Self.formatDuration(abs(remainingFeedMinutes))) 지났어요"
        }

        return "\(Self.formatDuration(remainingFeedMinutes)) 남았어요"
    }

    var nextFeedCountdownText: String {
        guard let nextFeedDueAt else {
            return countdownText
        }

        let difference = nextFeedDueAt.timeIntervalSince(entry.date)
        let totalMinutes = Int(abs(difference) / 60)
        let hours = totalMinutes / 60
        let minutes = totalMinutes % 60
        let direction = difference > 0 ? "후" : "전"
        return "\(hours)시간 \(String(format: "%02d", minutes))분 \(direction)"
    }

    var elapsedFeedText: String {
        guard let elapsedFeedMinutes else {
            return "수유 기록 없음"
        }

        return "마지막 수유 후 \(Self.formatDuration(elapsedFeedMinutes)) 경과"
    }

    var lastFeedTimeText: String {
        guard let lastFeedAt = entry.lastFeedAt else {
            return "기록 없음"
        }

        return Self.formatClockTime(lastFeedAt)
    }

    var todayFeedingValueText: String {
        "\(entry.feedingMl)ml / \(entry.breastfeedingMinutes)분"
    }

    var lastFeedMetricTitle: String {
        entry.lastFeedingMethod == "breast" ? "마지막 모유 시간" : "마지막 분유 시간"
    }

    var hasFeeds: Bool {
        entry.lastFeedAt != nil
    }

    var hasMeals: Bool {
        entry.lastMealAt != nil
    }

    var latestCareIsMeal: Bool {
        guard let lastMealAt = entry.lastMealAt else {
            return false
        }
        guard let lastFeedAt = entry.lastFeedAt else {
            return true
        }
        return lastMealAt > lastFeedAt
    }

    var latestCareAt: Date? {
        if latestCareIsMeal {
            return entry.lastMealAt
        }
        return entry.lastFeedAt
    }

    var latestCareTitle: String {
        guard latestCareAt != nil else {
            return "수유 / 이유식"
        }
        return latestCareIsMeal ? "마지막 이유식" : "마지막 수유"
    }

    var latestCareSymbol: String {
        guard latestCareAt != nil else {
            return "🍼"
        }
        return latestCareIsMeal ? "🥄" : "🍼"
    }

    var latestCareElapsedText: String {
        guard let latestCareAt else {
            return "기록 전"
        }
        let elapsed = max(0, Int(entry.date.timeIntervalSince(latestCareAt) / 60))
        return "\(Self.formatDuration(elapsed)) 전"
    }

    var latestCareDetailText: String {
        guard latestCareAt != nil else {
            return "기록이 없어요"
        }

        if latestCareIsMeal {
            let name = entry.lastMealName?.trimmingCharacters(in: .whitespacesAndNewlines)
            let mealName = (name?.isEmpty == false ? name : nil) ?? "이유식"
            if let amount = entry.lastMealAmountG, amount > 0 {
                return "\(mealName) · \(amount)g"
            }
            return mealName
        }

        if entry.lastFeedingMethod == "breast" {
            let minutes = entry.lastBreastLeftMinutes + entry.lastBreastRightMinutes
            return minutes > 0 ? "모유 수유 · \(minutes)분" : "모유 수유"
        }
        if let amount = entry.lastFeedAmountMl, amount > 0 {
            return "분유 · \(amount)ml"
        }
        return "수유 기록"
    }

    var lastMealElapsedText: String {
        guard let lastMealAt = entry.lastMealAt else {
            return "이유식 기록 없음"
        }

        let elapsed = max(0, Int(entry.date.timeIntervalSince(lastMealAt) / 60))
        return "\(Self.formatDuration(elapsed)) 전"
    }

    var lastMealTimeText: String {
        guard let lastMealAt = entry.lastMealAt else {
            return "기록 없음"
        }

        return Self.formatClockTime(lastMealAt)
    }

    var sleepStateText: String {
        isSleeping ? "수면 중" : "깨어있음"
    }

    var sleepSummaryText: String {
        guard let sleepDurationMinutes else {
            return isSleeping ? "수면중" : "깨어있음"
        }

        if isSleeping {
            return "수면 중 · \(Self.formatDuration(sleepDurationMinutes))"
        }

        return "깨어 있음 · \(Self.formatDuration(sleepDurationMinutes))"
    }

    var sleepMetricValue: String {
        guard let sleepDurationMinutes else {
            return isSleeping ? "수면중" : "깨어있음"
        }

        return Self.formatDuration(sleepDurationMinutes)
    }

    var sleepDurationText: String {
        guard let sleepDurationMinutes else {
            return "시간 정보 없음"
        }
        return Self.formatDuration(sleepDurationMinutes)
    }

    var diaperSummaryText: String {
        guard let lastDiaperAt = entry.lastDiaperAt else {
            return "기록 전"
        }
        let elapsed = max(0, Int(entry.date.timeIntervalSince(lastDiaperAt) / 60))
        return "마지막 교체 · \(Self.formatDuration(elapsed)) 전"
    }

    var lastDiaperElapsedText: String {
        guard let lastDiaperAt = entry.lastDiaperAt else {
            return "교체 기록 없음"
        }
        let elapsed = max(0, Int(entry.date.timeIntervalSince(lastDiaperAt) / 60))
        return "마지막 교체 · \(Self.formatDuration(elapsed)) 전"
    }

    var feedIntervalText: String {
        Self.formatDuration(entry.feedIntervalMinutes)
    }

    var nextFeedDueAt: Date? {
        guard let lastFeedAt = entry.lastFeedAt else {
            return nil
        }

        return Calendar.current.date(byAdding: .minute, value: entry.feedIntervalMinutes, to: lastFeedAt)
    }

    static func formatDuration(_ minutes: Int) -> String {
        if minutes < 60 {
            return "\(minutes)분"
        }

        let hours = minutes / 60
        let remainingMinutes = minutes % 60

        if remainingMinutes == 0 {
            return "\(hours)시간"
        }

        return "\(hours)시간 \(remainingMinutes)분"
    }

    private static func formatClockTime(_ date: Date) -> String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "ko_KR")
        formatter.dateFormat = "a h:mm"
        return formatter.string(from: date)
    }

    private static func parseBirthDate(_ value: String?) -> Date? {
        guard let value else {
            return nil
        }

        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter.date(from: value)
    }

    private static func calculateAgeDays(birthDate: Date?, now: Date) -> Int? {
        guard let birthDate else {
            return nil
        }

        let calendar = Calendar.current
        let birthStart = calendar.startOfDay(for: birthDate)
        let todayStart = calendar.startOfDay(for: now)
        return max(0, calendar.dateComponents([.day], from: birthStart, to: todayStart).day ?? 0) + 1
    }

    private static func daysUntilNextBirthday(birthDate: Date, now: Date) -> Int {
        let calendar = Calendar.current
        let today = calendar.startOfDay(for: now)
        let birthComponents = calendar.dateComponents([.month, .day], from: birthDate)
        let currentYear = calendar.component(.year, from: today)

        var nextBirthdayComponents = DateComponents()
        nextBirthdayComponents.year = currentYear
        nextBirthdayComponents.month = birthComponents.month
        nextBirthdayComponents.day = birthComponents.day

        var nextBirthday = calendar.date(from: nextBirthdayComponents) ?? today
        if nextBirthday < today {
            nextBirthdayComponents.year = currentYear + 1
            nextBirthday = calendar.date(from: nextBirthdayComponents) ?? today
        }

        return max(0, calendar.dateComponents([.day], from: today, to: nextBirthday).day ?? 0)
    }
}

private struct Header: View {
    let model: FeedingWidgetViewModel

    var body: some View {
        HStack(spacing: 5) {
            ProfileImage(model: model, size: 26)
            Text(model.babyName).font(.system(size: 15, weight: .bold))
                .lineLimit(1).minimumScaleFactor(0.7)
            Text(model.ageDaysText).font(.caption2).foregroundStyle(.secondary)
            Spacer(minLength: 0)
            SyncLabel(entry: model.entry)
            RefreshControl(entry: model.entry)
        }
    }
}

private struct SyncLabel: View {
    let entry: InfantTimeWidgetEntry
    var body: some View {
        Group {
            if #available(iOSApplicationExtension 17.0, *), entry.canUndo, entry.notice == nil {
                Button(intent: SleepIntent("undo", entry.version)) {
                    Label("취소", systemImage: "arrow.uturn.backward")
                        .font(.system(size: 11, weight: .bold)).foregroundStyle(Color.indigo)
                        .padding(.horizontal, 5).frame(minHeight: 24)
                        .background(Color.indigo.opacity(0.12), in: Capsule())
                }.buttonStyle(.plain)
                    .accessibilityLabel(entry.activeSleepStartedAt == nil ? "깨우기 취소" : "수면 시작 취소")
            } else if let notice = entry.notice {
                Text(notice).foregroundStyle(.orange)
            } else if let updated = entry.updatedAt {
                if Calendar.current.isDate(updated, inSameDayAs: entry.date) {
                    Text(updated.formatted(.dateTime.hour().minute().locale(Locale(identifier: "ko_KR"))))
                } else {
                    Text(updated, style: .date)
                }
            }
        }
        .font(.system(size: 10, weight: .medium)).foregroundStyle(.secondary)
        .lineLimit(1).minimumScaleFactor(0.7)
    }
}

private struct RefreshControl: View {
    let entry: InfantTimeWidgetEntry
    var body: some View {
        if #available(iOSApplicationExtension 17.0, *), entry.updatedAt != nil {
            Button(intent: SleepIntent("refresh", entry.version)) {
                Image(systemName: "arrow.clockwise").font(.system(size: 14, weight: .semibold))
                    .frame(width: 30, height: 30).background(.secondary.opacity(0.12), in: Circle())
            }.buttonStyle(.plain).accessibilityLabel("기록 새로고침")
        }
    }
}

private struct ProfileImage: View {
    let model: FeedingWidgetViewModel
    let size: CGFloat

    private var image: UIImage? {
        if let url = Bundle.main.url(forResource: model.profileImageName, withExtension: "png"),
           let image = UIImage(contentsOfFile: url.path) {
            return image
        }

        return UIImage(named: model.profileImageName)
    }

    var body: some View {
        Group {
            if let image {
                Image(uiImage: image)
                    .resizable()
                    .scaledToFill()
            } else {
                Circle()
                    .fill(model.palette.accentSoft)
                    .overlay(
                        Text(String(model.babyName.prefix(1)))
                            .font(.system(size: size * 0.42, weight: .bold, design: .rounded))
                            .foregroundStyle(model.palette.accent)
                    )
            }
        }
        .frame(width: size, height: size)
        .clipShape(Circle())
        .overlay(
            Circle()
                .stroke(model.palette.profileBorder, lineWidth: 1.5)
        )
        .shadow(color: model.palette.accent.opacity(0.16), radius: 5, x: 0, y: 2)
    }
}

private struct LatestCareSummary: View {
    let model: FeedingWidgetViewModel

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 5) {
                Text(model.latestCareSymbol)
                    .font(.system(size: 12))
                    .foregroundStyle(model.palette.accent)
                Text(model.latestCareTitle)
                    .font(.system(size: 10, weight: .semibold, design: .rounded))
                    .foregroundStyle(WidgetTheme.secondaryText)
            }

            Text(model.latestCareElapsedText)
                .font(.system(size: 18, weight: .bold, design: .rounded))
                .monospacedDigit()
                .foregroundStyle(model.palette.accent)
                .lineLimit(1)
                .minimumScaleFactor(0.7)

            Text(model.latestCareIsMeal || !model.hasFeeds ? model.latestCareDetailText : model.lastFeedTimeText + " · " + model.latestCareDetailText)
                .font(.system(size: 10, weight: .medium, design: .rounded))
                .foregroundStyle(WidgetTheme.secondaryText)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
            if let due = model.nextFeedDueAt {
                HStack(spacing: 3) {
                    Text("다음 수유")
                    Text(due.formatted(.dateTime.hour().minute().locale(Locale(identifier: "ko_KR"))))
                    if let minutes = model.remainingFeedMinutes {
                        Text(minutes > 0 ? "· \(minutes)분 후" : minutes == 0 ? "· 지금" : "· \(-minutes)분 지남")
                    }
                }.font(.system(size: 11, weight: .semibold)).foregroundStyle(model.urgencyColor)
                    .lineLimit(1).minimumScaleFactor(0.7)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

private struct SleepSummary: View {
    let model: FeedingWidgetViewModel
    var compact = false

    private var tint: Color {
        model.isSleeping ? Color(red: 0.67, green: 0.32, blue: 0.09) : Color(red: 0.37, green: 0.35, blue: 0.74)
    }

    var body: some View {
        let entry = model.entry
        VStack(spacing: 5) {
            Text(model.sleepSummaryText)
                .font(.system(size: 12, weight: .semibold))
                .lineLimit(1).minimumScaleFactor(0.72)
            if #available(iOSApplicationExtension 17.0, *), entry.updatedAt != nil {
                Button(intent: SleepIntent(model.isSleeping ? "wake" : "start", entry.version)) {
                    Label(model.isSleeping ? "깨우기" : "수면 시작",
                          systemImage: model.isSleeping ? "sun.max.fill" : "moon.fill")
                        .font(.system(size: 14, weight: .bold)).lineLimit(1).minimumScaleFactor(0.75)
                        .frame(maxWidth: .infinity, minHeight: 34)
                        .foregroundStyle(.white).background(tint, in: Capsule())
                }.buttonStyle(.plain)
            } else {
                Text("앱에서 기록하기").font(.caption2).foregroundStyle(.secondary)
            }
        }
        .frame(maxWidth: .infinity)
        .padding(compact ? 0 : 8)
        .background(tint.opacity(compact ? 0 : 0.12), in: RoundedRectangle(cornerRadius: 16))
    }
}

private struct DiaperSummary: View {
    let model: FeedingWidgetViewModel

    var body: some View {
        HStack(spacing: 7) {
            HStack(spacing: 3) {
                DiaperIcon()
                    .frame(width: 16, height: 13)
                Text("오늘 기저귀")
                    .font(.system(size: 10, weight: .semibold, design: .rounded))
                    .foregroundStyle(WidgetTheme.secondaryText)
            }
            HStack(spacing: 3) {
                Image(systemName: "drop.fill")
                    .font(.system(size: 10, weight: .bold))
                    .foregroundStyle(Color(red: 0.94, green: 0.72, blue: 0.12))
                Text("\(model.entry.peeCount)")
                    .font(.system(size: 11, weight: .semibold, design: .rounded))
                    .foregroundStyle(WidgetTheme.primaryText)
            }
            HStack(spacing: 3) {
                Text("💩")
                    .font(.system(size: 10))
                Text("\(model.entry.poopCount)")
                    .font(.system(size: 11, weight: .semibold, design: .rounded))
                    .foregroundStyle(WidgetTheme.primaryText)
            }
            Spacer(minLength: 0)
            Text(model.lastDiaperElapsedText)
                .font(.system(size: 10, weight: .medium, design: .rounded))
                .foregroundStyle(WidgetTheme.secondaryText)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
        }
        .padding(.horizontal, 9)
        .padding(.vertical, 5)
        .background(model.palette.accentSoft.opacity(0.18), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
    }
}

private struct DiaperIcon: View {
    private struct DiaperShape: Shape {
        func path(in rect: CGRect) -> Path {
            var path = Path()
            path.move(to: CGPoint(x: rect.minX + rect.width * 0.08, y: rect.minY + rect.height * 0.12))
            path.addLine(to: CGPoint(x: rect.minX + rect.width * 0.92, y: rect.minY + rect.height * 0.12))
            path.addLine(to: CGPoint(x: rect.minX + rect.width * 0.82, y: rect.minY + rect.height * 0.52))
            path.addQuadCurve(
                to: CGPoint(x: rect.minX + rect.width * 0.18, y: rect.minY + rect.height * 0.52),
                control: CGPoint(x: rect.midX, y: rect.maxY + rect.height * 0.10)
            )
            path.closeSubpath()
            return path
        }
    }

    var body: some View {
        DiaperShape()
            .fill(Color.white)
            .overlay(DiaperShape().stroke(WidgetTheme.secondaryText.opacity(0.7), lineWidth: 0.8))
            .overlay(alignment: .top) {
                Rectangle()
                    .fill(WidgetTheme.secondaryText.opacity(0.55))
                    .frame(height: 0.8)
                    .padding(.horizontal, 2)
                    .padding(.top, 3)
            }
    }
}

private struct BabyDayCard: View {
    let model: FeedingWidgetViewModel

    var body: some View {
        VStack(spacing: 3) {
            HStack(spacing: 4) {
                ProfileImage(model: model, size: 24)
                Text(model.babyName).font(.system(size: 14, weight: .bold)).lineLimit(1).minimumScaleFactor(0.7)
                Spacer(minLength: 0)
                RefreshControl(entry: model.entry)
            }
            HStack(spacing: 4) {
                Text(model.ageDaysText).font(.system(size: 15, weight: .bold))
                SyncLabel(entry: model.entry)
            }.lineLimit(1).minimumScaleFactor(0.7)
            Text(model.birthDateText.replacingOccurrences(of: " 출생", with: "생") + " · " +
                model.nextMilestoneText)
                .font(.system(size: 10)).foregroundStyle(.secondary)
                .lineLimit(1).minimumScaleFactor(0.72)
            SleepSummary(model: model, compact: true)
        }
        .padding(.horizontal, 12)
    }
}

private extension View {
    @ViewBuilder
    func widgetBackground(_ color: Color) -> some View {
        if #available(iOSApplicationExtension 17.0, *) {
            self.containerBackground(color, for: .widget)
        } else {
            self.background(color)
        }
    }
}

struct InfantTimeWidgetHome: Widget {
    let kind: String = "InfantTimeWidgetHome"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: InfantTimeWidgetProvider()) { entry in
            InfantTimeWidgetView(entry: entry)
        }
        .configurationDisplayName("앙팡타임")
        .description("오늘의 수유, 이유식과 수면 기록을 확인해요.")
        .supportedFamilies([.systemSmall, .systemMedium])
        .contentMarginsDisabled()
    }
}
