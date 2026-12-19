'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Spinner } from '@/components/ui/Spinner';
import { haptic } from '@/lib/native';
import { cn, parseDateLocal } from '@/lib/utils';
import { filterDay, loggedKind, periodCells, SHORT_TYPE, type CalendarDay, type CalendarFilter, type PlannedSession } from '@/lib/calendar-plan';
import { canMoveTo, isMovable } from '@/lib/use-calendar';
import { WORKOUT_TYPE_LABELS } from '@fittrackr/shared';
import type { Workout } from '@fittrackr/shared';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
/** Hold this long on a planned chip to pick it up. */
const LONG_PRESS_MS = 380;

/** Logged-session dot colours, by kind: accent for strength, pink for cardio (the app's cardio colour). */
export const KIND_DOT: Record<'strength' | 'cardio' | 'none', string> = {
  strength: 'bg-indigo-500',
  cardio: 'bg-pink-500',
  none: 'bg-gray-400',
};
const KIND_RING: Record<'strength' | 'cardio' | 'none', string> = {
  strength: 'border-indigo-500',
  cardio: 'border-pink-500',
  none: 'border-gray-400',
};

function Dot({ w }: { w: Workout }) {
  const k = loggedKind(w);
  // A session not yet finished is a hollow ring, so a Thursday written ahead
  // does not look like a Thursday that happened.
  return w.completedAt ? (
    <span className={cn('h-1.5 w-1.5 rounded-full', KIND_DOT[k])} />
  ) : (
    <span className={cn('h-1.5 w-1.5 rounded-full border', KIND_RING[k])} />
  );
}

/** The planned-session chip: outlined while planned, filled once done, dimmed when missed. */
export function PlannedChip({ p, className }: { p: PlannedSession; className?: string }) {
  return (
    <span
      className={cn(
        'block max-w-full truncate rounded-md px-0.5 text-center text-xs font-semibold leading-4 tracking-tight',
        p.state === 'done'
          ? 'border border-transparent bg-indigo-500/15 text-indigo-700 dark:text-indigo-200'
          : 'border border-dashed border-indigo-400/80 text-gray-700 dark:border-indigo-300/70 dark:text-gray-100',
        p.state === 'missed' && 'opacity-45',
        className,
      )}
    >
      {SHORT_TYPE[p.day.workoutType] ?? WORKOUT_TYPE_LABELS[p.day.workoutType]}
    </span>
  );
}

/** Strength · Cardio · Planned · Missed — under the grid. */
export function CalendarLegend() {
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 pt-2 text-xs text-gray-500 dark:text-gray-400">
      <span className="inline-flex items-center gap-1.5"><span className={cn('h-2 w-2 rounded-full', KIND_DOT.strength)} />Strength</span>
      <span className="inline-flex items-center gap-1.5"><span className={cn('h-2 w-2 rounded-full', KIND_DOT.cardio)} />Cardio</span>
      <span className="inline-flex items-center gap-1.5"><span className="h-3 w-5 rounded border border-dashed border-indigo-400/80 dark:border-indigo-300/70" />Planned</span>
      <span className="inline-flex items-center gap-1.5"><span className="font-bold text-rose-500">×</span>Missed</span>
    </div>
  );
}

interface Drag {
  p: PlannedSession;
  x: number;
  y: number;
  over: string | null;
}

/**
 * The Schedule grid (Round 4, L.2): a week or a month of days, each with the
 * program's planned session (an outlined chip, "Push") and what was logged
 * (dots coloured by kind). Today is ringed; a missed planned day is dimmed
 * with a small ×.
 *
 * Gestures, all on pointer events:
 * - swipe sideways for the next / previous period (only once the finger has
 *   clearly gone sideways, so a page scroll is never taken);
 * - hold a planned chip (~0.4 s) to pick it up, then drag it to another day.
 *   Once picked up the page does not scroll (a non-passive touchmove on the
 *   grid), and the drop target is found with `elementFromPoint`. "Move to…"
 *   in the day sheet is the tap equivalent.
 */
