import type { FastifyInstance } from 'fastify';
import type { CreateWorkoutInput, UpdateWorkoutInput, AddSetInput, UpdateSetInput, FinishWorkoutInput, WorkoutHealthInput, ImportHealthWorkoutsInput } from '@fittrackr/shared';
import { NotFoundError, ForbiddenError, AppError } from '../utils/errors.js';
import { buildWorkoutCsv, type ExportUnits } from './workout-export.js';
import { checkAndUpdatePersonalRecords, getPRsForWorkout, recomputePersonalRecords } from './personal-record.service.js';
import { tally, diffTally, performedSets } from './workout-summary.js';
import { sessionKind, dedupeImported, isSameImportedSession } from './session-kind.js';
import { Prisma } from '@prisma/client';

/**
 * A JSON column write: `undefined` leaves it alone, `null` (or an empty map)
 * clears it to SQL NULL. Prisma will not take a bare `null` for a Json field.
 */
function jsonField(v: Record<string, unknown> | null | undefined) {
  if (v === undefined) return undefined;
  if (v === null || Object.keys(v).length === 0) return Prisma.DbNull;
  return v as Prisma.InputJsonValue;
}

/** Drop one exercise's key from a per-exercise JSON map; null when it empties. */
function withoutKey(json: unknown, key: string): Record<string, unknown> | null {
  if (!json || typeof json !== 'object' || Array.isArray(json)) return null;
  const o = { ...(json as Record<string, unknown>) };
  delete o[key];
  return Object.keys(o).length ? o : null;
}

/**
 * Ownership guard for the handful of routes that write sets with a raw
 * `updateMany` instead of going through a service function. Throws the same
 * errors the service functions do, so the error handler shapes it identically.
 */
export async function assertWorkoutOwner(
  fastify: FastifyInstance,
  userId: string,
  workoutId: string,
) {
  const workout = await fastify.prisma.workout.findUnique({
    where: { id: workoutId },
    select: { userId: true },
  });
  if (!workout) throw new NotFoundError('Workout');
  if (workout.userId !== userId) throw new ForbiddenError('Not your workout');
}

export async function createWorkout(
  fastify: FastifyInstance,
  userId: string,
  data: CreateWorkoutInput,
) {
  return fastify.prisma.workout.create({
    data: {
      userId,
      logDate: new Date(data.logDate + 'T00:00:00Z'),
      workoutType: data.workoutType,
      name: data.name ?? null,
      notes: data.notes ?? null,
      durationMin: data.durationMin ?? null,
      programId: data.programId ?? null,
      programWeek: data.programWeek ?? null,
      programDay: data.programDay ?? null,
      // What the program said for this session (Round 3, H.1).
      exerciseNotes: jsonField(data.exerciseNotes ?? undefined),
      exercisePlan: jsonField(data.exercisePlan ?? undefined),
      sessionNote: data.sessionNote?.trim() || null,
    },
    include: { sets: { include: { exercise: true }, orderBy: { setNumber: 'asc' } } },
  });
}

export async function getWorkouts(
  fastify: FastifyInstance,
  userId: string,
  query: { from?: string; to?: string; page: number; limit: number },
) {
  const { from, to, page, limit } = query;
  const skip = (page - 1) * limit;

  const where: any = { userId };
  if (from || to) {
    where.logDate = {};
    if (from) where.logDate.gte = new Date(from + 'T00:00:00Z');
    if (to) where.logDate.lte = new Date(to + 'T23:59:59Z');
  }

  const [rows, total] = await Promise.all([
    fastify.prisma.workout.findMany({
      where,
      orderBy: [{ logDate: 'desc' }, { createdAt: 'asc' }],
      skip,
      take: limit,
      include: {
        sets: {
          where: { isWarmup: false },
          include: { exercise: { select: { id: true, name: true, primaryMuscle: true } } },
          orderBy: { setNumber: 'asc' },
        },
      },
    }),
    fastify.prisma.workout.count({ where }),
  ]);

  // Each row says how it counts (strength / cardio / neither), so the client
  // never sums raw rows again — see session-kind.ts. Imported duplicates
  // already in the database are dropped rather than shown twice.
  const items = dedupeImported(rows).map((w) => ({ ...w, kind: sessionKind(w) }));

  return { data: items, meta: { page, totalPages: Math.ceil(total / limit) || 1, total } };
}

export async function getWorkoutById(fastify: FastifyInstance, userId: string, id: string) {
  const workout = await fastify.prisma.workout.findUnique({
    where: { id },
    include: {
      sets: {
        include: { exercise: { select: { id: true, name: true, primaryMuscle: true, equipment: true } } },
        orderBy: { setNumber: 'asc' },
      },
    },
  });
  if (!workout) throw new NotFoundError('Workout');
  if (workout.userId !== userId) throw new ForbiddenError('Not your workout');
  return workout;
}

