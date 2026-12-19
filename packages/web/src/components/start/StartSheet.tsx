'use client';

import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { useUnits } from '@/lib/use-units';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Play, Sparkles, ScanLine, ChevronRight, RotateCcw } from 'lucide-react';
import { Sheet } from '@/components/ui/Sheet';
import { Spinner } from '@/components/ui/Spinner';
import { apiFetch } from '@/lib/api-client';
import { addDays, todayString } from '@/lib/utils';
import { programSchedule } from '@/lib/program-schedule';
import { createFromPlan, startedWorkoutUrl } from '@/lib/start-workout';
import { useFeedback } from '@/providers/FeedbackProvider';
import { WORKOUT_TYPE_LABELS } from '@fittrackr/shared';
import type { Program, Workout, WorkoutType } from '@fittrackr/shared';

const TEMPLATES: WorkoutType[] = ['PUSH', 'PULL', 'LEGS', 'FULL_BODY', 'UPPER', 'LOWER', 'CARDIO', 'CUSTOM'];

interface StartSheetValue {
  open: () => void;
}
const StartSheetContext = createContext<StartSheetValue>({ open: () => {} });

/** Open the Start sheet from anywhere — the tab bar, Today's empty state. */
export function useStartSheet() {
  return useContext(StartSheetContext);
}

