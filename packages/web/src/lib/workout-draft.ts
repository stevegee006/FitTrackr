import { apiFetch } from '@/lib/api-client';
import { roundToLoadable, type Units } from '@/lib/units';
import { inferExerciseDetails } from '@/lib/infer-exercise';
import { parseProgramTarget } from '@/lib/program-target';
import { WORKOUT_TYPE_LABELS } from '@fittrackr/shared';
import type { Exercise, Program, Workout, WorkoutSet, WorkoutType } from '@fittrackr/shared';
import { programSchedule, type ProgramDay } from '@/lib/program-schedule';

/**
 * A workout started from a template, Repeat last or the calendar, on a day
 * the current program has a session of the same type, IS that session — so
 * link it. Program stats used to say starts "from the Workouts tab won't
 * appear here", and with the Start sheet that was most of them (Round 2, F.2).
 */
async function programLink(draft: Draft): Promise<Pick<Draft, 'programId' | 'programWeek' | 'programDay'>> {
  if (draft.programId) return { programId: draft.programId, programWeek: draft.programWeek, programDay: draft.programDay };
  try {
    const res = await apiFetch<{ data: Program | null }>('/programs/active');
    const program = res.data;
    if (!program) return {};
    const sched = programSchedule(program, draft.logDate);
    if (sched.status !== 'active' || !sched.today || sched.today.workoutType !== draft.workoutType) return {};
    return { programId: program.id, programWeek: sched.currentWeek, programDay: sched.today.dayOfWeek };
  } catch {
    return {};
  }
}

/**
 * A workout that does not exist yet (Round 2, F.1).
 *
 * Every start path — Up Next, today's plan in the Start sheet, Repeat last, a
 * template, a program day — builds one of these and shows it in the preview
 * sheet first. It can be edited (reorder, swap, remove, add, set counts) and
 * nothing is written until Start. Edits apply to today's session only.
 */
export interface DraftSet {
  reps: number | null;
  weightKg: number | null;
  rpe: number | null;
  durationSec: number | null;
  distanceM: number | null;
  isWarmup: boolean;
  bodyweightKg?: number | null;
  notes?: string | null;
  supersetGroupId?: string | null;
}

export interface DraftExercise {
  /** Stable React key; survives reorder and swap. */
  key: string;
  name: string;
  /** Known for copies; resolved by name for program days (see the preview). */
  exerciseId?: string;
  sets: number;
  /** As the program wrote it — "8-10", "30s", "400m". */
  reps: string;
  rpe?: number;
  /** The program's cue for this exercise. Cleared on swap. */
  notes?: string;
  primaryMuscle?: string;
  equipment?: string;
  category?: string;
  /** Per-set detail when copying a past workout; extended/truncated with `sets`. */
  detail?: DraftSet[];
}

export interface Draft {
  title: string;
  workoutType: WorkoutType;
  logDate: string;
  exercises: DraftExercise[];
  /** "Week 3 · Sat" — set for program days. */
  context?: string;
  /** The program week's own note ("Baseline week: find working weights"). */
  weekNote?: string;
  isDeload?: boolean;
  programId?: string;
  programWeek?: number;
  programDay?: number;
  /** Week multiplier on the carried-over working weight. */
  loadMultiplier?: number;
  /** Where it came from, for the subtitle: "From your last Push · Dec 14". */
  sourceLabel?: string;
  exerciseOrder?: string[];
  /**
   * An AI-GENERATED plan prescribes rep ranges, so starting it saves them as
   * the exercise's preference. An import is a transcript and never does.
   */
  planRepRanges?: boolean;
}

let keySeq = 0;
export const draftKey = () => `d${++keySeq}`;

const DOW = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function draftFromProgramDay(program: Program, weekNumber: number, day: ProgramDay, logDate: string): Draft {
  const week = program.programData.weeks.find((w) => w.weekNumber === weekNumber);
  return {
    title: day.focus || WORKOUT_TYPE_LABELS[day.workoutType],
    workoutType: day.workoutType,
    logDate,
    context: `Week ${weekNumber}${week?.isDeload ? ' · Deload' : ''} · ${DOW[day.dayOfWeek]}`,
    weekNote: week?.note,
    isDeload: week?.isDeload,
    programId: program.id,
    programWeek: weekNumber,
    programDay: day.dayOfWeek,
    loadMultiplier: week?.loadMultiplier,
    exercises: day.exercises.map((e) => ({
      key: draftKey(),
      name: e.name,
      sets: e.sets,
      reps: String(e.reps ?? ''),
      rpe: e.rpe,
      notes: e.notes,
      primaryMuscle: e.primaryMuscle,
      equipment: e.equipment,
      category: e.category,
    })),
  };
}