export async function updateWorkout(
  fastify: FastifyInstance,
  userId: string,
  id: string,
  data: UpdateWorkoutInput,
) {
  const workout = await fastify.prisma.workout.findUnique({ where: { id } });
  if (!workout) throw new NotFoundError('Workout');
  if (workout.userId !== userId) throw new ForbiddenError('Not your workout');

  return fastify.prisma.workout.update({
    where: { id },
    data: {
      ...(data.logDate !== undefined && { logDate: new Date(data.logDate + 'T00:00:00Z') }),
      ...(data.workoutType !== undefined && { workoutType: data.workoutType }),
      ...(data.name !== undefined && { name: data.name }),
      ...(data.notes !== undefined && { notes: data.notes }),
      ...(data.durationMin !== undefined && { durationMin: data.durationMin }),
      // Whole-map replacement, as the client sends them. exerciseNotes was
      // accepted by the schema but never written here, so program cues sent
      // after a program-day start were silently dropped (Round 3, H).
      ...(data.exerciseNotes !== undefined && { exerciseNotes: jsonField(data.exerciseNotes) }),
      ...(data.exercisePlan !== undefined && { exercisePlan: jsonField(data.exercisePlan) }),
      ...(data.sessionNote !== undefined && { sessionNote: data.sessionNote?.trim() || null }),
    },
    include: { sets: { include: { exercise: true }, orderBy: { setNumber: 'asc' } } },
  });
}

export async function deleteWorkout(fastify: FastifyInstance, userId: string, id: string) {
  const workout = await fastify.prisma.workout.findUnique({ where: { id } });
  if (!workout) throw new NotFoundError('Workout');
  if (workout.userId !== userId) throw new ForbiddenError('Not your workout');
  await fastify.prisma.workout.delete({ where: { id } });
}

export async function addSet(
  fastify: FastifyInstance,
  userId: string,
  workoutId: string,
  data: AddSetInput,
) {
  const workout = await fastify.prisma.workout.findUnique({ where: { id: workoutId } });
  if (!workout) throw new NotFoundError('Workout');
  if (workout.userId !== userId) throw new ForbiddenError('Not your workout');

  const set = await fastify.prisma.workoutSet.create({
    data: {
      workoutId,
      exerciseId: data.exerciseId,
      setNumber: data.setNumber,
      reps: data.reps ?? null,
      weightKg: data.weightKg ?? null,
      bodyweightKg: data.bodyweightKg ?? null,
      durationSec: data.durationSec ?? null,
      distanceM: data.distanceM ?? null,
      rpe: data.rpe ?? null,
      isWarmup: data.isWarmup ?? false,
      notes: data.notes ?? null,
    },
    include: { exercise: { select: { id: true, name: true, primaryMuscle: true, equipment: true } } },
  });

  // A set is created UNTICKED — by the replay when an exercise is added, and
  // by the AI planner writing a week ahead. Awarding a record here meant a
  // number nobody had lifted became a personal best the instant it was
  // written. Ticking it triggers the recompute in updateSet below, which is
  // where a real PR now comes from.
  if (!set.isWarmup && set.isCompleted) {
    await checkAndUpdatePersonalRecords(fastify, userId, set, workout.logDate);
  }

  // Maintain exerciseOrder — append this exercise if not already tracked
  if (!workout.exerciseOrder.includes(data.exerciseId)) {
    await fastify.prisma.workout.update({
      where: { id: workoutId },
      data: { exerciseOrder: [...workout.exerciseOrder, data.exerciseId] },
    });
  }

  return set;
}

export async function reorderExercises(
  fastify: FastifyInstance,
  userId: string,
  workoutId: string,
  exerciseOrder: string[],
) {
  const workout = await fastify.prisma.workout.findUnique({ where: { id: workoutId } });
  if (!workout) throw new NotFoundError('Workout');
  if (workout.userId !== userId) throw new ForbiddenError('Not your workout');
  return fastify.prisma.workout.update({ where: { id: workoutId }, data: { exerciseOrder } });
}

/**
 * Write a weight and/or rep count across every set of one exercise in this
 * workout that has NOT been ticked off yet.
 *
 * One request rather than one PATCH per set, and deliberately so: the logger
 * already trips the API rate limit during a dense session (see the note in
 * SetRow about four PATCHes per tap), and a five-set exercise would otherwise
 * turn a single blur into five more.
 *
 * WARMUPS ARE EXCLUDED. A warmup's lighter load is the whole point of it, and
 * carrying the working weight down onto it would silently undo a ladder.
 *
 * No personal-record recompute: these sets are incomplete by definition, and
 * an incomplete set has never counted toward a record.
 */
