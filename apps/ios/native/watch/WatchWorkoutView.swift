import SwiftUI

/**
 What you see on the wrist mid-set: the rest countdown when one is running,
 otherwise heart rate, elapsed and active calories.

 Rest takes over the whole screen rather than sitting alongside the stats. It
 is the only thing that matters while it is running, it is read at arm's length
 between sets, and a glanceable countdown beats a complete dashboard.

 **Pause is the only control here.** Starting and ending both used to be, and
 both were removed as misleading: "Start here" began a wrist session with no
 FitTrackr workout behind it, and "End" stopped the wrist while the phone kept
 counting. Pause survived because it is the one thing the watch can change and
 report back, so both devices stay in step.

 The cost is that a wrist session can now only be ended by the phone. If the
 phone dies mid-workout the session runs until watchOS reclaims it, and never
 reaches `finishWorkout()` — so nothing is saved. Accepted deliberately: two
 controls that lied about what they did were worse than one missing escape
 hatch.

 Add to the WATCH target only.
 */
struct WatchWorkoutView: View {
    @StateObject private var manager = WorkoutManager.shared
    /// Wrist down / always-on. The colour glow is dropped then: it is
    /// decoration, and a dimmed face should be ink and numbers only.
    @Environment(\.isLuminanceReduced) private var isLuminanceReduced

    var body: some View {
        VStack(spacing: 6) {
            if let rest = manager.rest, rest.isActive {
                restView(rest)
            } else if manager.isRunning {
                Text(manager.workoutName)
                    .font(.caption2)
                    .foregroundStyle(.secondary)
                    .lineLimit(1)

                sessionCard

                // Resuming had to be possible from here. watchOS offers a
                // pause button on its own Smart Stack card, but with the link
                // one-way that only restarted the wrist session and left the
                // phone's clock — the one written to the workout — stopped.
                //
                // Resume is the primary action (accent); Pause is secondary
                // glass. Green is reserved for completed sets, so it is no
                // longer a button colour.
                Button(manager.isPaused ? "Resume" : "Pause") {
                    manager.setPaused(!manager.isPaused)
                }
                .ftButton(prominent: manager.isPaused)
            } else {
                Image(systemName: "figure.strengthtraining.traditional")
                    .font(.title2)
                    .foregroundStyle(Color.ftAccent)
                Text("Start a workout in FitTrackr on your iPhone")
                    .font(.caption2)
                    .multilineTextAlignment(.center)
                    .foregroundStyle(.secondary)
            }
        }
        .padding(.horizontal, 4)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        // Paper as the base style, so `.secondary` / `.tertiary` below derive
        // from it rather than from the system white.
        .foregroundStyle(Color.ftPaper)
        .tint(Color.ftAccent)
        .background {
            WatchBackdrop(glow: !isLuminanceReduced)
                .ignoresSafeArea()
        }
        .task { await manager.requestAuthorization() }
    }

    /// Clock and live stats — the hero card, so it gets the glass.
    private var sessionCard: some View {
        VStack(spacing: 4) {
            if manager.isPaused {
                // A frozen value, because nothing is counting. Using
                // `Text(timerInterval:)` here would keep ticking and show
                // a paused workout advancing — which is the bug this
                // whole change exists to fix.
                Text(clock(manager.pausedElapsed))
                    .font(.system(.title2, design: .rounded))
                    .fontWeight(.bold)
                    .monospacedDigit()
                    .foregroundStyle(.secondary)
                Text("PAUSED")
                    .font(.system(size: 10, weight: .semibold))
                    .foregroundStyle(Color.ftWarmup)
            } else if let anchor = manager.timerAnchor {
                // Counts on its own, like the Live Activity — no ticking
                // from our code, and correct after the screen wakes.
                // Anchored to exclude paused time, not to the session
                // start.
                Text(timerInterval: anchor...anchor.addingTimeInterval(60 * 60 * 24),
                     countsDown: false)
                    .font(.system(.title2, design: .rounded))
                    .fontWeight(.bold)
                    .monospacedDigit()
            }

            HStack(spacing: 10) {
                Label(
                    manager.heartRate > 0 ? "\(Int(manager.heartRate))" : "--",
                    systemImage: "heart.fill"
                )
                .foregroundStyle(Color.ftAlert)

                Label("\(Int(manager.activeEnergyKcal))", systemImage: "flame.fill")
                    .foregroundStyle(Color.ftWarmup)
            }
            .font(.caption)
        }
        .padding(.vertical, 8)
        .padding(.horizontal, 10)
        .frame(maxWidth: .infinity)
        .ftGlass(in: RoundedRectangle(cornerRadius: 20, style: .continuous))
    }

