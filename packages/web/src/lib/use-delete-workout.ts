'use client';

import { useCallback } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';
import { useFeedback } from '@/providers/FeedbackProvider';
import { WORKOUT_TYPE_LABELS } from '@fittrackr/shared';
import type { WorkoutType } from '@fittrackr/shared';

/**
 * Deleting a workout, the one way (Round 2, B.3 and E):
 *
 * - no confirm — it disappears at once and an Undo toast holds the real
 *   DELETE for 6 s;
 * - it disappears EVERYWHERE at once. Hiding it in the current list was not
 *   enough: Today refetched on mount, the server still had the workout, and
 *   it came back as "Done today" during the Undo window. So pending deletes
 *   live in a module-level set, and a query-cache subscription strips them
 *   from every workout list that loads while they are pending.
 */

const LIST_KEYS = new Set(['workouts', 'workouts-range']);
const pending = new Set<string>();
const subscribed = new WeakSet<QueryClient>();

function strip(old: unknown): unknown {
  if (!old || typeof old !== 'object') return old;
  const o = old as { data?: unknown };
  if (!Array.isArray(o.data)) return old;
  const list = o.data as Array<{ id?: string }>;
  if (!list.some((w) => w?.id && pending.has(w.id))) return old;
  return { ...o, data: list.filter((w) => !(w?.id && pending.has(w.id))) };
}

function ensureSubscribed(qc: QueryClient) {
  if (subscribed.has(qc)) return;
  subscribed.add(qc);
  qc.getQueryCache().subscribe((event) => {
    if (pending.size === 0 || event.type !== 'updated') return;
    const key = event.query.queryKey;
    if (!LIST_KEYS.has(String(key[0]))) return;
    const data = event.query.state.data;
    const next = strip(data);
    // Only write when something was actually stripped, so this cannot loop.
    if (next !== data) qc.setQueryData(key, next);
  });
}

/**
 * Append the pending deletes to a volume URL, so a workout inside its Undo
 * window stops counting toward the muscle bars at once (Round 3, I).
 */
export function excludePending(url: string): string {
  if (pending.size === 0) return url;
  return `${url}${url.includes('?') ? '&' : '?'}exclude=${[...pending].join(',')}`;
}

export interface DeletableWorkout {
  id: string;
  name?: string | null;
  workoutType: WorkoutType;
}

export function useDeleteWorkout() {
  const qc = useQueryClient();
  const { undoable, toast } = useFeedback();

  return useCallback(
    (w: DeletableWorkout, opts?: { onCommitted?: () => void }) => {
      ensureSubscribed(qc);
      pending.add(w.id);
      for (const k of LIST_KEYS) qc.setQueriesData({ queryKey: [k] }, strip);
      qc.removeQueries({ queryKey: ['workout', w.id], exact: true });
      void qc.invalidateQueries({ queryKey: ['workout-volume'] });

      undoable({
        message: `${w.name ?? WORKOUT_TYPE_LABELS[w.workoutType]} deleted`,
        onCommit: async () => {
          try {
            await apiFetch(`/workouts/${w.id}`, { method: 'DELETE' });
            opts?.onCommitted?.();
          } catch {
            toast({ message: 'Could not delete the workout.', tone: 'error' });
          } finally {
            pending.delete(w.id);
            for (const k of [...LIST_KEYS, 'workout-volume', 'personal-records', 'weekly-recap', 'awards']) {
              void qc.invalidateQueries({ queryKey: [k] });
            }
          }
        },
        onUndo: () => {
          pending.delete(w.id);
          for (const k of [...LIST_KEYS, 'workout-volume']) void qc.invalidateQueries({ queryKey: [k] });
        },
      });
    },
    [qc, undoable, toast],
  );
}