function shortDate(iso: string) {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00`);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function exerciseCount(w: Workout) {
  return new Set((w.sets ?? []).map((s) => s.exerciseId)).size;
}

/** Shared queries for "what could I start right now" — the sheet and Today use the same. */
export function useStartOptions(enabled = true) {
  const today = todayString();
  const since = addDays(today, -60);
  const program = useQuery({
    queryKey: ['program-active'],
    queryFn: () => apiFetch<{ data: Program | null }>('/programs/active'),
    enabled,
  });
  const recent = useQuery({
    queryKey: ['workouts', since, today, 'recent'],
    queryFn: () => apiFetch<{ data: Workout[] }>(`/workouts?from=${since}&to=${today}&limit=60`),
    enabled,
  });

  return useMemo(() => {
    const p = program.data?.data ?? null;
    const schedule = p ? programSchedule(p, today) : null;
    const workouts = recent.data?.data ?? [];

    // A session already open today — started, or written ahead by the planner.
    const openToday = workouts.find(
      (w) => !w.completedAt && String(w.logDate).slice(0, 10) === today && w.source !== 'HEALTHKIT',
    );
    // Today's program day, unless today's session from it already exists.
    const loggedFromProgramToday = workouts.some(
      (w) => p && w.programId === p.id && String(w.logDate).slice(0, 10) === today,
    );
    const planToday = schedule?.today && !loggedFromProgramToday ? schedule.today : undefined;

    // The most recent FINISHED session of each type, newest first.
    const seen = new Set<string>();
    const repeat: Workout[] = [];
    for (const w of [...workouts].sort((a, b) => String(b.logDate).localeCompare(String(a.logDate)))) {
      if (!w.completedAt || w.source === 'HEALTHKIT' || exerciseCount(w) === 0) continue;
      if (seen.has(w.workoutType)) continue;
      seen.add(w.workoutType);
      repeat.push(w);
    }
    return {
      program: p,
      schedule,
      planToday,
      openToday,
      repeat: repeat.slice(0, 4),
      /** Finished sessions in the last 60 days, newest first. */
      finished: workouts
        .filter((w) => w.completedAt)
        .sort((a, b) => String(b.logDate).localeCompare(String(a.logDate))),
      lastByType: new Map(repeat.map((w) => [w.workoutType, w])),
      isLoading: program.isLoading || recent.isLoading,
    };
  }, [program.data, program.isLoading, recent.data, recent.isLoading, today]);
}

/** Start today's program day: build it and go straight into the running logger. */
export function useStartPlanToday() {
  const { toast } = useFeedback();
  const { units } = useUnits();
  return useMutation({
    mutationFn: async ({ program, weekNumber, day }: {
      program: Program;
      weekNumber: number;
      day: NonNullable<ReturnType<typeof programSchedule>['today']>;
      loadMultiplier?: number;
    }) => {
      const week = program.programData.weeks.find((w) => w.weekNumber === weekNumber);
      return createFromPlan({
        workoutType: day.workoutType,
        logDate: todayString(),
        exercises: day.exercises,
        name: day.focus || WORKOUT_TYPE_LABELS[day.workoutType],
        programId: program.id,
        programWeek: weekNumber,
        programDay: day.dayOfWeek,
        loadMultiplier: week?.loadMultiplier,
        units,
      });
    },
    onSuccess: (id) => {
      window.location.href = startedWorkoutUrl(id);
    },
    onError: () => toast({ message: 'Could not start the workout. Try again.', tone: 'error' }),
  });
}

export function StartSheetProvider({ children }: { children: ReactNode }) {
  const [isOpen, setOpen] = useState(false);
  const value = useMemo(() => ({ open: () => setOpen(true) }), []);
  return (
    <StartSheetContext.Provider value={value}>
      {children}
      <StartSheet open={isOpen} onClose={() => setOpen(false)} />
    </StartSheetContext.Provider>
  );
}

/**
 * Everything that begins a workout, behind the centre tab.
 *
 * Today's plan first, then "repeat last" for each recent type, then blank
 * templates. Nothing here writes a workout on tap except today's plan — the
 * rest open a DRAFT (/workouts/new) that is only saved when you press Start.
 * Every Quick Start tap used to create a real row, so browsing left empty
 * workouts behind.
 */
function StartSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const opts = useStartOptions(open);
  const startPlan = useStartPlanToday();

  const go = (href: string) => {
    onClose();
    router.push(href);
  };

  return (
    <Sheet open={open} onClose={onClose} title="Start a workout">
      <div className="space-y-5 pt-1">
        {opts.isLoading ? (
          <div className="flex justify-center py-6"><Spinner /></div>
        ) : opts.openToday ? (
          <button
            type="button"
            onClick={() => go(`/workouts/${opts.openToday!.id}`)}
            className="glass flex w-full items-center gap-3 rounded-[22px] p-3 text-left"
          >
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-b from-indigo-400 to-indigo-600 text-white accent-glow">
              <Play className="h-5 w-5 fill-current" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">
                Today · {opts.openToday.name ?? WORKOUT_TYPE_LABELS[opts.openToday.workoutType]}
              </span>
              <span className="block text-sm text-gray-500 dark:text-gray-400">
                {exerciseCount(opts.openToday)} exercises · already on today
              </span>
            </span>
            <span className="text-xs font-bold uppercase tracking-wider text-indigo-500 dark:text-indigo-300">Open</span>
          </button>
        ) : opts.planToday && opts.program && opts.schedule ? (
          <button
            type="button"
            disabled={startPlan.isPending}
            onClick={() =>
              startPlan.mutate({ program: opts.program!, weekNumber: opts.schedule!.currentWeek, day: opts.planToday! })
            }
            className="glass flex w-full items-center gap-3 rounded-[22px] p-3 text-left disabled:opacity-70"
          >
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-b from-indigo-400 to-indigo-600 text-white accent-glow">
              {startPlan.isPending ? <Spinner className="h-5 w-5 border-white border-t-transparent" /> : <Play className="h-5 w-5 fill-current" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">
                Today’s plan · {WORKOUT_TYPE_LABELS[opts.planToday.workoutType]}
              </span>
              <span className="block truncate text-sm text-gray-500 dark:text-gray-400">
                {opts.planToday.focus} · {opts.planToday.exercises.length} exercises
              </span>
            </span>
            <span className="text-xs font-bold uppercase tracking-wider text-indigo-500 dark:text-indigo-300">
              {startPlan.isPending ? 'Building…' : 'Start'}
            </span>
          </button>
        ) : null}

        {opts.repeat.length > 0 && (
          <section>
            <h3 className="mb-2 text-xs font-bold uppercase tracking-[0.14em] text-gray-500">Repeat last</h3>
            <div className="divide-y divide-gray-200/70 overflow-hidden rounded-[20px] border border-gray-200/70 bg-white dark:divide-white/[0.06] dark:border-white/[0.07] dark:bg-gray-900">
              {opts.repeat.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => go(`/workouts/new?from=${w.id}`)}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-gray-50 dark:hover:bg-white/[0.03]"
                >
                  <RotateCcw className="h-4 w-4 shrink-0 text-gray-400" />
                  <span className="min-w-0 flex-1 truncate">
                    <span className="font-semibold">{w.name ?? WORKOUT_TYPE_LABELS[w.workoutType]}</span>
                    <span className="text-gray-500 dark:text-gray-400"> · {exerciseCount(w)} exercises</span>
                  </span>
                  <span className="shrink-0 text-sm text-gray-500 dark:text-gray-400">{shortDate(String(w.logDate))}</span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-gray-400" />
                </button>
              ))}
            </div>
          </section>
        )}

        <section>
          <h3 className="mb-2 text-xs font-bold uppercase tracking-[0.14em] text-gray-500">Templates</h3>
          <div className="flex flex-wrap gap-2">
            {TEMPLATES.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => go(`/workouts/new?type=${t}`)}
                className="glass rounded-full px-4 py-2 text-sm font-semibold"
              >
                {WORKOUT_TYPE_LABELS[t]}
              </button>
            ))}
          </div>
        </section>

        <div className="grid grid-cols-2 gap-2 pb-1">
          <button
            type="button"
            onClick={() => go('/plan/calendar?mode=ai')}
            className="glass flex items-center justify-center gap-2 rounded-full px-4 py-3 text-sm font-semibold"
          >
            <Sparkles className="h-4 w-4 text-indigo-400" aria-hidden />
            AI generate
          </button>
          <button
            type="button"
            onClick={() => go('/plan/calendar?mode=import')}
            className="glass flex items-center justify-center gap-2 rounded-full px-4 py-3 text-sm font-semibold"
          >
            <ScanLine className="h-4 w-4 text-indigo-400" aria-hidden />
            Import screenshot
          </button>
        </div>
      </div>
    </Sheet>
  );
}