    private func clock(_ seconds: TimeInterval) -> String {
        let total = max(0, Int(seconds))
        let h = total / 3600, m = (total % 3600) / 60, sec = total % 60
        return h > 0
            ? String(format: "%d:%02d:%02d", h, m, sec)
            : String(format: "%d:%02d", m, sec)
    }

    /**
     The countdown.

     `Text(timerInterval:countsDown:)` counts on its own, so nothing here ticks
     and the number is correct the instant the screen wakes — the same reason
     the Live Activity uses it. A `Timer` publisher would stop while the app is
     suspended and resume showing a stale value.
     */
    @ViewBuilder
    private func restView(_ rest: RestState) -> some View {
        VStack(spacing: 4) {
            // The countdown is the rest timer's glass card, as on the phone.
            VStack(spacing: 2) {
                Text("REST")
                    .font(.system(size: 11, weight: .semibold))
                    .foregroundStyle(Color.ftAccent)

                Text(timerInterval: Date()...rest.endsAt, countsDown: true)
                    .font(.system(size: 44, weight: .bold, design: .rounded))
                    .monospacedDigit()
                    .minimumScaleFactor(0.5)
                    .lineLimit(1)

                if let name = rest.exerciseName {
                    Text(name)
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                        .truncationMode(.tail)
                }

                // "Set 2 of 4" is what tells you whether to reach for the water
                // or get back under the bar, so it earns its line.
                if let set = rest.setNumber, let total = rest.totalSets {
                    Text("Set \(set) of \(total)")
                        .font(.system(size: 11))
                        .foregroundStyle(.tertiary)
                }
            }
            .padding(.vertical, 6)
            .padding(.horizontal, 10)
            .frame(maxWidth: .infinity)
            .ftGlass(in: RoundedRectangle(cornerRadius: 20, style: .continuous))

            /*
             The same three controls the phone offers, because the phone is in
             a pocket. Each one ASKS the phone rather than changing anything
             here: the web app owns the finish line, and a wrist that adjusted
             its own copy would disagree with the Live Activity and the
             complication within a second.

             That also means the buttons are honest about latency — the
             countdown moves when the phone answers, not when the button is
             pressed.
             */
            FTGlassGroup(spacing: 4) {
                HStack(spacing: 4) {
                    Button("−10") { WatchConnector.shared.reportRestCommand("adjust", delta: -10) }
                        .ftButton()
                    // Skip is the primary action here, so it alone is accent.
                    Button("Skip") { WatchConnector.shared.reportRestCommand("skip") }
                        .ftButton(prominent: true)
                    Button("+10") { WatchConnector.shared.reportRestCommand("adjust", delta: 10) }
                        .ftButton()
                }
            }
            .font(.system(size: 13, weight: .semibold))
            .padding(.top, 2)
        }
    }
}

// MARK: - Liquid Glass theme (watch target)

/*
 The redesign's palette, defined once for the watch target. `private` to this
 file on purpose: the watch target compiles several files and the complication
 and widget targets define their own copies, so nothing here can collide with
 a same-named colour elsewhere.

 Every Liquid Glass API (`glassEffect`, `GlassEffectContainer`, `.glass` /
 `.glassProminent` button styles) exists only from watchOS 26, and the watch
 target deploys to older watchOS. All of them live in the three helpers
 below, behind `#available(watchOS 26.0, *)`, each with a solid fallback that
 is meant to look finished on its own rather than like a missing effect.
 */
