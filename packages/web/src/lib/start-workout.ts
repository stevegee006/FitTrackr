import { apiFetch } from '@/lib/api-client';
import { roundToLoadable, type Units } from '@/lib/units';
import { inferExerciseDetails } from '@/lib/infer-exercise';
import { parseProgramTarget } from '@/lib/program-target';
import { WORKOUT_TYPE_LABELS } from '@fittrackr/shared';
import type { Exercise, Workout, WorkoutType } from '@fittrackr/shared';

/**
 * Every way a workout gets created, in one place.
 *
 * These used to live inside the pages that offered them — the program-day
 * start inside the 800-line programs page, the copy inside the calendar — so
 * the Today screen and the Start sheet had no way to reuse them. They are the
 * same operations wherever they are triggered from.
 *
 * None of them navigates. The caller decides where to go next, normally
 * `startedWorkoutUrl(id)` — the logger, already running.
 */

/** The logger for `id`, told to start its clock on arrival. */
export function startedWorkoutUrl(id: string): string {
  return `/workouts/${id}?start=1`;
}

export interface PlanExercise {
  name: string;
  sets: number;
  reps: string | number;
  rpe?: number;
  /** Program coaching note, carried onto the workout (see Workout.exerciseNotes). */
  notes?: string;
  primaryMuscle?: string;
  equipment?: string;
  category?: string;
}

export interface PlanStart {
  workoutType: WorkoutType;
  logDate: string;
  exercises: PlanExercise[];
  name?: string;
  programId?: string;
  programWeek?: number;
  programDay?: number;
  /** This week's load scaling, e.g. 0.875 on a deload. */
  loadMultiplier?: number;
  /** Scaled loads round to what can be loaded in these units. */
  units?: Units;
}

/**
 * A workout from a plan: a program day, or anything else shaped like one.
 *
 * Matches each exercise by name (creating it if the library has none), writes
 * the plan onto the sets — reps, a duration or a distance, whichever the
 * target's unit says — and loads each with the athlete's last working weight,
 * scaled by the week's multiplier.
 */
export async function createFromPlan(plan: PlanStart): Promise<string> {
  const { workoutType, logDate, exercises, programId, programWeek, programDay, loadMultiplier, units } = plan;
  const res = await apiFetch<{ data: { id: string } }>('/workouts', {
    method: 'POST',
    body: JSON.stringify({
      logDate,
      workoutType,
      name: plan.name ?? WORKOUT_TYPE_LABELS[workoutType],
      programId,
      programWeek,
      programDay,
    }),
  });
  const workoutId = res.data.id;
  // Collected as exercises are matched, then written once at the end: the ids
  // are not known until the search/create loop has run.
  const exerciseNotes: Record<string, string> = {};

  for (const ex of exercises) {
    try {
      const searchRes = await apiFetch<{ data: Exercise[] }>(
        `/exercises?search=${encodeURIComponent(ex.name)}&limit=5`,
      );
      let match: Exercise | undefined = searchRes.data[0];

      // Nothing found: create it, so the plan always arrives whole.
      if (!match) {
        // Prefer AI-provided fields; fall back to inference for older programs.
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
        match = created.data;
      }

      // The program's coaching note belongs to THIS session — "build to 30-35
      // min by Week 5" goes stale — so it rides on the workout, not the
      // exercise preference.
      if (typeof ex.notes === 'string' && ex.notes.trim()) {
        exerciseNotes[match.id] = ex.notes.trim().slice(0, 1000);
      }

      // Reps ("8-12"), time ("20 min") or distance ("250 m"). It used to be
      // parseInt'd into reps regardless: a 20-minute run arrived as 20 reps.
      const target = parseProgramTarget(ex.reps);

      // DELIBERATELY writes no exercise preference. A preference is the
      // athlete's standing choice; a generated program rewriting rep ranges
      // globally was a bug. The plan goes on this workout's sets.

      let weightKg: number | null = null;
      try {
        const lastSet = await apiFetch<{ data: { weightKg: number | null; reps: number | null } | null }>(
          `/exercises/${match.id}/last-set`,
        );
        weightKg = lastSet.data?.weightKg ?? null;
      } catch { /* no history — leave null */ }

      // A deload that cut sets but left the bar loaded the same is not a
      // deload. The template carries no weights, so the week's intent can only
      // reach the load here. Rounded to a load you can make — 5 lb or 2.5 kg
      // steps — not a quarter kilo that reads 117.9 lb.
      if (weightKg != null && loadMultiplier != null && loadMultiplier !== 1) {
        weightKg = Math.max(0, roundToLoadable(weightKg * loadMultiplier, units ?? 'METRIC'));
      }

      for (let i = 0; i < ex.sets; i++) {
        await apiFetch(`/workouts/${workoutId}/sets`, {
          method: 'POST',
          body: JSON.stringify({
            exerciseId: match.id,
            setNumber: i + 1,
            reps: target.reps,
            durationSec: target.durationSec,
            distanceM: target.distanceM,
            weightKg,
            rpe: ex.rpe ?? null,
            isWarmup: false,
          }),
        });
      }
    } catch { /* skip exercises that can't be found or created */ }
  }

  // One write at the end. Failing here must not lose the workout just built —
  // the notes are guidance; the session is the thing.
  if (Object.keys(exerciseNotes).length > 0) {
    await apiFetch(`/workouts/${workoutId}`, {
      method: 'PATCH',
      body: JSON.stringify({ exerciseNotes }),
    }).catch(() => {});
  }

  return workoutId;
}

