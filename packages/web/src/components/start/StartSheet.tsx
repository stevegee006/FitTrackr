'use client';

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useUnits } from '@/lib/use-units';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Play, Sparkles, ScanLine, ChevronRight, RotateCcw } from 'lucide-react';
import { WorkoutPreview } from '@/components/start/WorkoutPreview';
import { AiGenerateStep, ImportStep } from '@/components/start/AiSteps';
import { draftEmpty, draftFromProgramDay, draftFromWorkout, type Draft } from '@/lib/workout-draft';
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
  /** Open straight on the preview of a draft — Up Next, a program day. */
  openPreview: (draft: Draft) => void;
}
const StartSheetContext = createContext<StartSheetValue>({ open: () => {}, openPreview: () => {} });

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

/** "1 exercise", "4 exercises" — Round 2 found "1 exercises" on the sheet. */
export function exercisesLabel(n: number) {
  return `${n} ${n === 1 ? 'exercise' : 'exercises'}`;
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

    // The most recent FINISHED session of each type, newest first — but a
    // real one: a quick one-exercise Push should not become the Push template
    // (Round 2, E). Prefer the latest with 3+ exercises; fall back to the
    // latest at all when a type has nothing that size.
    const finishedSorted = [...workouts]
      .filter((w) => w.completedAt && w.source !== 'HEALTHKIT' && exerciseCount(w) > 0)
      .sort((a, b) => String(b.logDate).localeCompare(String(a.logDate)));
    const pickByType = new Map<string, Workout>();
    for (const w of finishedSorted) {
      const cur = pickByType.get(w.workoutType);
      if (!cur) pickByType.set(w.workoutType, w);
      else if (exerciseCount(cur) < 3 && exerciseCount(w) >= 3) pickByType.set(w.workoutType, w);
    }
    const repeat = [...pickByType.values()].sort((a, b) => String(b.logDate).localeCompare(String(a.logDate)));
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
  const [step, setStep] = useState<Step>({ kind: 'list' });
  const value = useMemo(
    () => ({
      open: () => {
        setStep({ kind: 'list' });
        setOpen(true);
      },
      openPreview: (draft: Draft) => {
        setStep({ kind: 'preview', draft });
        setOpen(true);
      },
    }),
    [],
  );
  return (
    <StartSheetContext.Provider value={value}>
      {children}
      <StartSheet open={isOpen} step={step} setStep={setStep} onClose={() => setOpen(false)} />
    </StartSheetContext.Provider>
  );
}

type Step =
  | { kind: 'list' }
  | { kind: 'preview'; draft: Draft; fromList?: boolean }
  | { kind: 'ai' }
  | { kind: 'import' };

/**
 * Everything that begins a workout, behind the centre tab.
 *
 * Today's plan first, then "repeat last" for each recent type, then blank
 * templates. Nothing here writes a workout on tap except today's plan — the
 * rest open a DRAFT (/workouts/new) that is only saved when you press Start.
 * Every Quick Start tap used to create a real row, so browsing left empty
 * workouts behind.
 */
