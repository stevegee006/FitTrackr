import SwiftUI
import WidgetKit
import ActivityKit

/**
 Lock Screen and Dynamic Island presentation for a training session.

 THE KEY TRICK: `Text(timerInterval:)` and `ProgressView(timerInterval:)` run
 **in the widget process, unaided**. The app hands over an anchor date once and
 never touches it again — no background execution, no APNs, no push
 entitlement, and therefore no paid Apple Developer account needed. That covers
 both directions:

   - elapsed time counts UP from the clock anchor (`countsDown: false`);
   - rest counts DOWN to its end date.

 So every update from the app is a real change — pausing, a new set, rest
 starting or finishing — never a tick.

 Pausing uses `pauseTime:`, which freezes the display at that instant without
 the app having to stream the frozen value.

 Add this file to the WIDGET EXTENSION target only.
 */

/*
 The redesign's palette ("Liquid Glass"), defined once for the widget target.
 A Live Activity cannot use `glassEffect` in any useful way — the system draws
 the card — so this surface takes the colours only: an ink background, paper
 text, the one accent for the rest countdown and its progress, and green
 strictly for completed sets.
 */
/// The one accent: the rest countdown, its progress, the keyline.
private let accent = Color(red: 110 / 255, green: 115 / 255, blue: 245 / 255) // #6E73F5
/// Rest is the timer, and the timer is the accent — as on the phone. Kept as
/// its own name so the two can be split again without touching every call.
private let restTint = accent
/// Background ink, painted behind the Lock Screen presentation.
private let ink = Color(red: 7 / 255, green: 10 / 255, blue: 20 / 255)           // #070A14
/// Primary text on ink.
private let paper = Color(red: 238 / 255, green: 241 / 255, blue: 250 / 255)     // #EEF1FA
/// Completed sets — and nothing else.
private let done = Color(red: 74 / 255, green: 222 / 255, blue: 159 / 255)       // #4ADE9F

/**
 What to draw, given that a rest may have quietly expired.

 `isStale` is the system telling us the activity has passed the `staleDate` the
 plugin set to the end of the rest. The elapsed-time check is belt and braces
 for a render that happens between the finish line and the system noticing.
 */
private func rendered(
    _ context: ActivityViewContext<WorkoutActivityAttributes>
) -> WorkoutActivityAttributes.ContentState {
    let over = context.state.restEndsAt.map { $0 <= Date() } ?? false
    return (context.isStale || over) ? context.state.withoutRest() : context.state
}

struct WorkoutLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: WorkoutActivityAttributes.self) { context in
            LockScreenView(context: context)
                // Painted ink rather than translucent, to match the app's
                // background — and so paper text reads the same in light mode.
                .activityBackgroundTint(ink)
                .activitySystemActionForegroundColor(paper)

        } dynamicIsland: { context in
            let state = rendered(context)
            let resting = state.isResting

            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(resting ? (state.restExerciseName ?? "Rest")
                                     : context.attributes.workoutName)
                            .font(.caption).fontWeight(.semibold)
                            .lineLimit(1)
                        Text(subtitle(for: state))
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                    }
                }
                DynamicIslandExpandedRegion(.trailing) {
                    PrimaryTimer(state: state, size: 22)
                        // Without a fixed width the digits jitter as they change.
                        .frame(width: 76, alignment: .trailing)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    if let interval = state.restInterval {
                        ProgressView(timerInterval: interval, countsDown: true) {
                            EmptyView()
                        } currentValueLabel: {
                            EmptyView()
                        }
                        .tint(restTint)
                    } else {
                        SetsBar(state: state)
                    }
                }
            } compactLeading: {
                Image(systemName: resting ? "timer" : "figure.strengthtraining.traditional")
                    .foregroundStyle(resting ? restTint : accent)
            } compactTrailing: {
                PrimaryTimer(state: state, size: 13)
                    .frame(width: 48, alignment: .trailing)
            } minimal: {
                Image(systemName: resting ? "timer" : "figure.strengthtraining.traditional")
                    .foregroundStyle(resting ? restTint : accent)
            }
            .keylineTint(resting ? restTint : accent)
        }
        /**
         Opt the activity into the Apple Watch.

         Without this the watch face shows a GENERIC GREY PLACEHOLDER instead of
         our views — it is not that the layout renders badly, it is that the
         system substitutes a fallback because the activity never declared it
         supports the watch. Tapping it still worked, which is what made it look
         like a missing icon rather than a missing opt-in.

         `.small` is the watch family. `LockScreenView` branches on
         `activityFamily` and draws a tighter layout for it: the Lock Screen
         design is far too wide for a watch face slot.
         */
        .supplementalActivityFamilies([.small])
    }

    private func subtitle(for state: WorkoutActivityAttributes.ContentState) -> String {
        if state.isResting, let n = state.restSetNumber, let total = state.restTotalSets {
            return "Set \(n) of \(total) done"
        }
        if state.pausedAt != nil { return "Paused" }
        return "\(state.setsDone) of \(state.setsTotal) sets"
    }
}