export function ScheduleGrid({
  mode,
  anchor,
  days,
  filter,
  today,
  selected,
  loading,
  onSelect,
  onShift,
  onMove,
}: {
  mode: 'week' | 'month';
  anchor: string;
  days: Map<string, CalendarDay>;
  filter: CalendarFilter;
  today: string;
  selected: string | null;
  loading?: boolean;
  onSelect: (date: string) => void;
  onShift: (delta: 1 | -1) => void;
  /** Omit to make chips not draggable. */
  onMove?: (p: PlannedSession, to: string) => void;
}) {
  const cells = periodCells(mode, anchor);
  const gridRef = useRef<HTMLDivElement>(null);

  // ── Period swipe ──
  const swipe = useRef<{ x: number; y: number; id: number } | null>(null);
  const [dx, setDx] = useState(0);
  const dxRef = useRef(0);
  const setOffset = (v: number) => {
    dxRef.current = v;
    setDx(v);
  };
  const suppressClick = useRef(false);

  // ── Chip drag ──
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const press = useRef<{ x: number; y: number; id: number; timer: number; p: PlannedSession } | null>(null);
  const setDragState = (d: Drag | null) => {
    dragRef.current = d;
    setDrag(d);
  };

  // While a chip is held, the page must not scroll under it. Only a
  // non-passive touchmove can stop that, and it has to be on the element the
  // touch started in.
  useEffect(() => {
    const el = gridRef.current;
    if (!el) return;
    const onTouchMove = (e: TouchEvent) => {
      if (dragRef.current && e.cancelable) e.preventDefault();
    };
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => el.removeEventListener('touchmove', onTouchMove);
  }, [loading]);

  useEffect(() => () => {
    if (press.current) window.clearTimeout(press.current.timer);
  }, []);

  const dateAt = (x: number, y: number): string | null => {
    const el = document.elementFromPoint(x, y) as HTMLElement | null;
    return el?.closest<HTMLElement>('[data-date]')?.dataset.date ?? null;
  };

  const startPress = (e: React.PointerEvent, p: PlannedSession) => {
    if (!onMove || !isMovable(p) || e.button !== 0) return;
    const id = e.pointerId;
    const x = e.clientX;
    const y = e.clientY;
    const timer = window.setTimeout(() => {
      if (!press.current || press.current.id !== id) return;
      // A swipe already took the gesture.
      if (dxRef.current !== 0) return;
      haptic('medium');
      // Every move and the release now come to the grid, even off it (a
      // mouse leaving the grid would otherwise never let go).
      try { gridRef.current?.setPointerCapture(id); } catch { /* pointer gone */ }
      setDragState({ p, x: press.current.x, y: press.current.y, over: null });
    }, LONG_PRESS_MS);
    press.current = { x, y, id, timer, p };
  };

  const cancelPress = () => {
    if (press.current) window.clearTimeout(press.current.timer);
    press.current = null;
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    swipe.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (d) {
      const over = dateAt(e.clientX, e.clientY);
      const ok = over && canMoveTo(d.p, over, days.get(over)) ? over : null;
      setDragState({ ...d, x: e.clientX, y: e.clientY, over: ok });
      return;
    }
    const pr = press.current;
    if (pr && pr.id === e.pointerId && Math.hypot(e.clientX - pr.x, e.clientY - pr.y) > 8) cancelPress();

    // Mouse users have the arrows; the swipe is for touch and pen.
    const s = swipe.current;
    if (!s || s.id !== e.pointerId || e.pointerType === 'mouse') return;
    const mx = e.clientX - s.x;
    const my = e.clientY - s.y;
    if (dxRef.current === 0) {
      if (Math.abs(mx) < 12) return;
      if (Math.abs(my) > Math.abs(mx)) {
        swipe.current = null;
        return;
      }
    }
    setOffset(mx);
  };

  const onPointerEnd = (e: React.PointerEvent) => {
    cancelPress();
    const d = dragRef.current;
    if (d) {
      setDragState(null);
      suppressClick.current = true;
      if (e.type === 'pointerup' && d.over && onMove) {
        haptic('success');
        onMove(d.p, d.over);
      }
      swipe.current = null;
      return;
    }
    const off = dxRef.current;
    if (off !== 0) suppressClick.current = true;
    if (off < -60) onShift(1);
    else if (off > 60) onShift(-1);
    swipe.current = null;
    setOffset(0);
  };

  const week = mode === 'week';

  return (
    <div>
      <div className="mb-1 grid grid-cols-7">
        {DAYS.map((d) => (
          <div key={d} className="py-1 text-center text-xs font-medium text-gray-500">{d}</div>
        ))}
      </div>
      {loading ? (
        <div className={cn('flex items-center justify-center', week ? 'h-[88px]' : 'h-64')}><Spinner /></div>
      ) : (
        <div
          ref={gridRef}
          data-no-pager
          className="grid select-none grid-cols-7 gap-0.5"
          style={{
            touchAction: drag ? 'none' : 'pan-y',
            WebkitTouchCallout: 'none',
            transform: dx ? `translateX(${dx * 0.4}px)` : undefined,
            transition: dx ? 'none' : 'transform 200ms ease',
          }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          onClickCapture={(e) => {
            if (suppressClick.current) {
              e.stopPropagation();
              e.preventDefault();
              suppressClick.current = false;
            }
          }}
          onContextMenu={(e) => {
            // Android's long-press menu would end the pick-up.
            if (press.current || dragRef.current) e.preventDefault();
          }}
        >
          {cells.map(({ date, day, inPeriod }) => {
            const info = days.get(date) ?? { date, logged: [] };
            const { logged, planned } = filterDay(info, filter);
            const isToday = date === today;
            const isSelected = date === selected;
            const missed = planned?.state === 'missed';
            const isOver = drag?.over === date;
            const isSource = drag?.p.date === date;
            const label = parseDateLocal(date).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
            const bits = [
              planned ? `${WORKOUT_TYPE_LABELS[planned.day.workoutType]} ${planned.state === 'done' ? 'done' : planned.state === 'missed' ? 'planned, missed' : 'planned'}` : null,
              logged.length ? `${logged.length} logged` : null,
            ].filter(Boolean);
            return (
              <button
                key={date}
                type="button"
                data-date={date}
                onClick={() => onSelect(date)}
                aria-label={`${label}: ${bits.length ? bits.join(', ') : 'nothing'}`}
                aria-current={isToday ? 'date' : undefined}
                aria-pressed={isSelected}
                className={cn(
                  'relative flex min-w-0 flex-col items-center justify-start gap-1 rounded-xl pt-1.5 transition-colors',
                  week ? 'h-[88px]' : 'h-[60px]',
                  isOver
                    ? 'bg-indigo-500/25 ring-2 ring-indigo-400'
                    : isSelected
                      ? 'bg-indigo-500/15'
                      : 'hover:bg-black/5 dark:hover:bg-white/[0.06]',
                  !inPeriod && 'opacity-35',
                  drag && !isOver && !isSource && !canMoveTo(drag.p, date, info) && 'opacity-30',
                )}
              >
                <span
                  className={cn(
                    'flex h-6 w-6 items-center justify-center rounded-full text-xs leading-none',
                    isToday && 'font-bold text-indigo-600 ring-2 ring-indigo-500 dark:text-indigo-200',
                    missed && 'opacity-50',
                  )}
                >
                  {day}
                </span>
                {missed && (
                  <span aria-hidden className="absolute right-1 top-0.5 text-xs font-bold leading-none text-rose-500">×</span>
                )}
                {planned && (
                  <span
                    data-no-sheet-drag={isMovable(planned) && onMove ? '' : undefined}
                    onPointerDown={(e) => startPress(e, planned)}
                    className={cn('w-full', isSource && drag && 'opacity-30', isMovable(planned) && onMove && 'cursor-grab')}
                  >
                    <PlannedChip p={planned} />
                  </span>
                )}
                {logged.length > 0 && (
                  <span className="flex flex-wrap justify-center gap-0.5">
                    {logged.slice(0, week ? 4 : 3).map((w) => <Dot key={w.id} w={w} />)}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
      {drag &&
        typeof document !== 'undefined' &&
        createPortal(
          // Portalled: the grid sits inside a sheet whose `translate` would
          // make it the containing block for anything fixed (#156).
          <div
            aria-hidden
            className="pointer-events-none fixed left-0 top-0"
            style={{ zIndex: 'var(--z-toast)', translate: `${drag.x - 28}px ${drag.y - 34}px` }}
          >
            <div className="glass w-14 rounded-lg px-1 py-1 shadow-lg">
              <PlannedChip p={drag.p} />
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