export async function applyToIncompleteSets(
  fastify: FastifyInstance,
  userId: string,
  workoutId: string,
  exerciseId: string,
  data: { reps?: number | null; weightKg?: number | null; distanceM?: number | null },
) {
  const workout = await fastify.prisma.workout.findUnique({ where: { id: workoutId } });
  if (!workout) throw new NotFoundError('Workout');
  if (workout.userId !== userId) throw new ForbiddenError('Not your workout');

  const fields = {
    ...(data.reps !== undefined && { reps: data.reps }),
    ...(data.weightKg !== undefined && { weightKg: data.weightKg }),
    ...(data.distanceM !== undefined && { distanceM: data.distanceM }),
  };
  if (Object.keys(fields).length === 0) return { updated: 0 };

  const result = await fastify.prisma.workoutSet.updateMany({
    where: { workoutId, exerciseId, isCompleted: false, isWarmup: false },
    data: fields,
  });

  return { updated: result.count };
}

export async function updateSet(
  fastify: FastifyInstance,
  userId: string,
  workoutId: string,
  setId: string,
  data: UpdateSetInput,
) {
  const workout = await fastify.prisma.workout.findUnique({ where: { id: workoutId } });
  if (!workout) throw new NotFoundError('Workout');
  if (workout.userId !== userId) throw new ForbiddenError('Not your workout');

  const set = await fastify.prisma.workoutSet.findUnique({ where: { id: setId } });
  if (!set || set.workoutId !== workoutId) throw new NotFoundError('Set');

  const updated = await fastify.prisma.workoutSet.update({
    where: { id: setId },
    data: {
      ...(data.reps !== undefined && { reps: data.reps }),
      ...(data.weightKg !== undefined && { weightKg: data.weightKg }),
      ...(data.bodyweightKg !== undefined && { bodyweightKg: data.bodyweightKg }),
      ...(data.durationSec !== undefined && { durationSec: data.durationSec }),
      ...(data.distanceM !== undefined && { distanceM: data.distanceM }),
      ...(data.rpe !== undefined && { rpe: data.rpe }),
      ...(data.isWarmup !== undefined && { isWarmup: data.isWarmup }),
      ...(data.isCompleted !== undefined && { isCompleted: data.isCompleted }),
      ...(data.notes !== undefined && { notes: data.notes }),
    },
    include: { exercise: { select: { id: true, name: true, primaryMuscle: true, equipment: true } } },
  });

  // Recompute rather than compare: an edit can LOWER a value, and the upward-
  // only check could never retract a record set from a mistyped number.
  //
  // `isCompleted` is in this list because ticking a set is now what earns the
  // record — without it, a genuine PR would never be awarded at all, since
  // sets are created untouched and only ticked later.
  if (
    data.weightKg !== undefined || data.reps !== undefined ||
    data.isWarmup !== undefined || data.isCompleted !== undefined
  ) {
    await recomputePersonalRecords(fastify, userId, updated.exerciseId);
  }

  return updated;
}

export async function deleteSet(
  fastify: FastifyInstance,
  userId: string,
  workoutId: string,
  setId: string,
) {
  const workout = await fastify.prisma.workout.findUnique({ where: { id: workoutId } });
  if (!workout) throw new NotFoundError('Workout');
  if (workout.userId !== userId) throw new ForbiddenError('Not your workout');

  const set = await fastify.prisma.workoutSet.findUnique({ where: { id: setId } });
  if (!set || set.workoutId !== workoutId) throw new NotFoundError('Set');

  await fastify.prisma.workoutSet.delete({ where: { id: setId } });

  // The deleted set may have been the one holding a record.
  await recomputePersonalRecords(fastify, userId, set.exerciseId);
}

/**
 * Finalize a workout: stamp `completedAt` and, if the caller measured one,
 * store the duration.
 *
 * `completedAt` is server time and never taken from the request — a client
 * clock has already written nonsense into this table once (see the ~29.8
 * million minute duration in sharp edge #72).
 *
 * `durationMin` is only written when supplied. Finishing is now reachable on a
 * workout whose clock never ran in this browser, and the old behaviour —
 * always writing `max(1, elapsed/60)` — would silently replace a real
 * duration with 1 minute.
 */
