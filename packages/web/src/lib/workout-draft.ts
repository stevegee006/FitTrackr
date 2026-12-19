import { apiFetch } from '@/lib/api-client';
import { displayWeight, roundToLoadable, type Units } from '@/lib/units';
import { inferExerciseDetails } from '@/lib/infer-exercise';
import { parseProgramTarget } from '@/lib/program-target';
import { WORKOUT_TYPE_LABELS } from '@fittrackr/shared';
import type { Exercise, ExercisePlanEntry, Program, Workout, WorkoutSet, WorkoutType } from '@fittrackr/shared';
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
  const found = await apiFetch<{ data: Exercise[] }>(`/exercises?search=${encodeURIComponent(ex.name)}&limit=10`);
  // The exact name first: a search for "Bulgarian Split Squat" can rank
  // "Dumbbell Bulgarian Split Squat" (no history) above the one you log
  // (Round 4, M). Your own exercise beats the library's on a tie.
  const want = ex.name.trim().toLowerCase();
  const exact = found.data.filter((e) => e.name.trim().toLowerCase() === want);
  const pick = exact.find((e) => e.createdByUserId) ?? exact[0] ?? found.data[0];
  if (pick) return pick;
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

// ─── Starting load (Round 3, I.1 / I.2) ──────────────────────────────────────

/** One working set as `/exercises/:id/last-session` returns it. */
export interface LoadSet {
  setNumber?: number;
  reps: number | null;
  weightKg: number | null;
  rpe?: number | null;
  durationSec?: number | null;
  distanceM?: number | null;
}

/**
 * Where an exercise's starting weight comes from, and what to say about it.
 *
 * ONE source for the preview and for the workout it creates. They used to
 * disagree: the preview read the last session's sets, the create path read
 * `/last-set` ordered by row creation, and a Bulgarian split squat previewed
 * at 50 lb (Nov 14) started at 65 (from September).
 *
 * - `history`: the most recent PERFORMED session on or before the workout's
 *   date (finished, or with the exercise ticked — never a planned session),
 *   and its top working set: heaviest, then most reps.
 * - `suggested`: no history, so borrowed from the closest related lift the
 *   athlete has done (RDL or trap bar for a first deadlift), scaled down.
 *   Always labelled as a suggestion.
 * - `none`: neither — the UI says "Set a starting weight".
 */
export interface StartingLoad {
  source: 'history' | 'suggested' | 'none';
  /** The top working set of the last performed session, for "Last: 50 × 6 · Nov 14". */
  last: { weightKg: number | null; reps: number | null; logDate: string } | null;
  /** The unscaled starting weight: the last top set, or the suggestion. */
  baseKg: number | null;
  suggestion?: { fromName: string; sourceWeightKg: number; sourceReps: number | null; logDate: string };
}

/** The top working set: heaviest, then most reps. */
export function topWorkingSet<T extends LoadSet>(sets: T[]): T | null {
  return sets.reduce<T | null>((best, s) => {
    if (best == null) return s;
    const bw = best.weightKg ?? 0;
    const sw = s.weightKg ?? 0;
    if (sw !== bw) return sw > bw ? s : best;
    return (s.reps ?? 0) > (best.reps ?? 0) ? s : best;
  }, null);
}

/** Query key for {@link fetchStartingLoad}, so the preview and anything else share a cache entry. */
export const startingLoadKey = (exerciseId: string | undefined, logDate: string) =>
  ['exercise-starting-load', exerciseId, logDate] as const;

export async function fetchStartingLoad(
  exerciseId: string,
  logDate: string,
  opts: { excludeWorkoutId?: string } = {},
): Promise<StartingLoad> {
  const qs = new URLSearchParams({ performed: '1', before: logDate });
  if (opts.excludeWorkoutId) qs.set('excludeWorkoutId', opts.excludeWorkoutId);
  try {
    const res = await apiFetch<{ data: { logDate: string; sets: LoadSet[] } | null }>(
      `/exercises/${exerciseId}/last-session?${qs}`,
    );
    const top = topWorkingSet(res.data?.sets ?? []);
    if (res.data && top) {
      return {
        source: 'history',
        last: { weightKg: top.weightKg, reps: top.reps, logDate: String(res.data.logDate).slice(0, 10) },
        baseKg: top.weightKg != null && top.weightKg > 0 ? top.weightKg : null,
      };
    }
  } catch {
    /* fall through to a suggestion */
  }
  try {
    const sug = await apiFetch<{
      data: { fromName: string; sourceWeightKg: number; sourceReps: number | null; logDate: string; weightKg: number } | null;
    }>(`/exercises/${exerciseId}/suggested-load`);
    if (sug.data && sug.data.weightKg > 0) {
      return {
        source: 'suggested',
        last: null,
        baseKg: sug.data.weightKg,
        suggestion: {
          fromName: sug.data.fromName,
          sourceWeightKg: sug.data.sourceWeightKg,
          sourceReps: sug.data.sourceReps,
          logDate: String(sug.data.logDate).slice(0, 10),
        },
      };
    }
  } catch {
    /* nothing to suggest */
  }
  return { source: 'none', last: null, baseKg: null };
}