export function draftFromWorkout(w: Workout, logDate: string): Draft {
  const by = new Map<string, { ex: DraftExercise; sets: WorkoutSet[] }>();
  for (const s of [...(w.sets ?? [])].sort((a, b) => a.setNumber - b.setNumber)) {
    let entry = by.get(s.exerciseId);
    if (!entry) {
      entry = {
        ex: {
          key: draftKey(),
          name: s.exercise?.name ?? 'Exercise',
          exerciseId: s.exerciseId,
          sets: 0,
          reps: '',
          primaryMuscle: s.exercise?.primaryMuscle,
          equipment: s.exercise?.equipment,
          category: (s.exercise as { category?: string } | undefined)?.category,
        },
        sets: [],
      };
      by.set(s.exerciseId, entry);
    }
    entry.sets.push(s);
  }
  const order = w.exerciseOrder?.length ? w.exerciseOrder.filter((id) => by.has(id)) : [...by.keys()];
  for (const id of by.keys()) if (!order.includes(id)) order.push(id);

  const exercises = order.map((id) => {
    const { ex, sets } = by.get(id)!;
    const working = sets.filter((s) => !s.isWarmup);
    const top = working.reduce<WorkoutSet | null>(
      (best, s) => (best == null || (s.weightKg ?? 0) > (best.weightKg ?? 0) ? s : best),
      null,
    );
    return {
      ...ex,
      sets: working.length,
      reps: top?.reps != null ? String(top.reps) : '',
      rpe: top?.rpe ?? undefined,
      detail: sets.map((s) => ({
        reps: s.reps ?? null,
        weightKg: s.weightKg ?? null,
        rpe: s.rpe ?? null,
        durationSec: s.durationSec ?? null,
        distanceM: s.distanceM ?? null,
        isWarmup: s.isWarmup,
        bodyweightKg: s.bodyweightKg ?? null,
        notes: s.notes ?? null,
        supersetGroupId: s.supersetGroupId ?? null,
      })),
    };
  });

  return {
    title: w.name ?? WORKOUT_TYPE_LABELS[w.workoutType],
    workoutType: w.workoutType,
    logDate,
    exercises,
    sourceLabel: `From your last ${WORKOUT_TYPE_LABELS[w.workoutType]} · ${new Date(`${String(w.logDate).slice(0, 10)}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`,
  };
}

export function draftEmpty(type: WorkoutType, logDate: string): Draft {
  return { title: WORKOUT_TYPE_LABELS[type], workoutType: type, logDate, exercises: [], sourceLabel: 'Empty workout' };
}

/** Resolve a draft exercise to a library exercise: by id, else name, else create. */
export async function resolveExercise(ex: DraftExercise, workoutType: WorkoutType): Promise<Exercise | null> {
  if (ex.exerciseId) {
    try {
      return (await apiFetch<{ data: Exercise }>(`/exercises/${ex.exerciseId}`)).data;
    } catch {
      /* fall through to name */
    }
  }
  const found = await apiFetch<{ data: Exercise[] }>(`/exercises?search=${encodeURIComponent(ex.name)}&limit=5`);
  if (found.data[0]) return found.data[0];
  const inferred = inferExerciseDetails(ex.name, workoutType);
  const created = await apiFetch<{ data: Exercise }>('/exercises', {
    method: 'POST',
    body: JSON.stringify({
      name: ex.name,
      secondaryMuscles: [],
      primaryMuscle: ex.primaryMuscle ?? inferred.primaryMuscle,
      equipment: ex.equipment ?? inferred.equipment,
      category: ex.category ?? inferred.category,
    }),
  });
  return created.data;
}

/** The working weight a program-day exercise starts at: last set × the week multiplier. */
export function targetLoad(lastKg: number | null | undefined, loadMultiplier: number | undefined, units: Units) {
  if (lastKg == null) return null;
  if (loadMultiplier != null && loadMultiplier !== 1) return Math.max(0, roundToLoadable(lastKg * loadMultiplier, units));
  return lastKg;
}

const WARMUP_LADDER = [
  { pct: 0.4, reps: 8 },
  { pct: 0.6, reps: 5 },
  { pct: 0.75, reps: 3 },
];

/**
 * Write the draft as a real workout and return its id. The only place a
 * preview touches the server.
 */
export async function createFromDraft(
  draft: Draft,
  opts: { units: Units; warmups?: boolean },
): Promise<string> {
  const link = await programLink(draft);
  const res = await apiFetch<{ data: { id: string } }>('/workouts', {
    method: 'POST',
    body: JSON.stringify({
      logDate: draft.logDate,
      workoutType: draft.workoutType,
      name: draft.title,
      ...link,
    }),
  });
  const workoutId = res.data.id;
  const exerciseNotes: Record<string, string> = {};
  const order: string[] = [];
  const groupMap = new Map<string, string>();
  let setNumber = 1;

  for (const ex of draft.exercises) {
    try {
      const match = await resolveExercise(ex, draft.workoutType);
      if (!match) continue;
      order.push(match.id);
      if (ex.notes?.trim()) exerciseNotes[match.id] = ex.notes.trim().slice(0, 1000);
      if (draft.planRepRanges) {
        const parts = String(ex.reps).split('-').map((p) => parseInt(p)).filter((n) => !isNaN(n));
        if (parts[0] != null) {
          apiFetch(`/exercises/${match.id}/preference`, {
            method: 'PATCH',
            body: JSON.stringify({ repRangeMin: parts[0], repRangeMax: parts[1] ?? parts[0], targetSets: ex.sets }),
          }).catch(() => {});
        }
      }

      // Working sets: the copied detail (extended or cut to the chosen count),
      // or the program's target with the carried-over weight.
      let working: DraftSet[];
      if (ex.detail) {
        const w = ex.detail.filter((s) => !s.isWarmup);
        working = Array.from({ length: ex.sets }, (_, i) => ({ ...(w[i] ?? w[w.length - 1] ?? emptySet()) }));
      } else {
        const target = parseProgramTarget(ex.reps);
        let lastKg: number | null = null;
        try {
          const last = await apiFetch<{ data: { weightKg: number | null } | null }>(`/exercises/${match.id}/last-set`);
          lastKg = last.data?.weightKg ?? null;
        } catch {
          /* no history */
        }
        const weightKg = targetLoad(lastKg, draft.loadMultiplier, opts.units);
        working = Array.from({ length: ex.sets }, () => ({
          ...emptySet(),
          reps: target.reps,
          durationSec: target.durationSec,
          distanceM: target.distanceM,
          weightKg,
          rpe: ex.rpe ?? null,
        }));
      }

      // Warm-ups: the copied ones, or a ladder on compound barbell work.
      const copiedWarmups = ex.detail?.filter((s) => s.isWarmup) ?? [];
      let warmups: DraftSet[] = copiedWarmups;
      const topKg = Math.max(0, ...working.map((s) => s.weightKg ?? 0));
      if (opts.warmups && copiedWarmups.length === 0 && match.category === 'COMPOUND' && topKg > 0) {
        warmups = WARMUP_LADDER.map((step) => ({
          ...emptySet(),
          isWarmup: true,
          reps: step.reps,
          weightKg: roundToLoadable(topKg * step.pct, opts.units),
        }));
      }

      for (const s of [...warmups, ...working]) {
        let supersetGroupId: string | null = null;
        if (s.supersetGroupId) {
          if (!groupMap.has(s.supersetGroupId)) groupMap.set(s.supersetGroupId, crypto.randomUUID());
          supersetGroupId = groupMap.get(s.supersetGroupId)!;
        }
        await apiFetch(`/workouts/${workoutId}/sets`, {
          method: 'POST',
          body: JSON.stringify({
            exerciseId: match.id,
            setNumber: setNumber++,
            reps: s.reps,
            weightKg: s.weightKg,
            bodyweightKg: s.bodyweightKg ?? null,
            durationSec: s.durationSec,
            distanceM: s.distanceM,
            rpe: s.rpe,
            isWarmup: s.isWarmup,
            isCompleted: false,
            supersetGroupId,
            notes: s.notes ?? null,
          }),
        });
      }
    } catch {
      /* skip an exercise that can't be found or created */
    }
  }

  if (order.length > 1) {
    await apiFetch(`/workouts/${workoutId}/exercise-order`, {
      method: 'PATCH',
      body: JSON.stringify({ exerciseOrder: order }),
    }).catch(() => {});
  }
  if (Object.keys(exerciseNotes).length > 0) {
    await apiFetch(`/workouts/${workoutId}`, {
      method: 'PATCH',
      body: JSON.stringify({ exerciseNotes }),
    }).catch(() => {});
  }
  return workoutId;
}

function emptySet(): DraftSet {
  return { reps: null, weightKg: null, rpe: null, durationSec: null, distanceM: null, isWarmup: false };
}