export async function finishWorkout(
  fastify: FastifyInstance,
  userId: string,
  workoutId: string,
  data: FinishWorkoutInput,
) {
  await assertWorkoutOwner(fastify, userId, workoutId);

  return fastify.prisma.workout.update({
    where: { id: workoutId },
    data: {
      completedAt: new Date(),
      ...(data.durationMin != null && { durationMin: data.durationMin }),
    },
    include: { sets: { include: { exercise: true }, orderBy: { setNumber: 'asc' } } },
  });
}

/**
 * Record what the watch measured for a session.
 *
 * Separate from finishWorkout on purpose. The numbers are not available when
 * Finish is pressed: the watch has to end its session, and HealthKit has to
 * save the workout, before anything can be read back. Folding them into finish
 * would mean either blocking the summary on HealthKit or losing them entirely.
 *
 * Only ever writes values that were supplied — a later call with nothing to
 * report must not blank what an earlier one recorded.
 */
export async function recordWorkoutHealth(
  fastify: FastifyInstance,
  userId: string,
  workoutId: string,
  data: WorkoutHealthInput,
) {
  await assertWorkoutOwner(fastify, userId, workoutId);

  return fastify.prisma.workout.update({
    where: { id: workoutId },
    data: {
      ...(data.avgHeartRateBpm != null && { avgHeartRateBpm: data.avgHeartRateBpm }),
      ...(data.activeEnergyKcal != null && { activeEnergyKcal: data.activeEnergyKcal }),
    },
  });
}

/**
 * Take in workouts recorded elsewhere — the watch's own Workout app, or any
 * other fitness app — as read from HealthKit.
 *
 * Upserted on `externalId`, the HKWorkout UUID, because the phone re-sends a
 * rolling window on every app open rather than tracking an anchor. That is a
 * deliberate trade: an anchor is more efficient and much less safe, since
 * advancing it before the POST succeeded would lose workouts permanently with
 * nothing to notice.
 *
 * Existing rows are NOT overwritten wholesale. A user who renamed an imported
 * walk, or set its type, must not have that undone on the next app open — only
 * the measurements are refreshed, since HealthKit is authoritative for those.
 *
 * The phone already filters out anything FitTrackr itself wrote; without that
 * every logged session would come back as a duplicate.
 *
 * Imported workouts count as workout days for the frequency ring and the
 * streak. Per-muscle volume targets are unaffected, since those count sets and
 * these carry none.
 */
export async function importHealthWorkouts(
  fastify: FastifyInstance,
  userId: string,
  data: ImportHealthWorkoutsInput,
) {
  let created = 0;
  let updated = 0;
  let duplicates = 0;

  for (const w of data.workouts) {
    const existing = await fastify.prisma.workout.findFirst({
      where: { userId, externalId: w.externalId },
      select: { id: true },
    });

    // The same session under a DIFFERENT HealthKit UUID — the watch and the
    // phone both saved one walk, or a second app re-exported it. The UUID
    // upsert cannot see that, so match on type, day, name, duration and end
    // time (two minutes either side) before creating another row (D.2).
    if (!existing) {
      const sameDay = await fastify.prisma.workout.findMany({
        where: { userId, source: 'HEALTHKIT', logDate: new Date(w.logDate + 'T00:00:00Z') },
        select: { workoutType: true, name: true, logDate: true, durationMin: true, completedAt: true },
      });
      const incoming = {
        workoutType: w.workoutType,
        name: w.name,
        logDate: w.logDate,
        durationMin: w.durationMin ?? null,
        completedAt: w.completedAt ?? null,
      };
      if (sameDay.some((d) => isSameImportedSession(d, incoming))) {
        duplicates++;
        continue;
      }
    }

    const measurements = {
      durationMin: w.durationMin ?? null,
      distanceM: w.distanceM ?? null,
      avgHeartRateBpm: w.avgHeartRateBpm ?? null,
      activeEnergyKcal: w.activeEnergyKcal ?? null,
      completedAt: w.completedAt ? new Date(w.completedAt) : null,
    };

    if (existing) {
      await fastify.prisma.workout.update({
        where: { id: existing.id },
        data: measurements,
      });
      updated++;
    } else {
      await fastify.prisma.workout.create({
        data: {
          userId,
          externalId: w.externalId,
          source: 'HEALTHKIT',
          name: w.name,
          workoutType: w.workoutType,
          logDate: new Date(w.logDate + 'T00:00:00Z'),
          ...measurements,
        },
      });
      created++;
    }
  }

  return { created, updated, duplicates, received: data.workouts.length };
}

/**
 * Reopen a finished workout so it can be logged into again.
 *
 * Finishing must not be a one-way door: the author finishes a session, notices
 * a missed set, and needs to add it. The duration is deliberately left alone —
 * reopening is not "unfinishing", and the recorded time is still the truth
 * until Finish measures a new one.
 */
