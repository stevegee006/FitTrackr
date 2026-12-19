import type { FastifyInstance } from 'fastify';
import { performedSets } from './workout-summary.js';
import { epley1RM, MAX_1RM_REPS } from './personal-record.service.js';

/** Sessions per sparkline on Progress > Lifts. */
const SPARK_SESSIONS = 8;

export interface LiftTrend {
  exerciseId: string;
  name: string;
  primaryMuscle: string | null;
  /** Best estimated 1RM on record (the PR table), in kg. */
  e1rmKg: number | null;
  /** Heaviest working set on record, in kg. */
  topKg: number | null;
  /** Most reps in a set, for bodyweight movements with no load. */
  maxReps: number | null;
  /** YYYY-MM-DD of the latest session with this exercise. */
  lastDate: string | null;
  /**
   * One value per session, oldest → newest, at most eight: that session's
   * best estimated 1RM, or its top weight when no set was 12 reps or fewer.
   * Missing for exercises with no load.
   */
  spark: number[];
}

/**
 * Everything the compact Lifts list needs in ONE request (Round 2, D.1): a
 * sparkline per exercise would otherwise be a history call per row — 49 of
 * them for the list that prompted this.
 *
 * Sessions use the recap's performed-set rule per workout (see
 * performedSets). Future-dated workouts are skipped: a planned session is not
 * a data point on a trend.
 */
export async function getLiftTrends(fastify: FastifyInstance, userId: string): Promise<LiftTrend[]> {
  const [prs, sets] = await Promise.all([
    fastify.prisma.personalRecord.findMany({
      where: { userId },
      select: {
        exerciseId: true, recordType: true, value: true,
        exercise: { select: { name: true, primaryMuscle: true } },
      },
    }),
    fastify.prisma.workoutSet.findMany({
      where: {
        isWarmup: false,
        workout: { userId, logDate: { lte: new Date() } },
      },
      select: {
        workoutId: true, exerciseId: true, reps: true, weightKg: true, isCompleted: true,
        workout: { select: { logDate: true } },
        exercise: { select: { name: true, primaryMuscle: true } },
      },
      orderBy: [{ workout: { logDate: 'desc' } }],
      take: 30000,
    }),
  ]);

  const byWorkout = new Map<string, typeof sets>();
  for (const s of sets) {
    const bucket = byWorkout.get(s.workoutId);
    if (bucket) bucket.push(s);
    else byWorkout.set(s.workoutId, [s]);
  }

  interface Acc {
    name: string;
    primaryMuscle: string | null;
    /** Newest first, as the sets arrive. */
    sessions: Array<{ date: string; value: number | null }>;
  }
  const acc = new Map<string, Acc>();
  const entry = (id: string, name: string, muscle: string | null) => {
    let a = acc.get(id);
    if (!a) {
      a = { name, primaryMuscle: muscle, sessions: [] };
      acc.set(id, a);
    }
    return a;
  };

  // Map iteration follows insertion order, which is newest workout first.
  for (const ws of byWorkout.values()) {
    const date = ws[0].workout.logDate.toISOString().slice(0, 10);
    const perExercise = new Map<string, { e1: number; top: number; name: string; muscle: string | null }>();
    for (const s of performedSets(ws)) {
      const cur = perExercise.get(s.exerciseId) ?? { e1: 0, top: 0, name: s.exercise.name, muscle: s.exercise.primaryMuscle };
      const w = s.weightKg ?? 0;
      const r = s.reps ?? 0;
      if (w > 0) cur.top = Math.max(cur.top, w);
      if (w > 0 && r > 0 && r <= MAX_1RM_REPS) cur.e1 = Math.max(cur.e1, epley1RM(w, r));
      perExercise.set(s.exerciseId, cur);
    }
    for (const [exId, v] of perExercise) {
      entry(exId, v.name, v.muscle).sessions.push({ date, value: v.e1 || v.top || null });
    }
  }

  const best = new Map<string, Partial<Record<string, number>>>();
  for (const pr of prs) {
    const b = best.get(pr.exerciseId) ?? {};
    b[pr.recordType] = Math.max(b[pr.recordType] ?? 0, pr.value);
    best.set(pr.exerciseId, b);
    // An exercise with a record but nothing in the window still gets a row.
    entry(pr.exerciseId, pr.exercise?.name ?? 'Exercise', pr.exercise?.primaryMuscle ?? null);
  }

  return [...acc.entries()]
    .map(([exerciseId, a]) => {
      const b = best.get(exerciseId) ?? {};
      const spark = a.sessions
        .filter((s) => s.value != null)
        .slice(0, SPARK_SESSIONS)
        .map((s) => Math.round(s.value! * 10) / 10)
        .reverse();
      return {
        exerciseId,
        name: a.name,
        primaryMuscle: a.primaryMuscle,
        e1rmKg: b.MAX_1RM ?? null,
        topKg: b.MAX_WEIGHT ?? null,
        maxReps: b.MAX_REPS ?? null,
        lastDate: a.sessions[0]?.date ?? null,
        spark,
      };
    })
    // Timed and distance work (a treadmill, a plank) has no number to trend.
    .filter((t) => t.e1rmKg != null || t.topKg != null || t.maxReps != null || t.spark.length > 0)
    .sort((x, y) => (y.lastDate ?? '').localeCompare(x.lastDate ?? ''));
}