/// Rest countdown when resting, session elapsed otherwise.
private struct PrimaryTimer: View {
    let state: WorkoutActivityAttributes.ContentState
    let size: CGFloat

    var body: some View {
        Group {
            if let interval = state.restInterval {
                Text(timerInterval: interval, countsDown: true)
                    .foregroundStyle(restTint)
            } else {
                // `pauseTime` freezes the readout without the app streaming it.
                Text(timerInterval: state.elapsedInterval,
                     pauseTime: state.pausedAt,
                     countsDown: false)
                    // Session time in paper; the accent belongs to rest.
                    // Paused drops to the palette's ~60% secondary paper.
                    .foregroundStyle(state.pausedAt == nil ? paper : paper.opacity(0.6))
            }
        }
        .font(.system(size: size, weight: .bold, design: .rounded))
        .monospacedDigit()
        .multilineTextAlignment(.trailing)
    }
}

private struct SetsBar: View {
    let state: WorkoutActivityAttributes.ContentState

    var body: some View {
        // Guarded: a workout with no sets yet would divide by zero.
        let fraction = state.setsTotal > 0
            ? Double(state.setsDone) / Double(state.setsTotal)
            : 0
        // Completed sets are the one place green is used.
        ProgressView(value: min(max(fraction, 0), 1))
            .tint(done)
    }
}

private struct LockScreenView: View {
    let context: ActivityViewContext<WorkoutActivityAttributes>
    /// `.small` is the Apple Watch. Same activity, very different budget.
    @Environment(\.activityFamily) private var activityFamily

    /// A rest that has already finished is not a rest — see `rendered`.
    private var state: WorkoutActivityAttributes.ContentState { rendered(context) }

    var body: some View {
        if activityFamily == .small {
            WatchView(context: context)
        } else {
            lockScreen
        }
    }

    private var lockScreen: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Label(state.isResting ? "Rest" : "Training",
                      systemImage: state.isResting
                        ? "timer" : "figure.strengthtraining.traditional")
                    .font(.caption).fontWeight(.semibold)
                    .foregroundStyle(state.isResting ? restTint : accent)
                Spacer()
                Text(context.attributes.workoutName)
                    .font(.caption2)
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
            }

            HStack(alignment: .firstTextBaseline) {
                VStack(alignment: .leading, spacing: 2) {
                    if state.isResting {
                        Text(state.restExerciseName ?? "Rest")
                            .font(.headline).lineLimit(1)
                        if let n = state.restSetNumber,
                           let total = state.restTotalSets {
                            Text("Set \(n) of \(total) done")
                                .font(.subheadline).foregroundStyle(.secondary)
                        }
                    } else {
                        Text("\(state.setsDone) of \(state.setsTotal) sets")
                            .font(.headline)
                        Text(state.pausedAt == nil ? "In progress" : "Paused")
                            .font(.subheadline).foregroundStyle(.secondary)
                    }
                }
                Spacer()
                PrimaryTimer(state: state, size: 34)
                    .frame(width: 118, alignment: .trailing)
            }

            if let interval = state.restInterval {
                ProgressView(timerInterval: interval, countsDown: true) {
                    EmptyView()
                } currentValueLabel: {
                    EmptyView()
                }
                .tint(restTint)
            } else {
                SetsBar(state: state)
            }
        }
        .padding()
        // Paper as the base, so `.secondary` derives from it.
        .foregroundStyle(paper)
    }
}

/**
 The activity on a watch face.

 A fraction of the width of the Lock Screen presentation, and read at a glance
 rather than studied — so it carries the countdown and nothing that is not the
 countdown. The exercise name earns its line only because "0:42" alone does not
 say rest from what.
 */
private struct WatchView: View {
    let context: ActivityViewContext<WorkoutActivityAttributes>

    private var state: WorkoutActivityAttributes.ContentState { rendered(context) }

    var body: some View {
        HStack(spacing: 6) {
            Image(systemName: state.isResting
                    ? "timer" : "figure.strengthtraining.traditional")
                .foregroundStyle(state.isResting ? restTint : accent)

            VStack(alignment: .leading, spacing: 0) {
                PrimaryTimer(state: state, size: 20)

                Text(state.isResting
                        ? (state.restExerciseName ?? "Rest")
                        : "\(state.setsDone)/\(state.setsTotal) sets")
                    .font(.system(size: 11))
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
            }

            Spacer(minLength: 0)
        }
        .padding(.horizontal, 6)
        .foregroundStyle(paper)
    }
}