export async function reopenWorkout(
  fastify: FastifyInstance,
  userId: string,
  workoutId: string,
) {
  await assertWorkoutOwner(fastify, userId, workoutId);

  return fastify.prisma.workout.update({
    where: { id: workoutId },
    data: { completedAt: null },
    include: { sets: { include: { exercise: true }, orderBy: { setNumber: 'asc' } } },
  });
}

/**
 * Remove an exercise from a workout entirely — every set of it, in one request.
 *
 * Deleting a mis-added exercise used to mean tapping the trash on each set in
 * turn: N requests, N refetches, and the exercise only disappearing on the last
 * one. Doing it server-side also lets three things be handled that the
 * per-set path cannot:
 *
 *  - `exerciseOrder` is PRUNED here. Everywhere else that array is append-only
 *    (`addSet` adds, nothing removes), so it accumulates ids for exercises with
 *    no sets left and the frontend has to filter them out defensively. This is
 *    the one path that knows for certain the exercise is gone.
 *  - A superset group left with fewer than two exercises is dissolved. A group
 *    of one is not a superset, and the logger's round-based rest timer keys off
 *    group membership.
 *  - PRs are recomputed once at the end rather than once per deleted set.
 */
export async function deleteWorkoutExercise(
  fastify: FastifyInstance,
  userId: string,
  workoutId: string,
  exerciseId: string,
) {
  const workout = await fastify.prisma.workout.findUnique({ where: { id: workoutId } });
  if (!workout) throw new NotFoundError('Workout');
  if (workout.userId !== userId) throw new ForbiddenError('Not your workout');

  const sets = await fastify.prisma.workoutSet.findMany({
    where: { workoutId, exerciseId },
    select: { id: true, supersetGroupId: true },
  });
  if (sets.length === 0) throw new NotFoundError('Exercise in this workout');

  const groupIds = [
    ...new Set(sets.map((s) => s.supersetGroupId).filter((g): g is string => g != null)),
  ];

  await fastify.prisma.$transaction(async (tx) => {
    await tx.workoutSet.deleteMany({ where: { workoutId, exerciseId } });

    await tx.workout.update({
      where: { id: workoutId },
      data: {
        exerciseOrder: workout.exerciseOrder.filter((e) => e !== exerciseId),
        // Its cue and prescription go with it, or re-adding it later would
        // resurrect a plan the athlete removed.
        exerciseNotes: jsonField(withoutKey(workout.exerciseNotes, exerciseId)),
        exercisePlan: jsonField(withoutKey(workout.exercisePlan, exerciseId)),
      },
    });

    for (const groupId of groupIds) {
      const remaining = await tx.workoutSet.findMany({
        where: { workoutId, supersetGroupId: groupId },
        select: { exerciseId: true },
      });
      if (new Set(remaining.map((r) => r.exerciseId)).size < 2) {
        await tx.workoutSet.updateMany({
          where: { workoutId, supersetGroupId: groupId },
          data: { supersetGroupId: null },
        });
      }
    }
  });

  // Outside the transaction, like deleteSet: this does its own writes and a
  // failure here must not roll back a deletion the user already saw succeed.
  await recomputePersonalRecords(fastify, userId, exerciseId);

  return { deletedSets: sets.length };
}

/**
 * End-of-workout summary: session totals, a per-exercise comparison against the
 * most recent PREVIOUS session containing that exercise, and any PRs set today.
 *
 * "Previous" is per exercise, not per workout — if you last benched three
 * sessions ago, that is what today is compared against.
 */