/**
 * A copy of an earlier workout on `logDate`, every set unticked.
 *
 * Program links are NOT copied: a copy is the athlete's own session, and
 * inheriting programId would count it twice against adherence.
 */
export async function copyWorkout(id: string, logDate: string): Promise<string> {
  // Read the source in full rather than trusting a list payload, which
  // carries only what the cards render.
  const src = await apiFetch<{ data: Workout }>(`/workouts/${id}`);
  const w = src.data;

  const created = await apiFetch<{ data: { id: string } }>('/workouts', {
    method: 'POST',
    body: JSON.stringify({
      logDate,
      workoutType: w.workoutType,
      name: w.name ?? undefined,
      notes: w.notes ?? undefined,
    }),
  });
  const newId = created.data.id;

  // Superset group ids are uuids scoped to one workout. Reusing them would
  // leave two workouts sharing a grouping key, so each group is remapped.
  const groupMap = new Map<string, string>();
  const sets = [...(w.sets ?? [])].sort((a, b) => a.setNumber - b.setNumber);

  for (const s of sets) {
    let supersetGroupId: string | null = null;
    if (s.supersetGroupId) {
      if (!groupMap.has(s.supersetGroupId)) groupMap.set(s.supersetGroupId, crypto.randomUUID());
      supersetGroupId = groupMap.get(s.supersetGroupId)!;
    }
    await apiFetch(`/workouts/${newId}/sets`, {
      method: 'POST',
      body: JSON.stringify({
        exerciseId: s.exerciseId,
        setNumber: s.setNumber,
        reps: s.reps ?? null,
        weightKg: s.weightKg ?? null,
        bodyweightKg: s.bodyweightKg ?? null,
        durationSec: s.durationSec ?? null,
        distanceM: s.distanceM ?? null,
        rpe: s.rpe ?? null,
        isWarmup: s.isWarmup,
        isCompleted: false,
        supersetGroupId,
        notes: s.notes ?? null,
      }),
    });
  }

  // Order is a property of the workout, not its sets, so it is sent
  // separately or the copy comes out in insertion order.
  if (Array.isArray(w.exerciseOrder) && w.exerciseOrder.length > 0) {
    await apiFetch(`/workouts/${newId}/exercise-order`, {
      method: 'PATCH',
      body: JSON.stringify({ exerciseOrder: w.exerciseOrder }),
    });
  }
  return newId;
}

/** An empty workout of `workoutType` — only ever created on an explicit Start. */
export async function createEmpty(workoutType: WorkoutType, logDate: string): Promise<string> {
  const res = await apiFetch<{ data: Workout }>('/workouts', {
    method: 'POST',
    body: JSON.stringify({ logDate, workoutType, name: WORKOUT_TYPE_LABELS[workoutType] }),
  });
  return res.data.id;
}
