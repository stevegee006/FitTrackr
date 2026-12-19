'use client';

import { Suspense, useMemo } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { PageHeader } from '@/components/layout/PageHeader';
import { Skeleton } from '@/components/ui/Spinner';
import { WorkoutPreview } from '@/components/start/WorkoutPreview';
import { useStartOptions } from '@/components/start/StartSheet';
import { apiFetch } from '@/lib/api-client';
import { parseDateLocal, todayString } from '@/lib/utils';
import { draftEmpty, draftFromWorkout } from '@/lib/workout-draft';
import type { Workout, WorkoutType } from '@fittrackr/shared';

/**
 * A workout that does not exist yet, as a page — the deep-link form of the
 * Start sheet's preview (Round 2, F.1). Same component; nothing is written
 * until Start (or "Add to <day>").
 *
 * - `?from=<id>`  repeat that workout (every set unticked);
 * - `?type=PUSH`  the latest real Push (3+ exercises), else an empty Push;
 * - `&date=YYYY-MM-DD` put it on another day (no clock is started).
 */
function DraftWorkout() {
  const params = useSearchParams();
  const router = useRouter();
  const today = todayString();
  const date = params.get('date') ?? today;
  const fromParam = params.get('from');
  const typeParam = (params.get('type') as WorkoutType | null) ?? 'CUSTOM';
  const opts = useStartOptions();
  const sourceId = fromParam ?? (typeParam !== 'CUSTOM' ? opts.lastByType.get(typeParam)?.id : undefined);

  const { data: source, isLoading } = useQuery({
    queryKey: ['workout', sourceId],
    queryFn: () => apiFetch<{ data: Workout }>(`/workouts/${sourceId}`),
    enabled: !!sourceId,
  });

  const loading = (!fromParam && opts.isLoading) || (!!sourceId && isLoading);
  const draft = useMemo(
    () => (loading ? null : source?.data ? draftFromWorkout(source.data, date) : draftEmpty(typeParam, date)),
    [loading, source, date, typeParam],
  );

  const when =
    date === today ? 'Today' : parseDateLocal(date).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });

  return (
    <div className="space-y-4">
      <PageHeader back eyebrow={when} title={draft?.title ?? 'New workout'} />
      {draft ? (
        <WorkoutPreview initial={draft} onDone={() => router.back()} />
      ) : (
        <div className="space-y-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-14" />
          ))}
        </div>
      )}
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
