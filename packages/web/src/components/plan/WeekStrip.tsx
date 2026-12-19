'use client';

import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { CalendarSheet } from '@/components/plan/CalendarSheet';
import { daysOfGoal } from '@/components/progress/data';
import { apiFetch } from '@/lib/api-client';
import { mondayOf, periodLabel, plannedOn } from '@/lib/calendar-plan';
import { addDays, cn, todayString } from '@/lib/utils';
import type { Program, Workout } from '@fittrackr/shared';

const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/**
 * Today's week strip (Round 4, L.1): done / planned / today for one week.
 * Tap → the calendar sheet at half height on this week (drag up for the
 * month). Swipe the strip sideways for the previous / next week; "This
 * week" brings it back. It used to link to Recap — Recap is the volume card's
 * link.
 */
export function WeekStrip({
  program,
  counts,
  weeklyGoal,
}: {
  program: Program | null;
  /** Whether a session counts as a training day (strength, plus cardio when Me › Training says so). */
  counts: (w: { kind?: Workout['kind'] }) => boolean;
  weeklyGoal: number;
}) {
  const today = todayString();
  const thisMonday = mondayOf(today);
  const [offset, setOffset] = useState(0);
  const [sheet, setSheet] = useState(false);
  const weekStart = addDays(thisMonday, offset * 7);
  const weekEnd = addDays(weekStart, 6);

  const { data: weekData, isLoading } = useQuery({
    queryKey: ['workouts', weekStart, weekEnd],
    queryFn: () => apiFetch<{ data: Workout[] }>(`/workouts?from=${weekStart}&to=${weekEnd}&limit=20`),
  });

  const weekWorkouts = weekData?.data ?? [];
  const strip = DAY_LETTERS.map((letter, i) => {
    const date = addDays(weekStart, i);
    const onDay = weekWorkouts.filter((w) => String(w.logDate).slice(0, 10) === date);
    const done = onDay.some(counts);
    return {
      letter,
      date,
      done,
      // Cardio on a day that doesn't count it: shown, but not as a done day.
      cardio: !done && onDay.some((w) => w.kind === 'cardio'),
      // Program days before the program existed are blank (Round 3, I) —
      // plannedOn starts at programFirstDay.
      planned: (program != null && plannedOn(program, date) != null) || onDay.some((w) => !w.completedAt && w.source !== 'HEALTHKIT'),
      isToday: date === today,
    };
  });
  const daysDone = strip.filter((d) => d.done).length;
  const title = offset === 0 ? 'This week' : offset === -1 ? 'Last week' : offset === 1 ? 'Next week' : periodLabel('week', weekStart);

  // ── Swipe for other weeks. Claims only a clearly sideways drag. ──
  const swipe = useRef<{ x: number; y: number; id: number } | null>(null);
  const [dx, setDx] = useState(0);
  const dxRef = useRef(0);
  const swiped = useRef(false);
  const setD = (v: number) => {
    dxRef.current = v;
    setDx(v);
  };

  return (
    <>
      <Card
        variant="glass"
        role="button"
        tabIndex={0}
        aria-label={`${title}: ${daysDone} of ${weeklyGoal} days. Open the calendar`}
        className="cursor-pointer select-none overflow-hidden rounded-[24px] px-5 py-4"
        style={{ touchAction: 'pan-y' }}
        onClick={() => {
          if (swiped.current) {
            swiped.current = false;
            return;
          }
          setSheet(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setSheet(true);
          }
        }}
        onPointerDown={(e) => {
          if (e.pointerType === 'mouse') return;
          swipe.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
        }}
        onPointerMove={(e) => {
          const s = swipe.current;
          if (!s || s.id !== e.pointerId) return;
          const mx = e.clientX - s.x;
          const my = e.clientY - s.y;
          if (dxRef.current === 0) {
            if (Math.abs(mx) < 12) return;
            if (Math.abs(my) > Math.abs(mx)) {
              swipe.current = null;
              return;
            }
          }
          setD(mx);
        }}
        onPointerUp={() => {
          const d = dxRef.current;
          swipe.current = null;
          if (d !== 0) swiped.current = true;
          if (d < -50) setOffset((o) => o + 1);
          else if (d > 50) setOffset((o) => o - 1);
          setD(0);
          // A swipe ends without a click on some browsers; don't eat the next tap.
          window.setTimeout(() => { swiped.current = false; }, 0);
        }}
        onPointerCancel={() => {
          swipe.current = null;
          setD(0);
        }}
      >
        <div className="mb-3 flex items-baseline justify-between gap-2">
          <h2 className="flex items-center gap-1 font-bold">
            {title}
            <ChevronRight className="h-4 w-4 text-gray-400" aria-hidden />
          </h2>
          <span className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
            {offset !== 0 && (
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setOffset(0); }}
                className="rounded-full bg-black/5 px-2.5 py-0.5 text-xs font-semibold text-indigo-600 dark:bg-white/10 dark:text-indigo-300"
              >
                This week
              </button>
            )}
            {isLoading ? '…' : daysDone > weeklyGoal ? daysOfGoal(daysDone, weeklyGoal) : `${daysDone} of ${weeklyGoal} days`}
          </span>
        </div>
        <div
          className="flex justify-between"
          style={{ translate: dx ? `${dx * 0.4}px 0` : undefined, transition: dx ? 'none' : 'translate 200ms ease' }}
        >
          {strip.map((d) => (
            <div key={d.date} className="flex flex-col items-center gap-1.5">
              <span className="text-xs font-medium text-gray-500 dark:text-gray-400">{d.letter}</span>
              <span
                aria-label={`${d.date}: ${d.done ? 'trained' : d.cardio ? 'cardio' : d.planned ? 'planned' : 'rest'}`}
                className={cn(
                  'h-8 w-8 rounded-full transition-colors',
                  d.done
                    ? 'bg-done'
                    : d.isToday
                      ? 'border-2 border-indigo-300 bg-indigo-500/80 shadow-[0_0_16px_var(--accent-glow)]'
                      : d.planned
                        ? 'border-2 border-indigo-400/50 bg-transparent'
                        : d.cardio
                          ? 'border-2 border-dashed border-gray-400/70 bg-gray-200 dark:border-white/30 dark:bg-white/[0.07]'
                          : 'bg-gray-200 dark:bg-white/[0.07]',
                )}
              />
            </div>
          ))}
        </div>
      </Card>
      <CalendarSheet open={sheet} anchor={weekStart} onClose={() => setSheet(false)} />
    </>
  );
}