/**
 * The weight a program-day exercise starts at: the starting load × the week
 * multiplier, rounded to something you can load. A suggestion is rounded even
 * at ×1, since it was scaled on the server.
 */
export function startingWeight(load: StartingLoad | null | undefined, loadMultiplier: number | undefined, units: Units) {
  if (!load || load.baseKg == null) return null;
  if (load.source === 'suggested') {
    return Math.max(0, roundToLoadable(load.baseKg * (loadMultiplier ?? 1), units));
  }
  return targetLoad(load.baseKg, loadMultiplier, units);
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
      // The week's note rides on the workout as a banner (Round 3, H.1).
      sessionNote: draft.weekNote?.trim() ? draft.weekNote.trim().slice(0, 2000) : null,
      ...link,
    }),
  });
  const workoutId = res.data.id;
  const exerciseNotes: Record<string, string> = {};
  // What the plan prescribed per exercise (Round 3, H.1). Only for plans — a
  // program day or an AI plan — never a copy, whose "reps" is just what was
  // done last time.
  const exercisePlan: Record<string, ExercisePlanEntry> = {};
  const isPlan = !!draft.programId || !!draft.planRepRanges;
  const order: string[] = [];
  const groupMap = new Map<string, string>();
  let setNumber = 1;

  for (const ex of draft.exercises) {
    try {
      const match = await resolveExercise(ex, draft.workoutType);
      if (!match) continue;
      order.push(match.id);
      if (ex.notes?.trim()) exerciseNotes[match.id] = ex.notes.trim().slice(0, 1000);
      if (isPlan && !ex.detail) {
        const t = parseProgramTarget(ex.reps);
        const entry: ExercisePlanEntry = {
          repMin: t.reps,
          repMax: t.repsMax ?? t.reps,
          rpe: ex.rpe ?? null,
          name: ex.name.slice(0, 255),
        };
        if (entry.repMin != null || entry.rpe != null || exerciseNotes[match.id]) exercisePlan[match.id] = entry;
      }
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
        // The same lookup the preview showed (Round 3, I.1).
        const load = await fetchStartingLoad(match.id, draft.logDate, { excludeWorkoutId: workoutId });
        const weightKg = startingWeight(load, draft.loadMultiplier, opts.units);
        // Say where a borrowed weight came from in the workout too, not only
        // in the preview (Round 4, M).
        if (load.source === 'suggested' && load.suggestion && weightKg != null) {
          const sg = load.suggestion;
          const loadNote = `From ${sg.fromName} ${displayWeight(sg.sourceWeightKg, opts.units)}${sg.sourceReps != null ? ` × ${sg.sourceReps}` : ''}`.slice(0, 255);
          exercisePlan[match.id] = { ...(exercisePlan[match.id] ?? { name: ex.name.slice(0, 255) }), loadNote };
        }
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
  // One write at the end: the ids are not known until every exercise has been
  // resolved. Failing here must not lose the workout just built.
  const planPatch: Record<string, unknown> = {};
  if (Object.keys(exerciseNotes).length > 0) planPatch.exerciseNotes = exerciseNotes;
  if (Object.keys(exercisePlan).length > 0) planPatch.exercisePlan = exercisePlan;
  if (Object.keys(planPatch).length > 0) {
    await apiFetch(`/workouts/${workoutId}`, {
      method: 'PATCH',
      body: JSON.stringify(planPatch),
    }).catch(() => {});
  }
  return workoutId;
}

function emptySet(): DraftSet {
  return { reps: null, weightKg: null, rpe: null, durationSec: null, distanceM: null, isWarmup: false };
}
