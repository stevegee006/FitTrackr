'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { addDays, parseDateLocal, todayString } from '@/lib/utils';
import { weekStart as mondayOf, weeksBefore } from '@/lib/streak';
import { useUnits } from '@/lib/use-units';
import { displayWeight, weightUnit } from '@/lib/units';
import { Skeleton } from '@/components/ui/Spinner';
import { useWeeklyRecap, daysOfGoal, kindSplit } from './data';
import { useHSwipe } from './useHSwipe';

const fmt = (d: string) => parseDateLocal(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

function Ring({ done, goal }: { done: number; goal: number }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  const pct = goal > 0 ? Math.min(1, done / goal) : 0;
  const met = goal > 0 && done >= goal;
  return (
    <div className="relative h-16 w-16 shrink-0">
      <svg viewBox="0 0 64 64" className="h-16 w-16 -rotate-90" aria-hidden>
        <circle cx="32" cy="32" r={r} fill="none" strokeWidth="6" className="stroke-gray-200 dark:stroke-white/10" />
        <circle
          cx="32" cy="32" r={r} fill="none" strokeWidth="6" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - pct)}
          style={{ stroke: met ? 'var(--done)' : 'var(--color-accent)', transition: 'stroke-dashoffset 500ms var(--ease-out-soft)' }}
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-lg font-extrabold tabular-nums">{done}</span>
    </div>
  );
}

function Delta({ now, prev, suffix = '' }: { now: number; prev: number; suffix?: string }) {
  if (prev === 0) return null;
  const d = now - prev;
  if (d === 0) return <span className="text-xs text-gray-500 dark:text-gray-400">same as last wk</span>;
  return (
    <span className={d > 0 ? 'text-xs font-medium text-indigo-600 dark:text-indigo-300' : 'text-xs text-gray-500 dark:text-gray-400'}>
      {d > 0 ? '+' : '−'}{Math.abs(d).toLocaleString()}{suffix} vs last wk
    </span>
  );
}

/**
 * Summary's week card (D.1): training days ring, strength vs cardio, sets
 * and volume against last week. Swipe (or the arrows) for earlier weeks; tap
 * for the full recap.
 */
export function WeekCard({ week, onWeek, onOpen }: { week: string; onWeek: (w: string) => void; onOpen: () => void }) {
  const { units } = useUnits();
  const thisWeek = mondayOf(todayString());
  const isCurrent = week === thisWeek;
  const { data, isLoading } = useWeeklyRecap(week);
  const s = data?.data;
  const go = (dir: -1 | 1) => {
    if (dir === 1 && isCurrent) return;
    onWeek(weeksBefore(week, -dir));
  };
  const { dx, handlers } = useHSwipe(go);
  const goal = s?.goal.weeklyFrequency ?? null;
  const days = s?.goal.trainingDays ?? 0;

  return (
    <section
      data-no-pager
      className="glass relative overflow-hidden rounded-[24px]"
      style={{ touchAction: 'pan-y' }}
      {...handlers}
    >
      <div className="flex items-center gap-1 px-3 pt-3">
        <button type="button" onClick={() => go(-1)} aria-label="Previous week" className="rounded-full p-2 text-gray-500 hover:bg-black/5 dark:hover:bg-white/10">
          <ChevronLeft className="h-4 w-4" aria-hidden />
        </button>
        <p className="flex-1 text-center text-sm font-semibold">
          {isCurrent ? 'This week' : `${fmt(week)} – ${fmt(addDays(week, 6))}`}
        </p>
        <button type="button" onClick={() => go(1)} disabled={isCurrent} aria-label="Next week" className="rounded-full p-2 text-gray-500 hover:bg-black/5 disabled:opacity-30 dark:hover:bg-white/10">
          <ChevronRight className="h-4 w-4" aria-hidden />
        </button>
      </div>

      <button
        type="button"
        onClick={onOpen}
        aria-label="Open the full weekly recap"
        className="block w-full px-5 pb-4 pt-2 text-left"
        style={{ transform: dx ? `translateX(${dx * 0.4}px)` : undefined, transition: dx ? 'none' : 'transform 200ms var(--ease-out-soft)' }}
      >
        {isLoading || !s ? (
          <Skeleton className="h-20" />
        ) : (
          <div className="flex items-center gap-4">
            <Ring done={days} goal={goal ?? Math.max(days, 1)} />
            <div className="min-w-0 flex-1 space-y-1">
              <p className="font-bold">
                {goal != null ? `${daysOfGoal(days, goal)} training days` : `${days} training ${days === 1 ? 'day' : 'days'}`}
              </p>
              <p className="text-sm text-gray-600 dark:text-gray-300">{kindSplit(s.totals.strengthSessions, s.totals.cardioSessions)}</p>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <div>
                  <p className="text-xs text-gray-500 dark:text-gray-400">Sets</p>
                  <p className="text-[15px] font-bold tabular-nums">{s.totals.sets}</p>
                  <Delta now={s.totals.sets} prev={s.previous.sets} />
                </div>
                <div>
                  <p className="text-xs text-gray-500 dark:text-gray-400">Volume ({weightUnit(units)})</p>
                  <p className="text-[15px] font-bold tabular-nums">{Number(displayWeight(s.totals.volumeKg, units)).toLocaleString(undefined, { maximumFractionDigits: 0 })}</p>
                  <Delta
                    now={Math.round(Number(displayWeight(s.totals.volumeKg, units)))}
                    prev={Math.round(Number(displayWeight(s.previous.volumeKg, units)))}
                  />
                </div>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-gray-400" aria-hidden />
          </div>
        )}
      </button>
    </section>
  );
}
