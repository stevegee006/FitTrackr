'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';
import { Card } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { Search, Trophy, X, ChevronRight } from 'lucide-react';

// Conversion helpers
const LB_PER_KG = 2.20462;

function kgToLbs(kg: number): number {
  return Math.round(kg * LB_PER_KG * 10) / 10;
}

// ─── Personal Records Tab ─────────────────────────────────────

interface PersonalRecordRow {
  id: string;
  exerciseId: string;
  recordType: 'MAX_WEIGHT' | 'MAX_REPS' | 'MAX_1RM' | 'MAX_VOLUME';
  value: number;
  achievedAt: string;
  exercise?: { id: string; name: string; primaryMuscle?: string };
}

const PR_TYPE_LABEL: Record<string, string> = {
  MAX_WEIGHT: 'Heaviest',
  MAX_REPS: 'Most reps',
  MAX_1RM: 'Est. 1RM',
  MAX_VOLUME: 'Best volume',
};
// Display order; anything unlisted (MAX_VOLUME is never written) sorts last.
const PR_TYPE_ORDER = ['MAX_WEIGHT', 'MAX_1RM', 'MAX_REPS', 'MAX_VOLUME'];

export function PersonalRecordsTab({ isImperial }: { isImperial: boolean }) {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['personal-records'],
    queryFn: () => apiFetch<{ data: PersonalRecordRow[] }>('/personal-records'),
  });

  // Records only ever rose, so one mistyped number could strand a bogus best
  // permanently. This rebuilds them from the sets actually logged.
  const recompute = useMutation({
    mutationFn: () => apiFetch<{ data: { written: number; removed: number } }>(
      '/personal-records/recompute', { method: 'POST', body: JSON.stringify({}) },
    ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['personal-records'] }),
  });
  // Filters the already-fetched list, so no debounce is needed.
  const [query, setQuery] = useState('');

  if (isLoading) return <div className="flex justify-center py-12"><Spinner /></div>;

  const records = data?.data ?? [];
  const unit = isImperial ? 'lbs' : 'kg';
  const fmt = (r: PersonalRecordRow) =>
    r.recordType === 'MAX_REPS'
      ? `${Math.round(r.value)} reps`
      : `${isImperial ? kgToLbs(r.value).toFixed(1) : r.value.toFixed(1)} ${unit}`;

  if (records.length === 0) {
    return (
      <Card className="py-10 text-center space-y-2">
        <Trophy className="h-8 w-8 mx-auto text-gray-300 dark:text-gray-600" />
        <p className="font-semibold text-gray-700 dark:text-gray-200">No records yet</p>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Log a few working sets and your bests will show up here.
        </p>
      </Card>
    );
  }

  // Group by exercise, most recently improved exercise first.
  const byExercise = new Map<string, { name: string; rows: PersonalRecordRow[]; latest: number }>();
  for (const r of records) {
    const name = r.exercise?.name ?? 'Exercise';
    const at = new Date(r.achievedAt).getTime();
    const entry = byExercise.get(r.exerciseId);
    if (entry) {
      entry.rows.push(r);
      entry.latest = Math.max(entry.latest, at);
    } else {
      byExercise.set(r.exerciseId, { name, rows: [r], latest: at });
    }
  }
  const allGroups = [...byExercise.values()].sort((a, b) => b.latest - a.latest);
  const q = query.trim().toLowerCase();
  const groups = q ? allGroups.filter((g) => g.name.toLowerCase().includes(q)) : allGroups;

  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs text-gray-500 dark:text-gray-400">
          Your best working set per exercise. Warmups don&apos;t count, and estimated 1RM is only
          calculated for sets of 12 reps or fewer.
        </p>
        <button
          type="button"
          onClick={() => recompute.mutate()}
          disabled={recompute.isPending}
          className="shrink-0 text-xs text-indigo-600 dark:text-indigo-400 hover:underline disabled:opacity-40"
          title="Rebuild records from your logged sets"
        >
          {recompute.isPending ? 'Recalculating…' : 'Recalculate'}
        </button>
      </div>
      {recompute.isSuccess && (
        <p className="text-xs text-emerald-600 dark:text-emerald-400">
          Rebuilt from your logged sets
          {recompute.data?.data?.removed ? ` · ${recompute.data.data.removed} stale removed` : ''}.
        </p>
      )}
      {recompute.isError && (
        <p className="text-xs text-red-500">{(recompute.error as any)?.message ?? 'Could not recalculate.'}</p>
      )}

      {/* Search. Rendered unconditionally so a re-render can never steal focus
          mid-typing, and so clearing a no-match query is always possible. */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Escape') setQuery(''); }}
          placeholder={`Search ${allGroups.length} ${allGroups.length === 1 ? 'exercise' : 'exercises'}…`}
          className="w-full rounded-xl border border-gray-300 bg-white py-2 pl-9 pr-9 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="Clear search"
            className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {groups.length === 0 && (
        <Card className="py-8 text-center space-y-1">
          <p className="font-semibold text-gray-700 dark:text-gray-200">No matches</p>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Nothing matching &ldquo;{query}&rdquo;.
          </p>
        </Card>
      )}

      {groups.map((g) => (
        <Card key={g.name} className="space-y-2">
          {/* Into the exercise's own page: history, trend, every session. */}
          <Link href={`/exercises/${g.rows[0].exerciseId}`} className="flex items-center gap-1 font-semibold">
            <span className="truncate">{g.name}</span>
            <ChevronRight className="h-4 w-4 shrink-0 text-gray-400" aria-hidden />
          </Link>
          <div className="space-y-1">
            {g.rows
              .slice()
              .sort((a, b) => PR_TYPE_ORDER.indexOf(a.recordType) - PR_TYPE_ORDER.indexOf(b.recordType))
              .map((r) => (
                <div key={r.id} className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="text-gray-500 dark:text-gray-400">
                    {PR_TYPE_LABEL[r.recordType] ?? r.recordType}
                  </span>
                  <span className="flex items-baseline gap-2 shrink-0">
                    <span className="font-semibold text-gray-900 dark:text-white">{fmt(r)}</span>
                    <span className="text-[11px] text-gray-400 dark:text-gray-500">
                      {new Date(r.achievedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                    </span>
                  </span>
                </div>
              ))}
          </div>
        </Card>
      ))}
    </div>
  );
}

