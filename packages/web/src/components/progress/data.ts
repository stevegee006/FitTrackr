'use client';

import { useQuery, type QueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';
import { todayString } from '@/lib/utils';
import type { BodyMeasurement, SessionKind, UserSettings } from '@fittrackr/shared';

/**
 * Shared queries for Progress. One key per thing, so a write in one sheet
 * (log a weight, delete an entry) refreshes every place that shows it — the
 * "Weight logged but the chart didn't move" bug was a write invalidating
 * `['measurements']` while the chart read `['measurements-range', …]`.
 */

// ─── Body ────────────────────────────────────────────────────────────────────

/** Every measurement, oldest first. A few a week at most, so one request. */
export function useAllMeasurements() {
  return useQuery({
    queryKey: ['measurements', 'all'],
    queryFn: () =>
      apiFetch<{ data: BodyMeasurement[] }>(`/measurements/range?from=1900-01-01&to=${todayString()}`),
  });
}

/** After any measurement write: lists, charts, Me's weight, awards' bodyweight. */
export function invalidateBody(qc: QueryClient) {
  qc.invalidateQueries({ queryKey: ['measurements'] });
  qc.invalidateQueries({ queryKey: ['measurements-range'] });
  qc.invalidateQueries({ queryKey: ['profile'] });
  qc.invalidateQueries({ queryKey: ['awards'] });
}

/**
 * A measurement's date as stored: a calendar date, YYYY-MM-DD. The API sends
 * it as midnight UTC, so `new Date(m.measuredAt)` showed Dec 19 as 12/18 west
 * of UTC. Always slice, never parse the timestamp.
 */
export const measuredDay = (m: Pick<BodyMeasurement, 'measuredAt'>) => String(m.measuredAt).slice(0, 10);

// ─── Week ────────────────────────────────────────────────────────────────────

export interface RecapSession {
  id: string;
  name: string | null;
  workoutType: string;
  logDate: string;
  durationMin: number | null;
  isFinished: boolean;
  sets: number;
  kind: SessionKind;
  source: 'MANUAL' | 'HEALTHKIT';
  distanceM: number | null;
}

export interface WeeklyRecap {
  weekStart: string;
  weekEnd: string;
  sessions: RecapSession[];
  totals: {
    sessions: number; sets: number; totalReps: number; volumeKg: number;
    durationSec: number; distanceM: number; trainingMin: number; skippedSets: number;
    strengthSessions: number; cardioSessions: number;
  };
  previous: {
    sessions: number; sets: number; volumeKg: number; trainingMin: number;
    strengthSessions: number; cardioSessions: number;
  };
  setsByMuscle: Record<string, number>;
  weeklyTargets: Record<string, number> | null;
  exercises: Array<{
    exerciseId: string; name: string; sessions: number; sets: number;
    firstTopKg: number | null; lastTopKg: number | null;
    durationSec: number; distanceM: number;
  }>;
  personalRecords: Array<{
    exerciseId: string; exerciseName: string; recordType: string; value: number;
  }>;
  goal: { weeklyFrequency: number | null; trainingDays: number; met: boolean | null; cardioCountsAsTraining: boolean };
}

export function useWeeklyRecap(week: string) {
  return useQuery({
    queryKey: ['weekly-recap', week],
    queryFn: () => apiFetch<{ data: WeeklyRecap }>(`/workouts/weekly-recap?weekStart=${week}`),
    placeholderData: (prev) => prev,
  });
}

// ─── Settings ────────────────────────────────────────────────────────────────

/** Me > Training: "Cardio counts toward training days". Off by default. */
export function useCardioCounts(): boolean {
  const { data } = useQuery({
    queryKey: ['settings'],
    queryFn: () => apiFetch<{ data: UserSettings }>('/users/me/settings'),
  });
  return data?.data?.cardioCountsAsTraining ?? false;
}

// ─── Copy ────────────────────────────────────────────────────────────────────

/** "1 set", "3 sets" — never "1 sets". */
export function plural(n: number, one: string, many = `${one}s`) {
  return `${n.toLocaleString()} ${n === 1 ? one : many}`;
}

/** "5 of 5 · +1" rather than "6 of 5". */
export function daysOfGoal(done: number, goal: number) {
  return done > goal ? `${goal} of ${goal} · +${done - goal}` : `${done} of ${goal}`;
}

/** "Strength 1 · Cardio 11". */
export function kindSplit(strength: number, cardio: number) {
  return `Strength ${strength} · Cardio ${cardio}`;
}