function StartSheet({
  open,
  onClose,
  step,
  setStep,
}: {
  open: boolean;
  onClose: () => void;
  step: Step;
  setStep: (s: Step) => void;
}) {
  const router = useRouter();
  // Warm up once the app is idle (Round 4, J.3): fetch today's plan and the
  // recent sessions, and keep the sheet mounted (hidden) so the first open is
  // a class change instead of a mount + fetch — that was a ~300ms freeze.
  const [warm, setWarm] = useState(false);
  useEffect(() => {
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(() => setWarm(true), { timeout: 2000 });
      return () => (window as any).cancelIdleCallback?.(id);
    }
    const t = window.setTimeout(() => setWarm(true), 800);
    return () => window.clearTimeout(t);
  }, []);
  const opts = useStartOptions(open || warm);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const today = todayString();

  const go = (href: string) => {
    onClose();
    router.push(href);
  };
  const preview = (draft: Draft) => setStep({ kind: 'preview', draft, fromList: true });

  /** Repeat last / a template: load the source workout, then preview it. */
  async function previewFrom(source: Workout | undefined, type: WorkoutType) {
    if (!source) {
      preview(draftEmpty(type, today));
      return;
    }
    setLoadingId(source.id + type);
    try {
      const full = await apiFetch<{ data: Workout }>(`/workouts/${source.id}`);
      preview(draftFromWorkout(full.data, today));
    } catch {
      preview(draftEmpty(type, today));
    } finally {
      setLoadingId(null);
    }
  }

  const title =
    step.kind === 'preview' ? step.draft.title
    : step.kind === 'ai' ? 'AI generate'
    : step.kind === 'import' ? 'Import a screenshot'
    : 'Start a workout';
  const back = step.kind !== 'list' && (step.kind !== 'preview' || step.fromList) ? () => setStep({ kind: 'list' }) : undefined;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      onBack={back}
      detents={step.kind === 'preview' ? ['full'] : undefined}
      keepMounted={warm && step.kind === 'list'}
    >
      {step.kind === 'preview' ? (
        <WorkoutPreview key={step.draft.title + step.draft.exercises.length} initial={step.draft} onDone={onClose} />
      ) : step.kind === 'ai' ? (
        <AiGenerateStep onDraft={preview} />
      ) : step.kind === 'import' ? (
        <ImportStep onDraft={preview} />
      ) : (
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
                {exercisesLabel(exerciseCount(opts.openToday))} · already on today
              </span>
            </span>
            <span className="text-xs font-bold uppercase tracking-wider text-indigo-500 dark:text-indigo-300">Open</span>
          </button>
        ) : opts.planToday && opts.program && opts.schedule ? (
          <button
            type="button"
            onClick={() => preview(draftFromProgramDay(opts.program!, opts.schedule!.currentWeek, opts.planToday!, today))}
            className="glass flex w-full items-center gap-3 rounded-[22px] p-3 text-left"
          >
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-b from-indigo-400 to-indigo-600 text-white accent-glow">
              <Play className="h-5 w-5 fill-current" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">
                Today’s plan · {WORKOUT_TYPE_LABELS[opts.planToday.workoutType]}
              </span>
              <span className="block truncate text-sm text-gray-500 dark:text-gray-400">
                {opts.planToday.focus} · {exercisesLabel(opts.planToday.exercises.length)}
              </span>
            </span>
            <ChevronRight className="h-5 w-5 shrink-0 text-gray-400" />
          </button>
        ) : null}

        {opts.repeat.length > 0 && (
          <section>
            <h3 className="mb-2 text-xs font-bold uppercase tracking-[0.14em] text-gray-500">Repeat last</h3>
            <div className="divide-y divide-gray-200/70 overflow-hidden rounded-[20px] border border-gray-200/70 bg-white dark:divide-white/[0.06] dark:border-white/[0.07] dark:bg-gray-900">
              {opts.repeat.slice(0, 4).map((w) => (
                <button
                  key={w.id}
                  type="button"
                  disabled={loadingId != null}
                  onClick={() => previewFrom(w, w.workoutType)}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-gray-50 disabled:opacity-60 dark:hover:bg-white/[0.03]"
                >
                  {loadingId === w.id + w.workoutType ? <Spinner className="h-4 w-4" /> : <RotateCcw className="h-4 w-4 shrink-0 text-gray-400" />}
                  <span className="min-w-0 flex-1 truncate">
                    <span className="font-semibold">{w.name ?? WORKOUT_TYPE_LABELS[w.workoutType]}</span>
                    <span className="text-gray-500 dark:text-gray-400"> · {exercisesLabel(exerciseCount(w))}</span>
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
                disabled={loadingId != null}
                onClick={() => previewFrom(t === 'CUSTOM' ? undefined : opts.lastByType.get(t), t)}
                className="glass rounded-full px-4 py-2 text-sm font-semibold disabled:opacity-60"
              >
                {loadingId?.endsWith(t) ? '…' : WORKOUT_TYPE_LABELS[t]}
              </button>
            ))}
          </div>
        </section>

        <div className="grid grid-cols-2 gap-2 pb-1">
          <button
            type="button"
            onClick={() => setStep({ kind: 'ai' })}
            className="glass flex items-center justify-center gap-2 rounded-full px-4 py-3 text-sm font-semibold"
          >
            <Sparkles className="h-4 w-4 text-indigo-400" aria-hidden />
            AI generate
          </button>
          <button
            type="button"
            onClick={() => setStep({ kind: 'import' })}
            className="glass flex items-center justify-center gap-2 rounded-full px-4 py-3 text-sm font-semibold"
          >
            <ScanLine className="h-4 w-4 text-indigo-400" aria-hidden />
            Import screenshot
          </button>
        </div>
      </div>
      )}
    </Sheet>
  );
}
