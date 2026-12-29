import ActivityKit
import WidgetKit
import SwiftUI

@main
struct InfantTimeWidgetBundle: WidgetBundle {
    var body: some Widget {
        InfantTimeWidgetHome()
        if #available(iOSApplicationExtension 16.2, *) {
            SleepActivityWidget()
        }
    }
}

@available(iOSApplicationExtension 16.2, *)
private struct SleepActivityWidget: Widget {
    typealias Context = ActivityViewContext<SleepAttributes>

    var body: some WidgetConfiguration {
        ActivityConfiguration(for: SleepAttributes.self) { context in
            HStack(spacing: 12) {
                Image(systemName: "moon.stars.fill").font(.title).foregroundStyle(.indigo)
                VStack(alignment: .leading, spacing: 3) {
                    title(context)
                    timer(context).font(.title.bold())
                    if #available(iOSApplicationExtension 18.0, *) {
                        startTime(context).font(.caption).foregroundStyle(.secondary)
                    }
                }
                wake(context)
            }
            .padding()
            .activityBackgroundTint(Color(uiColor: .secondarySystemBackground))
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Label("수면 중", systemImage: "moon.stars.fill").foregroundStyle(.purple)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    if #available(iOSApplicationExtension 18.0, *) {
                        startTime(context).font(.caption)
                    }
                }
                DynamicIslandExpandedRegion(.bottom) {
                    HStack {
                        VStack(alignment: .leading) {
                            title(context)
                            islandTimer(context, size: 22).font(.system(size: 22, weight: .bold))
                        }
                        wake(context)
                    }.padding(.horizontal, 8)
                }
            } compactLeading: {
                Image(systemName: "moon.stars.fill").foregroundStyle(.purple)
            } compactTrailing: {
                islandTimer(context, size: 12)
                    .font(.system(size: 12, weight: .medium))
                    .foregroundStyle(.white)
                    .frame(width: 63, height: 20)
                    .clipped()
            } minimal: {
                Image(systemName: "moon.fill").foregroundStyle(.purple)
            }
        }
    }

    private func title(_ context: Context) -> some View {
        Text(context.state.notice ?? "\(context.state.name) 수면 중")
            .font(.subheadline.bold()).lineLimit(1).privacySensitive()
    }

    private func startTime(_ context: Context) -> some View {
        Text("\(context.attributes.start, style: .time) 시작")
    }

    @ViewBuilder private func islandTimer(_ context: Context, size: CGFloat) -> some View {
        if #available(iOSApplicationExtension 18.0, *) {
            islandTimer(since: context.attributes.start, size: size)
        } else {
            timer(context)
        }
    }

    @available(iOSApplicationExtension 18.0, *)
    private func islandTimer(since start: Date, size: CGFloat) -> some View {
        let elapsed = TimeDataSource<Duration>.durationOffset(to: start)
        return HStack(spacing: 0) {
            Text(elapsed, format: .units(
                allowed: [.hours], width: .abbreviated,
                fractionalPart: .hide(rounded: .towardZero)
            ))
            .multilineTextAlignment(.trailing)
            // SwiftUI pads both fields together. Keep only the minute suffix
            // so hours can grow naturally and minutes roll over at 60.
            Text(elapsed, format: .units(
                allowed: [.hours, .minutes], width: .abbreviated,
                zeroValueUnits: .show(length: 2),
                fractionalPart: .hide(rounded: .towardZero)
            ))
            .multilineTextAlignment(.trailing)
            .frame(width: size * 6, alignment: .trailing)
            .frame(width: size * 2.4, alignment: .trailing)
            .clipped()
        }
        .environment(\.locale, Locale(identifier: "ko_KR"))
        .monospacedDigit()
        .lineLimit(1)
        .minimumScaleFactor(0.85)
    }

    private func timer(_ context: Context) -> some View {
        Group {
            if #available(iOSApplicationExtension 18.0, *) {
                Text(.currentDate, format: .timer(
                    countingUpIn: context.attributes.start ..< Date.distantFuture,
                    maxPrecision: .seconds(60)
                ))
            } else {
                // Older Live Activities cannot advance a minute-only timer.
                startTime(context)
            }
        }
        .monospacedDigit().lineLimit(1).minimumScaleFactor(0.75)
    }

    @ViewBuilder private func wake(_ context: Context) -> some View {
        if #available(iOSApplicationExtension 17.0, *) {
            Button(intent: SleepIntent("wake", context.attributes.version)) {
                Label("깨우기", systemImage: "sun.max.fill")
                    .font(.subheadline.bold()).padding(.vertical, 5)
            }.buttonStyle(.borderedProminent).tint(Color(red: 0.68, green: 0.32, blue: 0.08))
        }
    }
}
