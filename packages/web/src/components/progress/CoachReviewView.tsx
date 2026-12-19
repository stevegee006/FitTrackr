'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ModelInfo } from '@/components/ui/ModelInfo';
import { useRef } from 'react';
import { apiFetch } from '@/lib/api-client';
import { Card } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { MUSCLE_GROUP_LABELS } from '@fittrackr/shared';
import {
  Sparkles, TrendingUp, AlertTriangle, Lightbulb, Target, RefreshCw,
} from 'lucide-react';

const LB_PER_KG = 2.20462;
export const COACH_DAYS = 30;
const DAYS = COACH_DAYS;

export interface CoachResponse {
  window: {
    days: number;
    sessions: number;
    setsByMuscle: Record<string, number>;
    totalSets: number;
    totalVolumeKg: number;
    prs: Array<{ exercise: string; recordType: string; value: number }>;
  };
  model: string;
  review: {
    headline: string;
    wins: string[];
    concerns: string[];
    suggestions: Array<{ title: string; detail: string }>;
    focusNextWeek: string | null;
  };
}

export type CoachQueryResult = { data: CoachResponse | null; cached: boolean; generatedAt?: string | null };

/**
 * The 30-day review WITHOUT generating one: a bare GET returns what is
 * stored, free. The Summary coach card reads this; opening it never spends a
 * credit (Round 2, D.1).
 */
