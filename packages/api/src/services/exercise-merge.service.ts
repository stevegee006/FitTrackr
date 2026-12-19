import type { FastifyInstance } from 'fastify';
import { AppError, ForbiddenError, NotFoundError } from '../utils/errors.js';
import { recomputePersonalRecords } from './personal-record.service.js';

/**
 * Merge one exercise into another, for THIS user (Round 2, E: library
 * duplicates). Moves the user's logged sets, then fixes everything keyed by
 * exercise id on their workouts (order, per-session notes, accepted
 * suggestions), carries their preference across if the target has none, and
 * rebuilds personal records for the target. If the source is the user's own
 * custom exercise and nothing references it any more, it is deleted.
 *
 * Other users' sets are never touched: a global exercise can be merged away
 * from your history, but it stays in the library for everyone else.
 */
export async function mergeExercise(
  fastify: FastifyInstance,
  userId: string,
  sourceId: string,
  targetId: string,
) {
  if (sourceId === targetId) throw new AppError(422, 'SAME_EXERCISE', 'Pick a different exercise to merge into.');
  const [source, target] = await Promise.all([
    fastify.prisma.exercise.findUnique({ where: { id: sourceId } }),
    fastify.prisma.exercise.findUnique({ where: { id: targetId } }),
  ]);
  if (!source) throw new NotFoundError('Exercise');
  if (!target) throw new NotFoundError('Target exercise');
  // The target must be one the user can see: global, or their own.
  if (target.isCustom && target.createdByUserId && target.createdByUserId !== userId) {
    throw new ForbiddenError('Not your exercise');
  }

  const workouts = await fastify.prisma.workout.findMany({
    where: { userId, sets: { some: { exerciseId: sourceId } } },
    select: { id: true, exerciseOrder: true, exerciseNotes: true, exercisePlan: true, acceptedSuggestions: true },
  });

  const rekey = (json: unknown) => {
    if (!json || typeof json !== 'object' || Array.isArray(json)) return json;
    const o = { ...(json as Record<string, unknown>) };
    if (sourceId in o) {
      if (!(targetId in o)) o[targetId] = o[sourceId];
      delete o[sourceId];
    }
    return o;
  };

  const moved = await fastify.prisma.$transaction(async (tx) => {
    const res = await tx.workoutSet.updateMany({
      where: { exerciseId: sourceId, workout: { userId } },
      data: { exerciseId: targetId },
    });
    for (const w of workouts) {
      const order = w.exerciseOrder.includes(targetId)
        ? w.exerciseOrder.filter((id) => id !== sourceId)
        : w.exerciseOrder.map((id) => (id === sourceId ? targetId : id));
      await tx.workout.update({
        where: { id: w.id },
        data: {
          exerciseOrder: order,
          exerciseNotes: (rekey(w.exerciseNotes) ?? undefined) as any,
          exercisePlan: (rekey(w.exercisePlan) ?? undefined) as any,
          acceptedSuggestions: (rekey(w.acceptedSuggestions) ?? undefined) as any,
        },
      });
    }
    const [srcPref, tgtPref] = await Promise.all([
      tx.exercisePreference.findUnique({ where: { userId_exerciseId: { userId, exerciseId: sourceId } } }),
      tx.exercisePreference.findUnique({ where: { userId_exerciseId: { userId, exerciseId: targetId } } }),
    ]);
    if (srcPref && !tgtPref) {
      await tx.exercisePreference.update({ where: { id: srcPref.id }, data: { exerciseId: targetId } });
    } else if (srcPref) {
      await tx.exercisePreference.delete({ where: { id: srcPref.id } });
    }
    await tx.personalRecord.deleteMany({ where: { userId, exerciseId: sourceId } });
    return res.count;
  });

  await recomputePersonalRecords(fastify, userId, targetId);

  let deleted = false;
  if (source.isCustom && source.createdByUserId === userId) {
    const still = await fastify.prisma.workoutSet.count({ where: { exerciseId: sourceId } });
    if (still === 0) {
      await fastify.prisma.$transaction([
        fastify.prisma.personalRecord.deleteMany({ where: { exerciseId: sourceId } }),
        fastify.prisma.exercise.delete({ where: { id: sourceId } }),
      ]);
      deleted = true;
    }
  }

  return { movedSets: moved, sourceDeleted: deleted, target: { id: target.id, name: target.name } };
}
