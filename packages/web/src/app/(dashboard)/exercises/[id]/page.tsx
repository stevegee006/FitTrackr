'use client';

import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';
import { PageHeader } from '@/components/layout/PageHeader';
import { SkeletonList } from '@/components/ui/Spinner';
import { useUnits } from '@/lib/use-units';
import { displayWeight, weightUnit } from '@/lib/units';
import { parseDateLocal } from '@/lib/utils';
import { MUSCLE_GROUP_LABELS, MUSCLE_GROUP_COLORS } from '@fittrackr/shared';
import type { Exercise } from '@fittrackr/shared';

interface HistorySet { setNumber: number; reps: number | null; weightKg: number | null; rpe: number | null; isWarmup: boolean }
interface HistorySession { date: string; sets: HistorySet[] }
interface PrRow { exerciseId: string; recordType: string; value: number; achievedAt: string }

const PR_LABEL: Record<string, string> = { MAX_WEIGHT: 'Heaviest', MAX_1RM: 'Est. 1RM', MAX_REPS: 'Most reps' };

/**
 * One exercise: records, the trend of the top set, and every recent session.
 * Library rows used to be dead text — no way from "Barbell Bench Press" to
 * how your bench press is going.
 */
export default function ExerciseDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { units } = useUnits();
  const u = weightUnit(units);

  const ex = useQuery({
    queryKey: ['exercise', id],
    queryFn: () => apiFetch<{ data: Exercise }>(`/exercises/${id}`),
  });
  const hist = useQuery({
    queryKey: ['exercise-history', id, 'detail'],
    queryFn: () => apiFetch<{ data: HistorySession[] }>(`/exercises/${id}/history?limit=20`),
  });
  const prs = useQuery({
    queryKey: ['personal-records'],
    queryFn: () => apiFetch<{ data: PrRow[] }>('/personal-records'),
  });

  const e = ex.data?.data;
  const sessions = (hist.data?.data ?? []).map((s) => {
    const working = s.sets.filter((x) => !x.isWarmup);
    const top = working.reduce<HistorySet | null>(
      (best, x) => (best == null || (x.weightKg ?? 0) > (best.weightKg ?? 0) ? x : best),
      null,
    );
    return { date: s.date.split('T')[0], working, top };
  });
  const mine = (prs.data?.data ?? []).filter((p) => p.exerciseId === id && PR_LABEL[p.recordType]);
  const color = e ? MUSCLE_GROUP_COLORS[e.primaryMuscle] : '#6e73f5';

  // Oldest → newest for the trend.
  const trend = [...sessions].reverse().filter((s) => s.top?.weightKg != null);
  const max = Math.max(1, ...trend.map((s) => s.top!.weightKg!));
  const min = Math.min(max, ...trend.map((s) => s.top!.weightKg!));

  return (
    <div className="space-y-5">
      <PageHeader
        title={e?.name ?? 'Exercise'}
        subtitle={e ? `${MUSCLE_GROUP_LABELS[e.primaryMuscle]} · ${e.equipment.toLowerCase().replace('_', ' ')}` : undefined}
        back="/exercises"
      />

      {mine.length > 0 && (
        <div className="grid grid-cols-3 gap-2">
          {['MAX_WEIGHT', 'MAX_1RM', 'MAX_REPS'].map((t) => {
            const p = mine.find((x) => x.recordType === t);
            return (
              <div key={t} className="rounded-[20px] border border-gray-200/70 bg-white p-3 dark:border-white/[0.07] dark:bg-gray-900">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">{PR_LABEL[t]}</p>
                <p className="mt-1 text-xl font-extrabold tabular-nums">
                  {p ? (t === 'MAX_REPS' ? p.value : displayWeight(p.value, units)) : '—'}
                  {p && <span className="ml-0.5 text-xs font-semibold text-gray-500">{t === 'MAX_REPS' ? 'reps' : u}</span>}
                </p>
              </div>
            );
          })}
        </div>
      )}

      {trend.length >= 2 && (
        <section className="rounded-[20px] border border-gray-200/70 bg-white p-4 dark:border-white/[0.07] dark:bg-gray-900">
          <h2 className="mb-3 text-sm font-semibold">Top set</h2>
          <div className="flex h-28 items-end gap-1" role="img" aria-label={`Top set weight over the last ${trend.length} sessions`}>
            {trend.map((s) => {
              const h = max === min ? 70 : 20 + ((s.top!.weightKg! - min) / (max - min)) * 80;
              return (
                <div key={s.date} className="flex-1 rounded-t-md" style={{ height: `${h}%`, background: color, opacity: 0.85 }}
                  title={`${s.date}: ${displayWeight(s.top!.weightKg, units)} ${u} × ${s.top!.reps ?? '?'}`} />
              );
            })}
          </div>
          <div className="mt-1.5 flex justify-between text-[11px] text-gray-500">
            <span>{displayWeight(min, units)} {u}</span>
            <span>{displayWeight(max, units)} {u}</span>
          </div>
        </section>
      )}

      <section className="space-y-1.5">
        <h2 className="px-1 text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Sessions</h2>
        {hist.isLoading ? (
          <SkeletonList count={4} height={48} />
        ) : sessions.length === 0 ? (
          <p className="rounded-[20px] border border-gray-200/70 bg-white p-6 text-center text-sm text-gray-500 dark:border-white/[0.07] dark:bg-gray-900">
            Not logged yet.
          </p>
        ) : (
          <div className="divide-y divide-gray-200/80 overflow-hidden rounded-[20px] border border-gray-200/70 bg-white dark:divide-white/[0.06] dark:border-white/[0.07] dark:bg-gray-900">
            {sessions.map((s) => (
              <div key={s.date} className="flex items-baseline justify-between gap-3 px-4 py-3">
                <span className="text-sm text-gray-500 dark:text-gray-400">
                  {parseDateLocal(s.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                </span>
                <span className="text-right text-sm tabular-nums">
                  {s.working.length === 0
                    ? 'Warm-ups only'
                    : s.working
                        .map((x) => `${x.weightKg != null ? displayWeight(x.weightKg, units) : 'bw'}×${x.reps ?? '?'}`)
                        .join('  ')}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
