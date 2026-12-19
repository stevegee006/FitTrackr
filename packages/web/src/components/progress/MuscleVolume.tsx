'use client';

import { useState } from 'react';
import { excludePending } from '@/lib/use-delete-workout';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';
import { addDays, parseDateLocal, todayString } from '@/lib/utils';
import { weekStart as mondayOf } from '@/lib/streak';
import { OptionChip } from '@/components/ui/OptionSheet';
import { Skeleton } from '@/components/ui/Spinner';
import { MUSCLE_GROUP_LABELS, MUSCLE_GROUP_COLORS, PRIMARY_MUSCLE_GROUPS, ALL_MUSCLE_GROUPS } from '@fittrackr/shared';
import type { MuscleGroup, Program, TrainingGoal } from '@fittrackr/shared';

type VolumeResponse = { data: { volumeByMuscle: Record<string, number>; totalWeightKg: number } };

export function useWeeklyTargets() {
  const { data } = useQuery({
    queryKey: ['training-goal-active'],
    queryFn: () => apiFetch<{ data: TrainingGoal | null }>('/training-goals/active'),
  });
  return ((data?.data?.volumeTargets as { weeklySetTargets?: Record<string, number> } | undefined)?.weeklySetTargets ?? null) as
    | Record<string, number>
    | null;
}

export function useVolume(from: string, to: string) {
  return useQuery({
    queryKey: ['workout-volume', from, to],
    queryFn: () => apiFetch<VolumeResponse>(excludePending(`/workouts/volume?from=${from}&to=${to}`)),
    placeholderData: (prev) => prev,
  });
}