export async function getWorkoutSummary(
  fastify: FastifyInstance,
  userId: string,
  workoutId: string,
) {
  const workout = await getWorkoutById(fastify, userId, workoutId);

  const working = (workout.sets ?? []).filter((s) => !s.isWarmup);
  // Only what was actually performed. Replayed prefill that was never ticked
  // used to be counted as work — see performedSets for the per-workout rule.
  const performed = performedSets(working);
  const exerciseIds = [...new Set(performed.map((s) => s.exerciseId))];

  // One query for every prior appearance of today's exercises, newest first.
  const priorSets = exerciseIds.length
    ? await fastify.prisma.workoutSet.findMany({
        where: {
          exerciseId: { in: exerciseIds },
          isWarmup: false,
          workoutId: { not: workoutId },
          workout: { userId, logDate: { lte: workout.logDate } },
        },
        select: {
          exerciseId: true, reps: true, weightKg: true,
          durationSec: true, distanceM: true,
          // Needed so the "last time" side applies the same performed-vs-
          // prefilled rule the current side does.
          isCompleted: true,
          workoutId: true, workout: { select: { logDate: true } },
        },
        orderBy: [{ workout: { logDate: 'desc' } }, { setNumber: 'asc' }],
      })
    : [];

  // Group each exercise's prior sets by the single most recent workout it appeared in.
  const previousByExercise = new Map<string, { logDate: Date; sets: typeof priorSets }>();
  for (const s of priorSets) {
    const seen = previousByExercise.get(s.exerciseId);
    if (!seen) {
      previousByExercise.set(s.exerciseId, { logDate: s.workout.logDate, sets: [s] });
    } else if (seen.sets[0].workoutId === s.workoutId) {
      seen.sets.push(s);
    }
    // Sets from older workouts are ignored — the list is already date-ordered.
  }

  // The program's cue and prescription in effect for this session (Round 3,
  // H.2), so the recap can say what the plan asked for.
  const cues = (workout.exerciseNotes ?? {}) as Record<string, string>;
  const plans = (workout.exercisePlan ?? {}) as Record<string, { repMin?: number | null; repMax?: number | null; rpe?: number | null }>;

  const exercises = exerciseIds.map((exerciseId) => {
    const mine = performed.filter((s) => s.exerciseId === exerciseId);
    const current = tally(mine);
    const prevEntry = previousByExercise.get(exerciseId);
    // The previous entry is a single workout's sets, so the same per-workout
    // rule applies to it directly.
    const previous = prevEntry ? tally(performedSets(prevEntry.sets)) : null;

    const delta = previous ? diffTally(current, previous) : null;

    return {
      exerciseId,
      name: mine[0]?.exercise?.name ?? 'Exercise',
      primaryMuscle: mine[0]?.exercise?.primaryMuscle ?? null,
      current,
      previous,
      previousDate: prevEntry ? prevEntry.logDate.toISOString().split('T')[0] : null,
      delta,
      isFirstTime: previous == null,
      cue: typeof cues[exerciseId] === 'string' ? cues[exerciseId] : null,
      plan: plans[exerciseId]
        ? { repMin: plans[exerciseId].repMin ?? null, repMax: plans[exerciseId].repMax ?? null, rpe: plans[exerciseId].rpe ?? null }
        : null,
    };
  });

  const totals = tally(performed);
  const prs = await getPRsForWorkout(fastify, userId, workoutId);

  return {
    workout: {
      id: workout.id,
      name: workout.name,
      workoutType: workout.workoutType,
      logDate: workout.logDate.toISOString().split('T')[0],
      durationMin: workout.durationMin,
      completedAt: workout.completedAt?.toISOString() ?? null,
      // NULL means the session was never measured — a phone-only workout, or
      // one from before the watch app. The recap says nothing rather than
      // showing a zero that looks like a terrible effort.
      avgHeartRateBpm: workout.avgHeartRateBpm,
      activeEnergyKcal: workout.activeEnergyKcal,
      programWeek: workout.programWeek,
      sessionNote: workout.sessionNote,
    },
    totals: {
      exercises: exerciseIds.length,
      sets: totals.sets,
      totalReps: totals.totalReps,
      volumeKg: Math.round(totals.volumeKg),
      durationSec: totals.durationSec,
      distanceM: Math.round(totals.distanceM),
      warmupSets: (workout.sets ?? []).length - working.length,
      // Logged but never ticked. Surfaced rather than silently dropped, so the
      // recap explains why it shows fewer sets than the logger does — and so
      // "I forgot to tick them" is visible instead of looking like lost data.
      skippedSets: working.length - performed.length,
    },
    exercises,
    personalRecords: prs.map((p) => ({
      exerciseId: p.exerciseId,
      exerciseName: p.exercise?.name ?? 'Exercise',
      recordType: p.recordType,
      value: p.value,
    })),
  };
}

