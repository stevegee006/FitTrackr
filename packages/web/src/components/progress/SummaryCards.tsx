'use client';

import { useQuery } from '@tanstack/react-query';
import { Flame, Sparkles, Trophy, ChevronRight } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { todayString } from '@/lib/utils';
import { useUnits } from '@/lib/use-units';
import { displayWeight, weightUnit } from '@/lib/units';
import { Skeleton } from '@/components/ui/Spinner';
import { useCachedCoachReview } from './CoachReviewView';

interface RecentPr {
  id: string;
  exerciseId: string;
  recordType: 'MAX_WEIGHT' | 'MAX_REPS' | 'MAX_1RM' | 'MAX_VOLUME';
  value: number;
  achievedAt: string;
  exercise?: { id: string; name: string };
}

const PR_LABEL: Record<string, string> = { MAX_WEIGHT: 'Heaviest', MAX_1RM: 'Est. 1RM', MAX_REPS: 'Most reps', MAX_VOLUME: 'Best volume' };
// When one session set several records on a lift, show the most telling one.
const PR_RANK: Record<string, number> = { MAX_WEIGHT: 0, MAX_1RM: 1, MAX_REPS: 2, MAX_VOLUME: 3 };

/** "Dec 18" from a stored date (slice, never parse the timestamp: off by one west of UTC). */
const fmtDay = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

/** Recent PRs, one card per lift, in a horizontal strip. Tap opens the exercise sheet. */
export function Highlights({ onOpen }: { onOpen: (exerciseId: string) => void }) {
  const { units } = useUnits();
  const { data, isLoading } = useQuery({
    queryKey: ['personal-records', 'recent', 20],
    queryFn: () => apiFetch<{ data: RecentPr[] }>('/personal-records/recent?limit=20'),
  });
  if (isLoading) return <Skeleton className="h-24 rounded-[20px]" />;

  const byExercise = new Map<string, RecentPr>();
  for (const pr of data?.data ?? []) {
    const cur = byExercise.get(pr.exerciseId);
    const sameDay = cur && cur.achievedAt.slice(0, 10) === pr.achievedAt.slice(0, 10);
    if (!cur || (sameDay && PR_RANK[pr.recordType] < PR_RANK[cur.recordType])) byExercise.set(pr.exerciseId, pr);
  }
  const prs = [...byExercise.values()].slice(0, 10);
  if (prs.length === 0) return null;

  return (
    <section className="space-y-2">
      <h2 className="flex items-center gap-1.5 px-1 font-bold">
        <Trophy className="h-4 w-4 text-warmup" aria-hidden /> Highlights
      </h2>
      {/* Its own horizontal scroller, so the segment pager leaves it alone. */}
      <div data-no-pager className="-mx-4 flex snap-x scroll-px-4 gap-2.5 overflow-x-auto px-4 pb-1 scrollbar-none">
        {prs.map((pr) => (
          <button
            key={pr.id}
            type="button"
            onClick={() => onOpen(pr.exerciseId)}
            className="surface w-40 shrink-0 snap-start rounded-[20px] p-3.5 text-left"
          >
            <p className="truncate text-sm font-semibold">{pr.exercise?.name ?? 'Exercise'}</p>
            <p className="mt-1 text-xl font-extrabold tabular-nums">
              {pr.recordType === 'MAX_REPS' ? Math.round(pr.value) : displayWeight(pr.value, units)}
              <span className="ml-0.5 text-xs font-semibold text-gray-500">{pr.recordType === 'MAX_REPS' ? 'reps' : weightUnit(units)}</span>
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {PR_LABEL[pr.recordType] ?? pr.recordType} · {fmtDay(pr.achievedAt)}
            </p>
          </button>
        ))}
      </div>
    </section>
  );
}

/** The first sentence of the coach's headline — the card is a teaser, the sheet the read. */
function firstSentence(text: string) {
  const m = text.match(/^.*?[.!?](\s|$)/);
  return (m ? m[0] : text).trim();
}

/** One-line coach takeaway + date + Read. Reads the cached review only; never generates. */
export function CoachCard({ onOpen }: { onOpen: () => void }) {
  const { data, isLoading } = useCachedCoachReview();
  const review = data?.data?.review ?? null;
  return (
    <button type="button" onClick={onOpen} className="surface block w-full rounded-[24px] px-5 py-4 text-left">
      <div className="mb-1.5 flex items-center gap-2">
        <Sparkles className="h-4 w-4 text-indigo-500 dark:text-indigo-300" aria-hidden />
        <h2 className="flex-1 font-bold">Coach</h2>
        {data?.generatedAt && (
          // The window the review read, not just when — "6 sessions against
          // ~20" means nothing without it (Round 3, I).
          <span className="text-xs text-gray-500 dark:text-gray-400">
            {(() => {
              const end = new Date(data.generatedAt);
              const start = new Date(end.getTime() - ((data.data?.window?.days ?? 30) - 1) * 86_400_000);
              return `${fmtDay(start.toLocaleDateString('en-CA'))} – ${fmtDay(end.toLocaleDateString('en-CA'))}`;
            })()}
          </span>
        )}
      </div>
      {isLoading ? (
        <Skeleton className="h-10" />
      ) : (
        <p className="text-[15px] text-gray-700 dark:text-gray-200">
          {review ? firstSentence(review.headline) : 'Get a read on your last 30 days: what is working, what to watch, what to change.'}
        </p>
      )}
      <span className="mt-2 inline-flex items-center text-sm font-semibold text-indigo-600 dark:text-indigo-300">
        {review ? 'Read' : 'Get a review'} <ChevronRight className="h-4 w-4" aria-hidden />
      </span>
    </button>
  );
}

interface AwardsStreaks { streaks: { current: number; best: number } }

/** "5-wk" in the Progress header; tap opens Awards. */
export function StreakChip({ onOpen }: { onOpen: () => void }) {
  const { data } = useQuery({
    queryKey: ['awards'],
    // The client's local date keeps week boundaries matching the dashboard.
    queryFn: () => apiFetch<{ data: AwardsStreaks }>(`/awards?today=${todayString()}`),
  });
  const s = data?.data?.streaks;
  if (!s) return null;
  const current = s.current > 0;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={current ? `${s.current}-week streak. Open awards` : `Best streak ${s.best} weeks. Open awards`}
      className="glass flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-semibold"
    >
      {current ? <Flame className="h-4 w-4 text-warmup" aria-hidden /> : <Trophy className="h-4 w-4 text-warmup" aria-hidden />}
      {current ? `${s.current}-wk` : `${s.best}-wk best`}
    </button>
  );
}