function Bar({ muscle, sets, target, max, unit }: { muscle: MuscleGroup; sets: number; target?: number; max: number; unit: string }) {
  const color = MUSCLE_GROUP_COLORS[muscle] ?? '#6b7280';
  return (
    <div>
      <div className="mb-1 flex justify-between text-sm">
        <span>{MUSCLE_GROUP_LABELS[muscle] ?? muscle}</span>
        <span className="tabular-nums text-gray-500 dark:text-gray-400">
          {sets}
          {target ? ` / ${target}` : ''} {unit}
        </span>
      </div>
      <div className="relative h-2 overflow-hidden rounded-full bg-gray-200 dark:bg-white/[0.07]">
        <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${Math.min((sets / max) * 100, 100)}%`, background: color }} />
        {target ? (
          <span aria-hidden className="absolute top-0 h-full w-0.5 bg-gray-900/40 dark:bg-white/50" style={{ left: `${Math.min((target / max) * 100, 100)}%` }} />
        ) : null}
      </div>
    </div>
  );
}

/**
 * Summary's "Under target": only the (up to) four muscles furthest below this
 * week's target. The old chart listed every muscle, ten bars deep.
 */
export function UnderTarget({ onAll }: { onAll: () => void }) {
  const today = todayString();
  const from = mondayOf(today);
  const to = addDays(from, 6);
  const { data, isLoading } = useVolume(from, to);
  const targets = useWeeklyTargets();
  const vol = data?.data?.volumeByMuscle ?? {};

  const rows = targets
    ? (Object.entries(targets) as [MuscleGroup, number][])
        .filter(([, t]) => t > 0)
        .map(([m, t]) => ({ muscle: m, sets: Math.round((vol[m] ?? 0) * 10) / 10, target: t, gap: t - (vol[m] ?? 0) }))
        .filter((r) => r.gap > 0)
        .sort((a, b) => b.gap / b.target - a.gap / a.target || b.gap - a.gap)
        .slice(0, 4)
    : (Object.entries(vol) as [MuscleGroup, number][])
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
        .map(([m, n]) => ({ muscle: m, sets: n, target: undefined as number | undefined, gap: 0 }));
  const max = Math.max(1, ...rows.map((r) => Math.max(r.sets, r.target ?? 0)));

  return (
    <section className="surface rounded-[24px] px-5 py-4">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="font-bold">{targets ? 'Under target' : 'Most trained'}</h2>
        <button type="button" onClick={onAll} className="text-sm font-semibold text-indigo-600 dark:text-indigo-300">
          All muscles
        </button>
      </div>
      {isLoading ? (
        <Skeleton className="h-24" />
      ) : rows.length === 0 ? (
        <p className="text-sm text-gray-500 dark:text-gray-400">
          {targets ? 'Every muscle is at its weekly target. Nice.' : 'Your sets per muscle show up here once you train this week.'}
        </p>
      ) : (
        <div className="space-y-3">
          {rows.map((r) => (
            <Bar key={r.muscle} muscle={r.muscle} sets={r.sets} target={r.target} max={max} unit="sets" />
          ))}
        </div>
      )}
    </section>
  );
}

type Range = '1w' | '4w' | '12w' | 'program' | 'year';

/**
 * Every muscle, over a chosen window — the old Overview chart, now in the
 * "All muscles" sheet. The range is a chip in the card (`Week ▾`), not a
 * page-level segment bar (D.1). Over more than a week the bars show the
 * weekly AVERAGE so they still read against the weekly target.
 */
export function AllMuscles() {
  const today = todayString();
  const weekStart = mondayOf(today);
  const weekEnd = addDays(weekStart, 6);
  const [range, setRange] = useState<Range>('1w');
  const { data: programRes } = useQuery({
    queryKey: ['program-active'],
    queryFn: () => apiFetch<{ data: Program | null }>('/programs/active'),
  });
  const program = programRes?.data ?? null;
  const spanWeeks = range === '4w' ? 4 : range === '12w' ? 12 : range === 'year' ? 52 : 1;
  let from = addDays(weekStart, -(spanWeeks - 1) * 7);
  let to = weekEnd;
  if (range === 'program' && program?.startDate) {
    from = String(program.startDate).slice(0, 10);
    const end = program.endDate ? String(program.endDate).slice(0, 10) : null;
    to = end && end < weekEnd ? end : weekEnd;
  }
  const weeks = Math.max(1, Math.round((parseDateLocal(to).getTime() - parseDateLocal(from).getTime()) / (7 * 86400000)));
  const { data, isLoading } = useVolume(from, to);
  const targets = useWeeklyTargets();

  const total = data?.data?.volumeByMuscle ?? {};
  const perWeek = Object.fromEntries(Object.entries(total).map(([k, n]) => [k, Math.round((n / weeks) * 10) / 10]));
  const muscles = ALL_MUSCLE_GROUPS.filter(
    (m) => PRIMARY_MUSCLE_GROUPS.includes(m) || (perWeek[m] ?? 0) > 0 || (targets?.[m] ?? 0) > 0,
  );
  const max = Math.max(1, ...muscles.map((m) => Math.max(perWeek[m] ?? 0, targets?.[m] ?? 0)));
  const totalSets = Object.values(total).reduce((a, b) => a + b, 0);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-gray-500 dark:text-gray-400">
          {range === '1w' ? 'This week' : 'Average per week'}
          {targets ? ', against your weekly target' : ''} · {Math.round(totalSets)} {Math.round(totalSets) === 1 ? 'set' : 'sets'}
        </p>
        <OptionChip
          title="Range"
          ariaLabel="Range"
          value={range}
          onChange={setRange}
          options={[
            { value: '1w', label: 'Week' },
            { value: '4w', label: '4 wk' },
            { value: '12w', label: '12 wk' },
            ...(program?.startDate ? [{ value: 'program' as const, label: 'Program' }] : []),
            { value: 'year', label: 'Year' },
          ]}
        />
      </div>
      {isLoading ? (
        <Skeleton className="h-64" />
      ) : (
        <div className="surface space-y-3 rounded-[20px] p-4">
          {muscles.map((m) => (
            <Bar key={m} muscle={m} sets={perWeek[m] ?? 0} target={targets?.[m]} max={max} unit={range === '1w' ? 'sets' : '/wk'} />
          ))}
        </div>
      )}
    </div>
  );
}
