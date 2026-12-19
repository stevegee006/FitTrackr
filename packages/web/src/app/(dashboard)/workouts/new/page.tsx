'use client';

import { Suspense, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Play, Plus } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Spinner';
import { WorkoutTypeIcon } from '@/components/workout/WorkoutTypeIcon';
import { apiFetch } from '@/lib/api-client';
import { todayString, parseDateLocal } from '@/lib/utils';
import { displayWeight, weightUnit, type Units } from '@/lib/units';
import { copyWorkout, createEmpty, startedWorkoutUrl } from '@/lib/start-workout';
import { useStartOptions } from '@/components/start/StartSheet';
import { useFeedback } from '@/providers/FeedbackProvider';
import { WORKOUT_TYPE_LABELS, WORKOUT_TYPE_COLORS } from '@fittrackr/shared';
import type { Workout, WorkoutType } from '@fittrackr/shared';

/**
 * A workout that does not exist yet.
 *
 * Every Quick Start tap used to POST a workout immediately, so opening a
 * template and backing out left an empty session on the calendar (the audit
 * found two). This page is the preview instead: the exercises it would start
 * with, and one Start button. Nothing is written until that is pressed, and
 * leaving discards nothing because there is nothing to discard.
 *
 * - `?from=<id>`  repeat that workout (every set unticked);
 * - `?type=PUSH`  the most recent Push, if there is one — templates prefill
 *                 from what you actually did rather than starting empty;
 * - `&date=YYYY-MM-DD` log onto another day (no clock is started).
 */
function DraftWorkout() {
  const params = useSearchParams();
  const { toast } = useFeedback();
  const today = todayString();
  const date = params.get('date') ?? today;
  const isToday = date === today;
  const fromParam = params.get('from');
  const typeParam = params.get('type') as WorkoutType | null;
  const opts = useStartOptions();
  const [busy, setBusy] = useState(false);

  // A template of a type you have done before is a repeat of the last one.
  const sourceId = fromParam ?? (typeParam && typeParam !== 'CUSTOM' ? opts.lastByType.get(typeParam)?.id : undefined);

  const { data: source, isLoading } = useQuery({
    queryKey: ['workout', sourceId],
    queryFn: () => apiFetch<{ data: Workout }>(`/workouts/${sourceId}`),
    enabled: !!sourceId,
  });
  const { data: settings } = useQuery({
    queryKey: ['settings'],
    queryFn: () => apiFetch<{ data: { preferredUnits: Units } }>('/users/me/settings'),
  });
  const units: Units = settings?.data?.preferredUnits ?? 'METRIC';

  const src = source?.data;
  const type: WorkoutType = src?.workoutType ?? typeParam ?? 'CUSTOM';

  const exercises = useMemo(() => {
    if (!src) return [];
    const by = new Map<string, { name: string; sets: number; topKg: number | null; reps: number | null }>();
    for (const s of src.sets ?? []) {
      if (s.isWarmup) continue;
      const e = by.get(s.exerciseId) ?? { name: s.exercise?.name ?? 'Exercise', sets: 0, topKg: null, reps: null };
      e.sets += 1;
      if (s.weightKg != null && (e.topKg == null || s.weightKg > e.topKg)) {
        e.topKg = s.weightKg;
        e.reps = s.reps;
      } else if (e.reps == null) e.reps = s.reps;
      by.set(s.exerciseId, e);
    }
    const order = src.exerciseOrder?.length ? src.exerciseOrder : [...by.keys()];
    return order.filter((id) => by.has(id)).map((id) => by.get(id)!);
  }, [src]);

  const loading = (!fromParam && opts.isLoading) || (!!sourceId && isLoading);

  async function start() {
    setBusy(true);
    try {
      const id = sourceId ? await copyWorkout(sourceId, date) : await createEmpty(type, date);
      // Today: straight into a running logger. Another day: just open it.
      window.location.href = isToday ? startedWorkoutUrl(id) : `/workouts/${id}`;
    } catch {
      setBusy(false);
      toast({ message: 'Could not create the workout. Try again.', tone: 'error' });
    }
  }

  const title = src?.name ?? WORKOUT_TYPE_LABELS[type];
  const when = isToday
    ? 'Today'
    : parseDateLocal(date).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });

  return (
    <div className="space-y-4">
      <PageHeader
        back
        eyebrow={when}
        title={title}
        subtitle={
          src
            ? `From your last ${WORKOUT_TYPE_LABELS[src.workoutType]} · ${parseDateLocal(String(src.logDate).slice(0, 10)).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`
            : 'Empty workout'
        }
      />

      {loading ? (
        <div className="space-y-2">
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-14" />)}
        </div>
      ) : exercises.length > 0 ? (
        <Card className="divide-y divide-gray-200/70 p-0 dark:divide-white/[0.06]">
          {exercises.map((e, i) => (
            <div key={i} className="flex items-center gap-3 px-4 py-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-500/15 text-[11px] font-bold text-indigo-600 dark:text-indigo-300">
                {i + 1}
              </span>
              <span className="min-w-0 flex-1 truncate font-medium">{e.name}</span>
              <span className="shrink-0 text-sm tabular-nums text-gray-500 dark:text-gray-400">
                {e.sets} × {e.reps ?? '—'}
                {e.topKg != null && ` · ${displayWeight(e.topKg, units)} ${weightUnit(units)}`}
              </span>
            </div>
          ))}
        </Card>
      ) : (
        <Card className="flex flex-col items-center gap-3 py-10 text-center">
          <span
            className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/5"
            style={{ color: WORKOUT_TYPE_COLORS[type] }}
          >
            <WorkoutTypeIcon type={type} className="h-6 w-6" />
          </span>
          <p className="font-semibold">Add your first exercise</p>
          <p className="max-w-xs text-sm text-gray-500 dark:text-gray-400">
            Start the workout, then add exercises as you go.
          </p>
        </Card>
      )}

      <Button size="lg" className="w-full" onClick={start} isLoading={busy} disabled={loading}>
        {!busy && (isToday ? <Play className="h-4 w-4 fill-current" /> : <Plus className="h-4 w-4" />)}
        {isToday ? 'Start' : 'Add to ' + when}
      </Button>
    </div>
  );
}

export default function NewWorkoutPage() {
  return (
    <Suspense>
      <DraftWorkout />
    </Suspense>
  );
}
