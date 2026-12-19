/**
 * Strength vs cardio (Round 2, D.2).
 *
 * Every imported HealthKit workout arrives as a CARDIO row with no sets — the
 * walks, and also any "Strength Training" another app recorded. Counting all
 * of them as workouts made a week with two logged sets read "12 workouts" and
 * "5 of 5 days". So each session is classified once, here, and every place
 * that sums workouts splits by kind instead of counting rows.
 *
 * Pure (no database) so the rule is unit-testable — see
 * test/session-kind.test.mjs.
 */
import type { FastifyInstance } from 'fastify';
import { performedSets, type SetLike } from './workout-summary.js';

export type SessionKind = 'strength' | 'cardio' | 'none';

/** What an imported workout is called when it was really a lifting session. */
const IMPORTED_STRENGTH = /strength|core training/i;

export interface SessionLike {
  workoutType: string;
  source?: string | null;
  name?: string | null;
  completedAt?: Date | string | null;
  /** The workout's NON-WARMUP sets. */
  sets?: SetLike[];
}

/**
 * - `strength`: a finished, non-cardio session with at least one performed
 *   working set (the same performed rule as the recap — see performedSets).
 * - `cardio`: a finished CARDIO session, or an imported cardio workout.
 * - `none`: everything else — an unfinished or planned session, an empty one,
 *   and an imported 0-set "Strength Training", which would otherwise count a
 *   lifting session twice (once as logged, once as imported) or count one
 *   nobody logged a set for.
 */
export function sessionKind(w: SessionLike): SessionKind {
  if (w.source === 'HEALTHKIT') {
    return IMPORTED_STRENGTH.test(w.name ?? '') ? 'none' : 'cardio';
  }
  if (w.completedAt == null) return 'none';
  if (w.workoutType === 'CARDIO') return 'cardio';
  return performedSets(w.sets ?? [], { isFinished: true }).length > 0 ? 'strength' : 'none';
}

export interface DedupeLike {
  source?: string | null;
  workoutType: string;
  name?: string | null;
  logDate: Date | string;
  durationMin?: number | null;
  completedAt?: Date | string | null;
}

const ymd = (d: Date | string) => (typeof d === 'string' ? d.slice(0, 10) : d.toISOString().slice(0, 10));
const ms = (d: Date | string) => (typeof d === 'string' ? Date.parse(d) : d.getTime());

/** Two minutes either side, as the spec asks. */
const SAME_TIME_MS = 2 * 60 * 1000;

/**
 * Whether two imported workouts are the same session recorded twice — the
 * watch and the phone both saving one walk, or a second app re-exporting it.
 * Different HealthKit UUIDs, so the per-UUID upsert cannot catch it.
 *
 * Same day, type and name; durations within a minute; end times within two
 * minutes (equivalently, start times, since the durations match).
 */
export function isSameImportedSession(a: DedupeLike, b: DedupeLike): boolean {
  if (a.workoutType !== b.workoutType) return false;
  if ((a.name ?? '') !== (b.name ?? '')) return false;
  if (ymd(a.logDate) !== ymd(b.logDate)) return false;
  if (Math.abs((a.durationMin ?? 0) - (b.durationMin ?? 0)) > 1) return false;
  if (a.completedAt == null || b.completedAt == null) return a.completedAt == null && b.completedAt == null;
  return Math.abs(ms(a.completedAt) - ms(b.completedAt)) <= SAME_TIME_MS;
}

/**
 * Drop imported duplicates already in the database, keeping the first of each
 * group in the order given. Manually logged sessions are never touched.
 */
export function dedupeImported<T extends DedupeLike>(workouts: T[]): T[] {
  const kept: T[] = [];
  for (const w of workouts) {
    if (w.source === 'HEALTHKIT' && kept.some((k) => k.source === 'HEALTHKIT' && isSameImportedSession(k, w))) {
      continue;
    }
    kept.push(w);
  }
  return kept;
}

/** Whether a session of this kind counts toward the weekly training-day goal. */
export function countsAsTrainingDay(kind: SessionKind, cardioCountsAsTraining: boolean): boolean {
  return kind === 'strength' || (cardioCountsAsTraining && kind === 'cardio');
}

/** Distinct YYYY-MM-DD dates that count as training days. */
export function trainingDates(
  workouts: Array<SessionLike & { logDate: Date | string }>,
  cardioCountsAsTraining: boolean,
): Set<string> {
  const days = new Set<string>();
  for (const w of workouts) {
    if (countsAsTrainingDay(sessionKind(w), cardioCountsAsTraining)) days.add(ymd(w.logDate));
  }
  return days;
}

/** The athlete's "Cardio counts toward training days" setting (Me > Training). */
export async function cardioCountsFor(fastify: FastifyInstance, userId: string): Promise<boolean> {
  const s = await fastify.prisma.userSettings.findUnique({
    where: { userId },
    select: { cardioCountsAsTraining: true },
  });
  return s?.cardioCountsAsTraining ?? false;
}
