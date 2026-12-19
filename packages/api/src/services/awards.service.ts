import type { FastifyInstance } from 'fastify';
import {
  classifyLift, evaluateAwards, streakHistory,
  type LiftKey, type AwardResult, type StreakHistory,
} from './awards-rules.js';
import { dedupeImported, trainingDates, cardioCountsFor } from './session-kind.js';

export interface AwardsResponse {
  awards: AwardResult[];
  streaks: StreakHistory;
  bodyweightKg: number | null;
  /** Which logged exercise supplied each lift's best, for transparency. */
  liftSources: Partial<Record<LiftKey, { name: string; bestKg: number }>>;
}

export async function getAwards(
  fastify: FastifyInstance,
  userId: string,
  today: string,
): Promise<AwardsResponse> {
  // Best weight per exercise comes from the PR table, which is already
  // maintained (and recomputable) rather than re-scanning every set.
  const prs = await fastify.prisma.personalRecord.findMany({
    where: { userId, recordType: 'MAX_WEIGHT' },
    include: { exercise: { select: { name: true } } },
  });

  const bestByLift: Partial<Record<LiftKey, number>> = {};
  const liftSources: AwardsResponse['liftSources'] = {};
  for (const pr of prs) {
    const lift = classifyLift(pr.exercise?.name ?? '');
    if (!lift) continue;
    if (bestByLift[lift] == null || pr.value > bestByLift[lift]!) {
      bestByLift[lift] = pr.value;
      liftSources[lift] = { name: pr.exercise?.name ?? 'Exercise', bestKg: pr.value };
    }
  }

  // Bodyweight: latest measurement, falling back to the profile.
  const measurement = await fastify.prisma.bodyMeasurement.findFirst({
    where: { userId, weightKg: { not: null } },
    orderBy: { measuredAt: 'desc' },
    select: { weightKg: true },
  });
  const profile = await fastify.prisma.userProfile.findUnique({
    where: { userId },
    select: { weightKg: true, weeklyFrequency: true },
  });
  const bodyweightKg = measurement?.weightKg ?? profile?.weightKg ?? null;

  const goal = profile?.weeklyFrequency
    ?? (await fastify.prisma.trainingGoal.findFirst({
      where: { userId, isActive: true },
      orderBy: { createdAt: 'desc' },
      select: { weeklyFrequency: true },
    }))?.weeklyFrequency
    ?? 3;

  // Training days, counted the same way as Today's week strip and the recap:
  // strength sessions, plus cardio only when the athlete opts in (D.2). Every
  // row used to count — planned sessions and imported walks included.
  const [workouts, cardioCounts] = await Promise.all([
    fastify.prisma.workout.findMany({
      where: { userId },
      select: {
        workoutType: true, source: true, name: true, logDate: true, durationMin: true, completedAt: true,
        sets: { where: { isWarmup: false }, select: { isCompleted: true, reps: true, weightKg: true } },
      },
      orderBy: { logDate: 'asc' },
    }),
    cardioCountsFor(fastify, userId),
  ]);
  const dates = [...trainingDates(dedupeImported(workouts), cardioCounts)];

  return {
    awards: evaluateAwards(bestByLift, bodyweightKg),
    streaks: streakHistory(dates, today, goal),
    bodyweightKg,
    liftSources,
  };
}