export async function getWeeklyVolume(
  fastify: FastifyInstance,
  userId: string,
  from: string,
  to: string,
  excludeIds: string[] = [],
) {
  const sets = await fastify.prisma.workoutSet.findMany({
    where: {
      workout: {
        userId,
        ...(excludeIds.length ? { id: { notIn: excludeIds } } : {}),
        logDate: {
          gte: new Date(from + 'T00:00:00Z'),
          lte: new Date(to + 'T23:59:59Z'),
        },
      },
      isWarmup: false,
    },
    select: {
      reps: true, weightKg: true, isCompleted: true, workoutId: true,
      // Needed to tell a planned workout from a finished one — see below.
      workout: { select: { completedAt: true } },
      exercise: { select: { primaryMuscle: true } },
    },
  });

  // Same performed-vs-prefilled rule as the recap, applied per workout — the
  // rings and the undertrained-muscle nudge counted replayed sets nobody did,
  // so the dashboard could report a muscle at target on work that never
  // happened. See performedSets for why the fallback is per workout.
  const byWorkout = new Map<string, typeof sets>();
  for (const s of sets) {
    const bucket = byWorkout.get(s.workoutId);
    if (bucket) bucket.push(s);
    else byWorkout.set(s.workoutId, [s]);
  }
  // `isFinished` matters here more than anywhere. The rings are the headline
  // numbers on the dashboard, and an AI-planned week arrives as workouts full
  // of untouched rows — which the bare rule reads as work already done. A plan
  // for Thursday was adding its sets and its tonnage to Monday's totals.
  const performed = [...byWorkout.values()].flatMap((ws) =>
    performedSets(ws, { isFinished: ws[0]?.workout?.completedAt != null }),
  );

  const volumeByMuscle: Record<string, number> = {};
  let totalWeightKg = 0;
  for (const set of performed) {
    const muscle = set.exercise.primaryMuscle;
    volumeByMuscle[muscle] = (volumeByMuscle[muscle] ?? 0) + 1;
    if (set.reps != null && set.weightKg != null) {
      totalWeightKg += set.reps * set.weightKg;
    }
  }

  // Active energy is per WORKOUT, not per set, so it is summed separately from
  // the set-derived numbers above. Only workouts that actually carry a
  // measurement contribute; `recorded` lets the dashboard distinguish "no
  // calories burned" from "nothing was measured this week", which look
  // identical as a bare zero.
  const energyRows = await fastify.prisma.workout.findMany({
    where: {
      userId,
      logDate: {
        gte: new Date(from + 'T00:00:00Z'),
        lte: new Date(to + 'T23:59:59Z'),
      },
      activeEnergyKcal: { not: null },
    },
    select: { activeEnergyKcal: true },
  });
  const activeEnergyKcal = energyRows.reduce((sum, w) => sum + (w.activeEnergyKcal ?? 0), 0);

  return {
    volumeByMuscle,
    totalWeightKg: Math.round(totalWeightKg),
    activeEnergyKcal,
    energyWorkouts: energyRows.length,
  };
}

export async function getWorkoutRange(
  fastify: FastifyInstance,
  userId: string,
  from: string,
  to: string,
) {
  const rows = await fastify.prisma.workout.findMany({
    where: {
      userId,
      logDate: {
        gte: new Date(from + 'T00:00:00Z'),
        lte: new Date(to + 'T23:59:59Z'),
      },
    },
    orderBy: [{ logDate: 'asc' }, { createdAt: 'asc' }],
    include: {
      _count: { select: { sets: true } },
      // Only what sessionKind needs to apply the performed-set rule.
      sets: { where: { isWarmup: false }, select: { isCompleted: true, reps: true, weightKg: true } },
    },
  });
  // `kind` lets the streak and the week strip count strength and cardio
  // separately (D.2); the sets were only fetched to decide it.
  return dedupeImported(rows).map(({ sets, ...w }) => ({ ...w, kind: sessionKind({ ...w, sets }) }));
}

/**
 * Point this workout's sets at a DIFFERENT exercise, keeping everything else.
 *
 * The case this exists for: a generated program prescribes "Seated Dumbbell
 * Overhead Press" while the athlete's four years of history sit under
 * "Dumbbell Shoulder Press". Before this, the only route was deleting the
 * exercise and re-adding the right one, which lost the prescribed sets, reps
 * and RPE — the plan — in order to fix the label on it.
 *
 * Everything about the sets is preserved: order, reps, loads, RPE, warmup
 * flags, completion, superset membership and notes. Only which exercise they
 * belong to changes.
 *
 * `exerciseOrder` is rewritten in place rather than appended, so the exercise
 * keeps its position in the session.
 *
 * Refuses when the target is ALREADY in this workout. Merging would have to
 * renumber two sets of sets into one sequence and silently interleave a plan
 * with a record; "remove one and switch the other" is the honest way to ask
 * for that, and it is the caller's decision to make.
 */