export function useCachedCoachReview() {
  return useQuery({
    queryKey: ['coach-review', DAYS, 'peek'],
    queryFn: () => apiFetch<CoachQueryResult>(`/coach/review?days=${DAYS}`),
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
}

/**
 * The full review. `autoGenerate` (the /progress/coach page, as before)
 * generates one on load when none is stored; the Summary sheet passes false
 * and shows a button instead, so opening it costs nothing.
 */
export function CoachReviewView({ autoGenerate = true }: { autoGenerate?: boolean }) {
  const queryClient = useQueryClient();
  const { data: settingsData } = useQuery({
    queryKey: ['settings'],
    queryFn: () => apiFetch<{ data: { preferredUnits: string } }>('/users/me/settings'),
  });
  const isImperial = settingsData?.data?.preferredUnits === 'IMPERIAL';
  const unit = isImperial ? 'lbs' : 'kg';
  const vol = (kg: number) => Math.round(isImperial ? kg * LB_PER_KG : kg).toLocaleString();

  // The review is now cached server-side in Redis, so this page can keep
  // generating on first load: a revisit or a reload returns the stored answer
  // for free instead of re-spending a credit, which is what it used to do
  // whenever the in-memory cache was lost. Only the refresh control regenerates.
  const initialMode = autoGenerate ? 'generate' : 'peek';
  const reviewMode = useRef<'generate' | 'refresh' | 'peek'>(initialMode);

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ['coach-review', DAYS, autoGenerate ? 'auto' : 'manual'],
    queryFn: async () => {
      const mode = reviewMode.current;
      reviewMode.current = initialMode;
      const res = await apiFetch<CoachQueryResult>(
        `/coach/review?days=${DAYS}${mode === 'peek' ? '' : `&${mode}=1`}`, { timeout: 120_000 },
      );
      // The Summary card reads the cached copy; keep it in step.
      if (mode !== 'peek') queryClient.invalidateQueries({ queryKey: ['coach-review', DAYS, 'peek'] });
      return res;
    },
    staleTime: Infinity,
    gcTime: 60 * 60 * 1000,
    retry: false,
  });

  const generate = () => { reviewMode.current = 'generate'; refetch(); };

  const header = (
    <div className="flex items-center gap-3">
      <div className="min-w-0 flex-1">
        <h2 className="text-lg font-bold truncate flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-indigo-500" />
          AI Coach
        </h2>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          Your last {DAYS} days of training
          {data?.generatedAt ? ` · Updated ${new Date(data.generatedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : ''}
        </p>
      </div>
      {data?.data && (
        <button
          type="button"
          onClick={() => { reviewMode.current = 'refresh'; refetch(); }}
          disabled={isFetching}
          className="glass shrink-0 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
          aria-label="Refresh the review"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} aria-hidden />
          Refresh
        </button>
      )}
    </div>
  );

  // Nothing stored and nothing asked for yet: offer, don't spend.
  if (!autoGenerate && !isFetching && !error && data && !data.data) {
    return (
      <div className="space-y-4">
        {header}
        <Card className="space-y-3 py-8 text-center">
          <p className="font-semibold">No review yet</p>
          <p className="mx-auto max-w-sm text-sm text-gray-500 dark:text-gray-400">
            The coach reads your last {DAYS} days and says what&apos;s going well, what to watch, and what to change.
            Uses your own AI key.
          </p>
          <button
            type="button"
            onClick={generate}
            className="mx-auto inline-flex items-center gap-2 rounded-full bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            <Sparkles className="h-4 w-4" aria-hidden /> Review my last {DAYS} days
          </button>
        </Card>
      </div>
    );
  }

  if (isLoading || (isFetching && !data?.data)) {
    return (
      <div className="space-y-4">
        {header}
        {/* `text-center` cannot centre the Spinner: it renders a block-level
            div with a fixed width, so it needs a flex parent (or mx-auto). */}
        <Card className="py-12 flex flex-col items-center gap-3">
          <Spinner />
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Reading your last {DAYS} days…
          </p>
        </Card>
      </div>
    );
  }

  if (error || !data?.data) {
    const err = error as any;
    const noData = err?.code === 'NO_TRAINING_DATA';
    return (
      <div className="space-y-4">
        {header}
        <Card className="py-10 text-center space-y-3">
          <p className="font-semibold text-gray-700 dark:text-gray-200">
            {noData ? 'Nothing to review yet' : 'Couldn’t get a review'}
          </p>
          <p className="text-sm text-gray-500 dark:text-gray-400 max-w-sm mx-auto">
            {err?.message ?? 'Something went wrong.'}
          </p>
          {!noData && (
            <button
              type="button"
              onClick={generate}
              className="text-sm text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              Try again
            </button>
          )}
        </Card>
      </div>
    );
  }

  const { window: w, review, model } = data.data;
  const muscles = Object.entries(w.setsByMuscle).sort((a, b) => b[1] - a[1]);

  return (
    <div className="space-y-4">
      {header}

      <Card className="border-indigo-200 bg-indigo-50/60 dark:border-indigo-800/50 dark:bg-indigo-950/30">
        <p className="text-sm font-medium text-indigo-900 dark:text-indigo-200">{review.headline}</p>
      </Card>

      {/* The facts the review is based on */}
      <Card>
        <div className="grid grid-cols-3 gap-2 text-center">
          {[
            { label: 'Sessions', value: String(w.sessions) },
            { label: 'Sets', value: String(w.totalSets) },
            { label: `Volume (${unit})`, value: vol(w.totalVolumeKg) },
          ].map((t) => (
            <div key={t.label}>
              <p className="text-xl font-bold text-gray-900 dark:text-white">{t.value}</p>
              <p className="text-xs uppercase tracking-wide text-gray-500 dark:text-gray-400">{t.label}</p>
            </div>
          ))}
        </div>
        {muscles.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {muscles.map(([m, n]) => (
              <span
                key={m}
                className="rounded-full bg-gray-100 px-2.5 py-1 text-xs text-gray-700 dark:bg-gray-800 dark:text-gray-300"
              >
                {(MUSCLE_GROUP_LABELS as Record<string, string>)[m] ?? m}
                <span className="ml-1 font-semibold">{n}</span>
              </span>
            ))}
          </div>
        )}
      </Card>

      {review.wins.length > 0 && (
        <Section
          icon={<TrendingUp className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />}
          title="Going well"
          items={review.wins}
        />
      )}

      {review.concerns.length > 0 && (
        <Section
          icon={<AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />}
          title="Worth watching"
          items={review.concerns}
        />
      )}

      {review.suggestions.length > 0 && (
        <div className="space-y-2">
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
            <Lightbulb className="h-4 w-4 text-indigo-500" />
            Suggestions
          </p>
          {review.suggestions.map((sug, i) => (
            <Card key={i} className="space-y-1">
              {sug.title && <p className="font-semibold text-sm">{sug.title}</p>}
              {sug.detail && (
                <p className="text-sm text-gray-600 dark:text-gray-300">{sug.detail}</p>
              )}
            </Card>
          ))}
        </div>
      )}

      {review.focusNextWeek && (
        <Card className="border-indigo-200 dark:border-indigo-800/50 space-y-1">
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
            <Target className="h-4 w-4 text-indigo-500" />
            Next week
          </p>
          <p className="text-sm text-gray-700 dark:text-gray-200">{review.focusNextWeek}</p>
        </Card>
      )}

      <p className="flex justify-center pb-2">
        <ModelInfo model={model} note="From your logged sets. Not medical advice." />
      </p>
    </div>
  );
}

function Section({ icon, title, items }: { icon: React.ReactNode; title: string; items: string[] }) {
  return (
    <Card className="space-y-2">
      <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
        {icon}
        {title}
      </p>
      <ul className="space-y-1.5">
        {items.map((item, i) => (
          <li key={i} className="flex gap-2 text-sm text-gray-700 dark:text-gray-200">
            <span className="text-gray-300 dark:text-gray-600">•</span>
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
