'use client';

import Link from 'next/link';
import { excludePending } from '@/lib/use-delete-workout';
import { programFirstDay } from '@/components/plan/ProgramsView';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, Play, Flame, Trophy, Sparkles, Moon, CalendarPlus, Dumbbell, CheckCircle2 } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { todayString, addDays } from '@/lib/utils';
import { weeklyStreak, bestWeeklyStreak } from '@/lib/streak';
import { useCardioCounts, daysOfGoal } from '@/components/progress/data';
import { programSchedule, estimateMinutes } from '@/lib/program-schedule';
import { parseProgramTarget } from '@/lib/program-target';
import { useAuth } from '@/providers/AuthProvider';
import { useRestTimer } from '@/providers/RestTimerProvider';
import { useStartOptions, useStartSheet } from '@/components/start/StartSheet';
import { draftFromProgramDay } from '@/lib/workout-draft';
import { WorkoutRow } from '@/components/workout/WorkoutRow';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Spinner';
import { cn } from '@/lib/utils';
import type { Workout, UserProfile, TrainingGoal, MuscleGroup } from '@fittrackr/shared';
import { MUSCLE_GROUP_LABELS, MUSCLE_GROUP_COLORS, WORKOUT_TYPE_LABELS, WORKOUT_TYPE_COLORS } from '@fittrackr/shared';

const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/**
 * Today: open the app, see your next session, start it in one tap.
 *
 * The old screen led with three zero rings, a "25 days since your last
 * workout" nag and eight Quick Start tiles that duplicated the Workouts page —
 * and never showed the session the active program had planned for today.
 * Starting it took four-plus taps through Programs. Now, top to bottom:
 *
 *   1. greeting + streak chip
 *   2. Up Next — the one thing to do (glass, the largest element)
 *   3. this week — planned vs done
 *   4. volume against TARGET, not raw totals
 *   5. the last three sessions
 */