export async function switchWorkoutExercise(
  fastify: FastifyInstance,
  userId: string,
  workoutId: string,
  fromExerciseId: string,
  toExerciseId: string,
) {
  if (fromExerciseId === toExerciseId) return { switched: 0 };

  const workout = await fastify.prisma.workout.findUnique({ where: { id: workoutId } });
  if (!workout) throw new NotFoundError('Workout');
  if (workout.userId !== userId) throw new ForbiddenError('Not your workout');

  // The target must exist and be visible to this user, or the switch would
  // point every set at nothing.
  const target = await fastify.prisma.exercise.findFirst({
    where: { id: toExerciseId, OR: [{ createdByUserId: userId }, { createdByUserId: null }] },
    select: { id: true },
  });
  if (!target) throw new NotFoundError('Exercise');

  const existing = await fastify.prisma.workoutSet.count({
    where: { workoutId, exerciseId: toExerciseId },
  });
  if (existing > 0) {
    throw new AppError(
      409,
      'EXERCISE_ALREADY_IN_WORKOUT',
      'That exercise is already in this workout. Remove one of them first.',
    );
  }

  const count = await fastify.prisma.workoutSet.count({
    where: { workoutId, exerciseId: fromExerciseId },
  });
  if (count === 0) throw new NotFoundError('Exercise in this workout');

  await fastify.prisma.$transaction(async (tx) => {
    await tx.workoutSet.updateMany({
      where: { workoutId, exerciseId: fromExerciseId },
      data: { exerciseId: toExerciseId },
    });

    // In place: the exercise keeps its slot in the session rather than jumping
    // to the end. A workout whose order array never mentioned it (older rows,
    // see #13) gets it appended instead of silently losing the position.
    const order = workout.exerciseOrder.includes(fromExerciseId)
      ? workout.exerciseOrder.map((e) => (e === fromExerciseId ? toExerciseId : e))
      : [...workout.exerciseOrder, toExerciseId];

    // The cue belonged to the old exercise ("feet low and narrow" on a hack
    // squat is wrong on a leg press), so it is dropped, not carried (Round 3,
    // H.3). The rep range and RPE are the slot's prescription and move to the
    // new exercise — but without the program name, so "Save to program"
    // cannot write the new exercise's cue onto the old one.
    const plan = (workout.exercisePlan && typeof workout.exercisePlan === 'object' && !Array.isArray(workout.exercisePlan))
      ? (workout.exercisePlan as Record<string, Record<string, unknown>>)
      : null;
    let nextPlan: Record<string, unknown> | null | undefined;
    if (plan && plan[fromExerciseId]) {
      const { name: _drop, ...rest } = plan[fromExerciseId];
      nextPlan = { ...withoutKey(plan, fromExerciseId), [toExerciseId]: rest };
    }

    await tx.workout.update({
      where: { id: workoutId },
      data: {
        exerciseOrder: order,
        exerciseNotes: jsonField(withoutKey(workout.exerciseNotes, fromExerciseId)),
        ...(nextPlan !== undefined && { exercisePlan: jsonField(nextPlan) }),
      },
    });
  });

  // Both exercises' records are now wrong: the old one may still hold a best
  // set by sets that no longer belong to it, and the new one has gained work
  // it has never been compared against. Recompute rather than compare, for the
  // reason in the note above recomputePersonalRecords — raising-only logic
  // cannot lower a record that should no longer stand.
  await recomputePersonalRecords(fastify, userId, fromExerciseId);
  await recomputePersonalRecords(fastify, userId, toExerciseId);

  return { switched: count };
}

/**
 * Workout history as CSV, one row per set.
 *
 * A dedicated query rather than reusing `getWorkoutRange`: that one returns a
 * `_count` and no sets at all, which is why the old export reported zero sets
 * on every row. Widening it instead would make the calendar — which calls it
 * on every month change — drag a full set list it never renders.
 *
 * Built on the server so the CSV writer can be tested; quoting is exactly the
 * kind of code that looks right and mangles one field in a hundred.
 */
export async function exportWorkoutsCsv(
  fastify: FastifyInstance,
  userId: string,
  from: string,
  to: string,
) {
  const settings = await fastify.prisma.userSettings.findUnique({ where: { userId } });
  const units: ExportUnits = settings?.preferredUnits === 'IMPERIAL' ? 'IMPERIAL' : 'METRIC';

  const workouts = await fastify.prisma.workout.findMany({
    where: {
      userId,
      logDate: { gte: new Date(from + 'T00:00:00Z'), lte: new Date(to + 'T23:59:59Z') },
    },
    orderBy: { logDate: 'asc' },
    include: {
      sets: {
        // The order the session was performed in, so the file reads like the
        // workout did. `exerciseOrder` is the display order and is not
        // reflected here — set id order is the honest record of what happened.
        orderBy: [{ exerciseId: 'asc' }, { setNumber: 'asc' }],
        include: { exercise: { select: { name: true } } },
      },
    },
  });

  return { csv: buildWorkoutCsv(workouts as any, units), count: workouts.length, units };
}
