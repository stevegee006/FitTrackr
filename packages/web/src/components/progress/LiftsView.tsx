'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Search, Trophy, X } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { parseDateLocal, todayString } from '@/lib/utils';
import { useUnits } from '@/lib/use-units';
import { displayWeight, weightUnit } from '@/lib/units';
import { SkeletonList } from '@/components/ui/Spinner';
import { MUSCLE_GROUP_COLORS } from '@fittrackr/shared';
import type { MuscleGroup } from '@fittrackr/shared';
import { Sparkline } from './charts';
import { ExerciseSheet } from './ExerciseSheet';

export interface LiftTrend {
  exerciseId: string;
  name: string;
  primaryMuscle: string | null;
  e1rmKg: number | null;
  topKg: number | null;
  maxReps: number | null;
  lastDate: string | null;
  spark: number[];
}

/**
 * The main lifts, matched by name. Same idea as the awards' classifyLift, but
 * pinning wants the athlete's most-used variant of each, so every match is
 * kept and the list below just leaves them out.
 */
const MAIN_LIFTS: Array<{ key: string; test: (n: string) => boolean }> = [
  { key: 'bench', test: (n) => /bench/.test(n) && !/(incline|decline|dumbbell|db\b|close|machine)/.test(n) },
  { key: 'squat', test: (n) => /squat/.test(n) && !/(split|goblet|hack|front|bulgarian|smith|pistol|jump|sissy)/.test(n) },
  { key: 'deadlift', test: (n) => /deadlift/.test(n) && !/(romanian|rdl|stiff|single|sumo|trap|hex|dumbbell)/.test(n) },
  { key: 'ohp', test: (n) => /(overhead press|military press|\bohp\b|shoulder press)/.test(n) && !/(dumbbell|machine|seated|arnold)/.test(n) },
];

const fmtDate = (d: string) => {
  const sameYear = d.slice(0, 4) === todayString().slice(0, 4);
  return parseDateLocal(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(sameYear ? {} : { year: '2-digit' }) });
};

/**
 * Lifts (D.1): one compact line per exercise — name, best e1RM, a sparkline
 * of the last eight sessions, last date. It was 49 cards of three rows each.
 * Tap opens the exercise as a sheet over the list, so the scroll position
 * survives.
 */
export function LiftsView() {
  const { units } = useUnits();
  const u = weightUnit(units);
  const qc = useQueryClient();
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['lift-trends'],
    queryFn: () => apiFetch<{ data: LiftTrend[] }>('/personal-records/lifts'),
  });

  // Records only ever rose, so one mistyped number could strand a bogus best
  // permanently. This rebuilds them from the sets actually logged.
  const recompute = useMutation({
    mutationFn: () =>
      apiFetch<{ data: { written: number; removed: number } }>('/personal-records/recompute', { method: 'POST', body: JSON.stringify({}) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['personal-records'] });
      qc.invalidateQueries({ queryKey: ['lift-trends'] });
    },
  });

  if (isLoading) return <SkeletonList count={8} height={56} />;

  const all = data?.data ?? [];
  if (all.length === 0) {
    return (
      <div className="surface space-y-2 rounded-[20px] py-10 text-center">
        <Trophy className="mx-auto h-8 w-8 text-gray-300 dark:text-gray-600" aria-hidden />
        <p className="font-semibold">No lifts yet</p>
        <p className="text-sm text-gray-500 dark:text-gray-400">Log a few working sets and your lifts show up here.</p>
      </div>
    );
  }

  const q = query.trim().toLowerCase();
  const matches = q ? all.filter((l) => l.name.toLowerCase().includes(q)) : all;
  // Pinned only when not searching: a search is a filter, not a browse.
  const pinned = q
    ? []
    : MAIN_LIFTS.flatMap((m) => all.filter((l) => m.test(l.name.toLowerCase())).slice(0, 1));
  const pinnedIds = new Set(pinned.map((l) => l.exerciseId));
  const rest = matches.filter((l) => !pinnedIds.has(l.exerciseId));

  const row = (l: LiftTrend) => {
    const color = l.primaryMuscle ? MUSCLE_GROUP_COLORS[l.primaryMuscle as MuscleGroup] ?? '#6e73f5' : '#6e73f5';
    const headline =
      l.e1rmKg != null ? `${displayWeight(l.e1rmKg, units)}`
        : l.topKg != null ? `${displayWeight(l.topKg, units)}`
          : l.maxReps != null ? `${Math.round(l.maxReps)}`
            : '—';
    const suffix = l.e1rmKg != null || l.topKg != null ? u : l.maxReps != null ? 'reps' : '';
    return (
      <button
        key={l.exerciseId}
        type="button"
        onClick={() => setOpenId(l.exerciseId)}
        className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.04]"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-medium">{l.name}</span>
          <span className="block text-xs text-gray-500 dark:text-gray-400">
            {l.lastDate ? fmtDate(l.lastDate) : 'No recent sessions'}
          </span>
        </span>
        <span style={{ color }}>
          <Sparkline values={l.spark} color="currentColor" />
        </span>
        <span className="w-20 shrink-0 text-right">
          <span className="block text-[15px] font-bold tabular-nums">
            {headline}
            {suffix && <span className="ml-0.5 text-xs font-semibold text-gray-500">{suffix}</span>}
          </span>
          <span className="block text-xs text-gray-500 dark:text-gray-400">
            {l.e1rmKg != null ? 'e1RM' : l.topKg != null ? 'best' : l.maxReps != null ? 'best' : ''}
          </span>
        </span>
      </button>
    );
  };

  const group = (title: string, items: LiftTrend[]) =>
    items.length > 0 && (
      <section className="space-y-1.5">
        <h2 className="px-1 text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">{title}</h2>
        <div className="surface divide-y divide-black/5 overflow-hidden rounded-[20px] dark:divide-white/[0.06]">{items.map(row)}</div>
      </section>
    );

  return (
    <div className="space-y-4">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Escape') setQuery(''); }}
          placeholder={`Search ${all.length} ${all.length === 1 ? 'exercise' : 'exercises'}…`}
          aria-label="Search lifts"
          className="w-full rounded-xl border border-gray-300 bg-white py-2.5 pl-9 pr-9 text-[15px] focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 dark:border-white/10 dark:bg-white/[0.06]"
        />
        {query && (
          <button type="button" onClick={() => setQuery('')} aria-label="Clear search"
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200">
            <X className="h-4 w-4" aria-hidden />
          </button>
        )}
      </div>

      {group('Main lifts', pinned)}
      {rest.length === 0 && q ? (
        <p className="surface rounded-[20px] py-8 text-center text-sm text-gray-500 dark:text-gray-400">
          Nothing matching &ldquo;{query}&rdquo;.
        </p>
      ) : (
        group(q ? 'Results' : 'All lifts', rest)
      )}

      <p className="px-1 text-xs text-gray-500 dark:text-gray-400">
        e1RM is estimated from your best set of 12 reps or fewer; warm-ups don&apos;t count.{' '}
        <button
          type="button"
          onClick={() => recompute.mutate()}
          disabled={recompute.isPending}
          className="font-semibold text-indigo-600 hover:underline disabled:opacity-40 dark:text-indigo-300"
        >
          {recompute.isPending ? 'Recalculating…' : recompute.isSuccess ? 'Rebuilt from your sets' : 'Recalculate'}
        </button>
      </p>

      <ExerciseSheet exerciseId={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}