export default function TodayPage() {
  const { user } = useAuth();
  const { session } = useRestTimer();
  const today = todayString();
  const weekStart = addDays(today, -((new Date().getDay() + 6) % 7));
  const weekEnd = addDays(weekStart, 6);
  const lastWeekStart = addDays(weekStart, -7);

  const opts = useStartOptions();

  const { data: volumeData, isLoading: volumeLoading } = useQuery({
    queryKey: ['workout-volume', weekStart, weekEnd],
    queryFn: () =>
      apiFetch<{ data: { volumeByMuscle: Record<string, number> } }>(excludePending(`/workouts/volume?from=${weekStart}&to=${weekEnd}`)),
  });
  const { data: lastWeekVolume } = useQuery({
    queryKey: ['workout-volume', lastWeekStart, addDays(lastWeekStart, 6)],
    queryFn: () =>
      apiFetch<{ data: { volumeByMuscle: Record<string, number> } }>(
        excludePending(`/workouts/volume?from=${lastWeekStart}&to=${addDays(lastWeekStart, 6)}`),
      ),
  });
  const { data: goalData } = useQuery({
    queryKey: ['training-goal-active'],
    queryFn: () => apiFetch<{ data: TrainingGoal | null }>('/training-goals/active'),
  });
  const { data: profileData } = useQuery({
    queryKey: ['profile'],
    queryFn: () => apiFetch<{ data: UserProfile }>('/users/me/profile'),
  });
  const { data: weekData, isLoading: weekLoading } = useQuery({
    queryKey: ['workouts', weekStart, weekEnd],
    queryFn: () => apiFetch<{ data: Workout[] }>(`/workouts?from=${weekStart}&to=${weekEnd}&limit=20`),
  });
  const streakFrom = addDays(today, -371);
  const { data: rangeData } = useQuery({
    queryKey: ['workouts-range', streakFrom, today],
    queryFn: () =>
      apiFetch<{ data: { logDate: string; completedAt?: string | null; kind?: Workout['kind'] }[] }>(
        `/workouts/range?from=${streakFrom}&to=${today}`,
      ),
  });

  // ── What counts as a training day (Round 2, D.2): a strength session, plus
  // cardio only when Me > Training says so. Imported walks used to make a
  // week with two logged sets read "5 of 5 days". `kind` comes from the API. ──
  const cardioCounts = useCardioCounts();
  const counts = (w: { kind?: Workout['kind'] }) => w.kind === 'strength' || (cardioCounts && w.kind === 'cardio');

  // ── Streak. Profile's goal is THE goal (one home per thing). ──
  const weeklyGoal = profileData?.data?.weeklyFrequency ?? goalData?.data?.weeklyFrequency ?? 3;
  const doneDates = new Set(
    (rangeData?.data ?? []).filter(counts).map((d) => d.logDate.slice(0, 10)),
  );
  const streak = weeklyStreak(doneDates, today, weeklyGoal);
  const best = bestWeeklyStreak(doneDates, today, weeklyGoal);

  // ── The week strip: done / planned / today. ──
  const weekWorkouts = weekData?.data ?? [];
  const planDays = new Set(
    opts.schedule?.status === 'active' ? opts.schedule.week?.days.map((d) => d.dayOfWeek) ?? [] : [],
  );
  const strip = DAY_LETTERS.map((letter, i) => {
    const date = addDays(weekStart, i);
    const onDay = weekWorkouts.filter((w) => String(w.logDate).slice(0, 10) === date);
    const done = onDay.some(counts);
    return {
      letter,
      date,
      done,
      // Cardio on a day that doesn't count it: shown, but not as a done day.
      cardio: !done && onDay.some((w) => w.kind === 'cardio'),
      // A program day before the program existed was never planned (Round 3, I).
      planned:
        (planDays.has(i + 1) && (!opts.program || date >= programFirstDay(opts.program)))
        || onDay.some((w) => !w.completedAt && w.source !== 'HEALTHKIT'),
      isToday: date === today,
    };
  });
  const daysDone = strip.filter((d) => d.done).length;

  // ── Volume against target. ──
  const targets = ((goalData?.data?.volumeTargets as { weeklySetTargets?: Partial<Record<MuscleGroup, number>> } | undefined)
    ?.weeklySetTargets ?? {}) as Partial<Record<MuscleGroup, number>>;
  const volume = (volumeData?.data?.volumeByMuscle ?? {}) as Partial<Record<MuscleGroup, number>>;
  const hasVolume = Object.values(volume).some((v) => (v ?? 0) > 0);
  const muscleRows = (Object.keys(targets).length > 0
    ? (Object.entries(targets) as [MuscleGroup, number][]).filter(([, t]) => t > 0)
    : (Object.entries(volume) as [MuscleGroup, number][]).filter(([, v]) => v > 0)
  )
    .map(([m]) => ({ muscle: m, sets: Math.round(volume[m] ?? 0), target: targets[m] ?? null }))
    .sort((a, b) => (b.target ?? b.sets) - (a.target ?? a.sets))
    .slice(0, 6);
  const lastWeekSets = Object.values(lastWeekVolume?.data?.volumeByMuscle ?? {}).reduce((a, b) => a + (b ?? 0), 0);

  const recent = opts.finished;

  const firstName = user?.displayName?.split(' ')[0] || 'there';
  const dateLine = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });

  return (
    <div className="space-y-4">
      {/* 1 ── Greeting + streak */}
      <header className="flex items-end justify-between gap-3 pb-1">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-indigo-500 dark:text-indigo-300">{dateLine}</p>
          <h1 className="truncate text-[34px] font-extrabold leading-tight tracking-tight">Hi, {firstName}</h1>
        </div>
        {(streak.weeks > 0 || best > 0) && (
          <Link
            href="/progress/awards"
            className="glass flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-semibold"
          >
            {streak.weeks > 0 ? (
              <>
                <Flame className="h-4 w-4 text-warmup" aria-hidden /> {streak.weeks}-wk streak
              </>
            ) : (
              <>
                <Trophy className="h-4 w-4 text-warmup" aria-hidden /> {best}-wk best
              </>
            )}
          </Link>
        )}
      </header>

      <div className="space-y-4">
        <div className="space-y-4">
          {/* 2 ── Up Next */}
          <UpNext opts={opts} sessionName={session?.name} sessionId={session?.workoutId} />

          {/* 3 ── This week */}
          <Link href="/progress/recap" className="block">
            <Card variant="glass" className="rounded-[24px] px-5 py-4">
              <div className="mb-3 flex items-baseline justify-between">
                <h2 className="font-bold">This week</h2>
                <span className="text-sm text-gray-500 dark:text-gray-400">
                  {weekLoading ? '…' : daysDone > weeklyGoal ? daysOfGoal(daysDone, weeklyGoal) : `${daysDone} of ${weeklyGoal} days`}
                </span>
              </div>
              <div className="flex justify-between">
                {strip.map((d) => (
                  <div key={d.date} className="flex flex-col items-center gap-1.5">
                    <span className="text-xs font-medium text-gray-500 dark:text-gray-400">{d.letter}</span>
                    <span
                      aria-label={`${d.date}: ${d.done ? 'trained' : d.cardio ? 'cardio' : d.planned ? 'planned' : 'rest'}`}
                      className={cn(
                        'h-8 w-8 rounded-full transition-colors',
                        d.done
                          ? 'bg-done'
                          : d.isToday
                            ? 'border-2 border-indigo-300 bg-indigo-500/80 shadow-[0_0_16px_var(--accent-glow)]'
                            : d.planned
                              ? 'border-2 border-indigo-400/50 bg-transparent'
                              : d.cardio
                                ? 'border-2 border-dashed border-gray-400/70 bg-gray-200 dark:border-white/30 dark:bg-white/[0.07]'
                                : 'bg-gray-200 dark:bg-white/[0.07]',
                      )}
                    />
                  </div>
                ))}
              </div>
            </Card>
          </Link>
        </div>

        <div className="space-y-4">
          {/* 4 ── Volume vs target (or last week, before this week has any) */}
          <Card className="rounded-[24px] px-5 py-4">
            <div className="mb-3 flex items-baseline justify-between">
              <h2 className="font-bold">{hasVolume ? (Object.keys(targets).length ? 'Volume vs target' : 'Volume this week') : 'Last week'}</h2>
              <Link href="/progress/recap" className="inline-flex items-center text-sm text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-100">
                Recap <ChevronRight className="h-4 w-4" />
              </Link>
            </div>
            {volumeLoading ? (
              <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-8" />)}</div>
            ) : hasVolume ? (
              <div className="space-y-3">
                {muscleRows.map((r) => {
                  const pct = r.target ? Math.min(100, (r.sets / r.target) * 100) : 100;
                  return (
                    <div key={r.muscle}>
                      <div className="mb-1 flex justify-between text-sm">
                        <span>{MUSCLE_GROUP_LABELS[r.muscle]}</span>
                        <span className="tabular-nums text-gray-500 dark:text-gray-400">
                          {r.sets}{r.target ? ` / ${r.target}` : ''} sets
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-gray-200 dark:bg-white/[0.07]">
                        <div
                          className="h-full rounded-full transition-[width] duration-500"
                          style={{ width: `${pct}%`, background: MUSCLE_GROUP_COLORS[r.muscle] }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-sm text-gray-500 dark:text-gray-400">
                {lastWeekSets > 0
                  ? `${Math.round(lastWeekSets)} working sets last week. This week’s bars fill in as you train.`
                  : 'Your weekly volume shows up here once you log a session.'}
              </p>
            )}
          </Card>

          {/* 5 ── Recent */}
          {recent.length > 0 && (
            <section>
              <div className="mb-2 flex items-baseline justify-between px-1">
                <h2 className="font-bold">Recent</h2>
                <Link href="/plan/calendar" className="inline-flex items-center text-sm text-gray-500 dark:text-gray-400">
                  See all <ChevronRight className="h-4 w-4" />
                </Link>
              </div>
              <div className="space-y-2">
                {recent.slice(0, 3).map((w) => (
                  <WorkoutRow key={w.id} workout={w} showDate />
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

/** The hero: the single next action. */
function UpNext({
  opts,
  sessionName,
  sessionId,
}: {
  opts: ReturnType<typeof useStartOptions>;
  sessionName?: string;
  sessionId?: string;
}) {
  const { open, openPreview } = useStartSheet();

  if (opts.isLoading) return <Skeleton className="h-64 rounded-[24px]" />;

  const shell = (eyebrow: string, children: React.ReactNode, chip?: { label: string; color: string }) => (
    <section data-tutorial="up-next" className="glass relative overflow-hidden rounded-[28px] p-5">
      {/* A wash of accent behind the glass, so the hero reads as the hero. */}
      <div aria-hidden className="pointer-events-none absolute -left-16 -top-24 h-64 w-64 rounded-full bg-indigo-500/25 blur-3xl" />
      <div className="relative">
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-indigo-500 dark:text-indigo-300">{eyebrow}</p>
          {chip && (
            <span
              className="rounded-full px-3 py-1 text-xs font-bold"
              style={{ color: chip.color, background: `${chip.color}22` }}
            >
              {chip.label}
            </span>
          )}
        </div>
        {children}
      </div>
    </section>
  );

  // A session already running.
  if (sessionId) {
    return shell(
      'In progress',
      <>
        <h2 className="mb-1 text-2xl font-extrabold tracking-tight">{sessionName ?? 'Workout'}</h2>
        <p className="mb-5 text-sm text-gray-500 dark:text-gray-400">Pick up where you left off.</p>
        <Link href={`/workouts/${sessionId}`}>
          <Button size="lg" className="w-full"><Dumbbell className="h-4 w-4" /> Resume</Button>
        </Link>
      </>,
    );
  }

  // Something already on today (started earlier, or written ahead by the planner).
  if (opts.openToday) {
    const w = opts.openToday;
    const names = [...new Map((w.sets ?? []).map((s) => [s.exerciseId, s.exercise?.name ?? 'Exercise'])).values()];
    return shell(
      'Up next · Today',
      <>
        <h2 className="mb-1 text-2xl font-extrabold tracking-tight">{w.name ?? WORKOUT_TYPE_LABELS[w.workoutType]}</h2>
        <p className="mb-4 text-sm text-gray-500 dark:text-gray-400">{names.length} {names.length === 1 ? 'exercise' : 'exercises'}</p>
        <ul className="mb-5 space-y-2 text-[15px]">
          {names.slice(0, 3).map((n, i) => <li key={i}>{n}</li>)}
          {names.length > 3 && <li className="text-sm text-gray-500 dark:text-gray-400">+ {names.length - 3} more</li>}
        </ul>
        <Link href={`/workouts/${w.id}?start=1`}>
          <Button size="lg" className="w-full"><Play className="h-4 w-4 fill-current" /> Start workout</Button>
        </Link>
      </>,
      { label: WORKOUT_TYPE_LABELS[w.workoutType], color: WORKOUT_TYPE_COLORS[w.workoutType] },
    );
  }

  const { program, schedule, planToday } = opts;

  // Today's program session.
  if (program && schedule && planToday) {
    return shell(
      'Up next · Today',
      <>
        <h2 className="mb-1 text-2xl font-extrabold tracking-tight">{planToday.focus || WORKOUT_TYPE_LABELS[planToday.workoutType]}</h2>
        <p className="mb-4 text-sm text-gray-500 dark:text-gray-400">
          Week {schedule.currentWeek}
          {schedule.week?.isDeload ? ' (deload)' : ''} · {planToday.exercises.length} {planToday.exercises.length === 1 ? 'exercise' : 'exercises'} · ~{estimateMinutes(planToday)} min
        </p>
        <ul className="mb-5 space-y-2.5">
          {planToday.exercises.slice(0, 3).map((e, i) => (
            <li key={i} className="flex justify-between gap-3 text-[15px]">
              <span className="truncate">{e.name}</span>
              <span className="shrink-0 tabular-nums text-gray-500 dark:text-gray-400">
                {e.sets} × {parseProgramTarget(e.reps).label}
              </span>
            </li>
          ))}
          {planToday.exercises.length > 3 && (
            <li className="text-sm text-gray-500 dark:text-gray-400">+ {planToday.exercises.length - 3} more</li>
          )}
        </ul>
        {/* Opens the preview first (Round 2, F.1): see the session, adjust
            it for today, then Start. Nothing is written until then. */}
        <Button
          size="lg"
          className="w-full"
          onClick={() => openPreview(draftFromProgramDay(program, schedule.currentWeek, planToday, todayString()))}
        >
          <Play className="h-4 w-4 fill-current" />
          Start workout
        </Button>
      </>,
      { label: WORKOUT_TYPE_LABELS[planToday.workoutType], color: WORKOUT_TYPE_COLORS[planToday.workoutType] },
    );
  }

  // The program ran its course.
  if (program && schedule?.status === 'completed') {
    return shell(
      'Program complete',
      <>
        <h2 className="mb-1 text-2xl font-extrabold tracking-tight">{program.name}</h2>
        <p className="mb-5 text-sm text-gray-500 dark:text-gray-400">
          All {program.durationWeeks} weeks done. See how it went, then line up the next block.
        </p>
        <div className="grid grid-cols-2 gap-2">
          <Link href={`/programs/${program.id}/summary`}>
            <Button variant="glass" size="lg" className="w-full">Summary</Button>
          </Link>
          <Link href={`/plan?next=${program.id}`}>
            <Button size="lg" className="w-full"><Sparkles className="h-4 w-4" /> Next block</Button>
          </Link>
        </div>
      </>,
    );
  }

  // Already trained today: say so. Without this, finishing today's session
  // turned the hero into "Rest day — Recover today", which reads as if the
  // session never happened.
  const today = todayString();
  const doneToday = opts.finished.find((w) => String(w.logDate).slice(0, 10) === today);
  if (doneToday) {
    const later = schedule?.week?.days.filter((d) => d.dayOfWeek > schedule.todayDow) ?? [];
    const next = later[0];
    return shell(
      'Done today',
      <>
        <h2 className="mb-1 flex items-center gap-2 text-2xl font-extrabold tracking-tight">
          <CheckCircle2 className="h-6 w-6 text-done" aria-hidden />
          {doneToday.name ?? WORKOUT_TYPE_LABELS[doneToday.workoutType]}
        </h2>
        <p className="mb-5 text-sm text-gray-500 dark:text-gray-400">
          {next
            ? `Nice work. Next: ${next.focus || WORKOUT_TYPE_LABELS[next.workoutType]} on ${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][next.dayOfWeek - 1]}.`
            : 'Nice work. Recover well.'}
        </p>
        <Link href={`/workouts/${doneToday.id}/summary`}>
          <Button variant="glass" size="lg" className="w-full">See the summary</Button>
        </Link>
      </>,
    );
  }

  // A rest day inside a running program: say so, and show what's next.
  if (program && schedule?.status === 'active') {
    const later = schedule.week?.days.filter((d) => d.dayOfWeek > schedule.todayDow) ?? [];
    const next = later[0];
    return shell(
      'Rest day',
      <>
        <h2 className="mb-1 flex items-center gap-2 text-2xl font-extrabold tracking-tight">
          <Moon className="h-5 w-5 text-indigo-400" aria-hidden /> Recover today
        </h2>
        <p className="mb-5 text-sm text-gray-500 dark:text-gray-400">
          {next
            ? `Next: ${next.focus || WORKOUT_TYPE_LABELS[next.workoutType]} on ${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][next.dayOfWeek - 1]}.`
            : `That’s week ${schedule.currentWeek} of ${program.durationWeeks} done.`}
        </p>
        <Button variant="glass" size="lg" className="w-full" onClick={open}>Train anyway</Button>
      </>,
    );
  }

  // No plan at all. A neutral nudge — not "it's been 25 days".
  const last = opts.repeat[0];
  return shell(
    'Up next',
    <>
      <h2 className="mb-1 text-2xl font-extrabold tracking-tight">
        {last ? 'Back at it?' : 'Your first session'}
      </h2>
      <p className="mb-5 text-sm text-gray-500 dark:text-gray-400">
        {last
          ? `Your last was ${last.name ?? WORKOUT_TYPE_LABELS[last.workoutType]}. Repeat it, or pick something new.`
          : 'Pick a template, repeat a past workout, or have the AI build one.'}
      </p>
      {/* The secondary calendar icon is gone (Round 2, E): it had no label,
          and Plan is one tab away. */}
      <Button size="lg" className="w-full" onClick={open}><Play className="h-4 w-4 fill-current" /> Pick a workout</Button>
    </>,
  );
}