private extension Color {
    /// Background. Not pure black — the same ink as the web app.
    static let ftInk = Color(red: 7 / 255, green: 10 / 255, blue: 20 / 255)        // #070A14
    /// Lifted solid surface: the glass fallback.
    static let ftSurface = Color(red: 14 / 255, green: 18 / 255, blue: 32 / 255)   // #0E1220
    /// Primary text.
    static let ftPaper = Color(red: 238 / 255, green: 241 / 255, blue: 250 / 255)  // #EEF1FA
    /// The one accent: primary buttons, the rest timer, active states.
    static let ftAccent = Color(red: 110 / 255, green: 115 / 255, blue: 245 / 255) // #6E73F5
    /// Warm-up and "paused"; also the calorie flame.
    static let ftWarmup = Color(red: 245 / 255, green: 180 / 255, blue: 81 / 255)  // #F5B451
    /// Alert; also the heart-rate glyph.
    static let ftAlert = Color(red: 244 / 255, green: 122 / 255, blue: 155 / 255)  // #F47A9B
    /// Mesh glows.
    static let ftGlowIndigo = Color(red: 99 / 255, green: 102 / 255, blue: 241 / 255).opacity(0.28)
    static let ftGlowEmerald = Color(red: 16 / 255, green: 185 / 255, blue: 129 / 255).opacity(0.18)
}

/// Ink with two soft colour glows — a still version of the web's drifting
/// mesh. Still, because animating a full-screen gradient on the wrist costs
/// battery for decoration.
private struct WatchBackdrop: View {
    let glow: Bool

    var body: some View {
        ZStack {
            Color.ftInk
            if glow {
                RadialGradient(
                    gradient: Gradient(colors: [Color.ftGlowIndigo, Color.ftGlowIndigo.opacity(0)]),
                    center: .top, startRadius: 0, endRadius: 150
                )
                RadialGradient(
                    gradient: Gradient(colors: [Color.ftGlowEmerald, Color.ftGlowEmerald.opacity(0)]),
                    center: .bottomTrailing, startRadius: 0, endRadius: 130
                )
            }
        }
    }
}

private extension View {
    /// Liquid Glass on watchOS 26+, a lifted solid card with a hairline edge
    /// before it.
    @ViewBuilder
    func ftGlass<S: Shape>(in shape: S) -> some View {
        if #available(watchOS 26.0, *) {
            self.glassEffect(.regular, in: shape)
        } else {
            self
                .background(shape.fill(Color.ftSurface))
                .overlay(shape.stroke(Color.ftPaper.opacity(0.12), lineWidth: 1))
        }
    }

    /// Glass buttons on watchOS 26+, bordered before it. `prominent` is the
    /// one primary action on screen and takes the accent.
    @ViewBuilder
    func ftButton(prominent: Bool = false) -> some View {
        if #available(watchOS 26.0, *) {
            if prominent {
                self.buttonStyle(.glassProminent).tint(Color.ftAccent)
            } else {
                self.buttonStyle(.glass)
            }
        } else {
            if prominent {
                self.buttonStyle(.borderedProminent).tint(Color.ftAccent)
            } else {
                self.buttonStyle(.bordered).tint(Color.ftPaper)
            }
        }
    }
}

/// Groups neighbouring glass so it renders (and morphs) as one layer on
/// watchOS 26+; a plain pass-through before it.
private struct FTGlassGroup<Content: View>: View {
    var spacing: CGFloat? = nil
    @ViewBuilder var content: Content

    var body: some View {
        if #available(watchOS 26.0, *) {
            GlassEffectContainer(spacing: spacing) { content }
        } else {
            content
        }
    }
}
