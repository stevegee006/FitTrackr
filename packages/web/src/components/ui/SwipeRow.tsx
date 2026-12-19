'use client';

import { haptic } from '@/lib/native';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface SwipeAction {
  label: string;
  icon?: ReactNode;
  onClick: () => void;
  tone?: 'destructive' | 'done' | 'accent' | 'neutral';
}

interface Props {
  children: ReactNode;
  /** Swipe right past the threshold: one action, committed on release. */
  right?: SwipeAction;
  /**
   * Swipe left: past 72px the row stays open showing these; past 60% of the
   * row the LAST one commits (put the destructive one last).
   */
  left?: SwipeAction[];
  className?: string;
  disabled?: boolean;
}

const REVEAL = 72;
const ACTION_W = 76;

const TONE: Record<NonNullable<SwipeAction['tone']>, string> = {
  destructive: 'bg-rose-500 text-white',
  done: 'bg-emerald-500 text-white dark:bg-emerald-400 dark:text-gray-950',
  accent: 'bg-indigo-500 text-white',
  neutral: 'bg-gray-500 text-white dark:bg-gray-600',
};

function buzz() {
  haptic();
}

/**
 * Swipe a list row (Round 2, Phase C). Rules from the spec:
 *
 * - reveal at 72px, full-swipe commit at 60% of the row, rubber-band past it;
 * - every swipe has a visible tap equivalent ELSEWHERE in the row — this
 *   component only adds a faster path, never the only one;
 * - no swipe while an input inside the row has focus (you are typing a
 *   weight, not deleting the set);
 * - vertical drags are left to the page: the row only claims the gesture once
 *   it is clearly horizontal, and `touch-action: pan-y` keeps scrolling native.
 */
export function SwipeRow({ children, right, left = [], className, disabled }: Props) {
  const rowRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const rightRef = useRef<HTMLDivElement>(null);
  const leftRef = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number; base: number } | null>(null);
  const claimed = useRef(false);
  // The offset lives in a ref and is written straight to the DOM in a rAF —
  // no React render per pointer move (Round 4, J.3). React state only changes
  // when something visible to React changes: which side is showing, whether
  // a full swipe is armed, whether the row rests open.
  const dxRef = useRef(0);
  const rafRef = useRef(0);
  const [side, setSide] = useState<-1 | 0 | 1>(0);
  const [armed, setArmed] = useState(false);
  const [restOpen, setRestOpen] = useState(false);
  const openW = left.length * ACTION_W;

  const width = () => rowRef.current?.offsetWidth ?? 320;

  const setDx = (v: number, animate = true) => {
    dxRef.current = v;
    const w = width();
    const nextSide = v > 0 ? 1 : v < 0 ? -1 : 0;
    const nextArmed = v > 0 ? !!right && v > Math.max(REVEAL, w * 0.3) : v < 0 ? left.length > 0 && v < -w * 0.6 : false;
    setSide((p) => (p === nextSide ? p : nextSide));
    setArmed((p) => (p === nextArmed ? p : nextArmed));
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      const t = trackRef.current;
      if (t) {
        t.style.transition = animate ? 'transform var(--dur-ui) var(--ease-ios)' : 'none';
        t.style.transform = v ? `translateX(${v}px)` : '';
      }
      if (rightRef.current) rightRef.current.style.width = `${Math.max(v, 0)}px`;
      if (leftRef.current) leftRef.current.style.width = `${Math.max(-v, 0)}px`;
    });
  };

  // Close an open row when the user taps anywhere else.
  useEffect(() => {
    if (!restOpen) return;
    const onDown = (e: PointerEvent) => {
      if (!rowRef.current?.contains(e.target as Node)) {
        setDx(0);
        setRestOpen(false);
      }
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restOpen]);

  const onPointerDown = (e: React.PointerEvent) => {
    if (disabled || e.button !== 0) return;
    const active = document.activeElement;
    if (active && rowRef.current?.contains(active) && active.matches('input, textarea, select')) return;
    start.current = { x: e.clientX, y: e.clientY, base: dxRef.current };
    claimed.current = false;
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const s = start.current;
    if (!s) return;
    const mx = e.clientX - s.x;
    const my = e.clientY - s.y;
    if (!claimed.current) {
      if (Math.abs(mx) < 10) return;
      if (Math.abs(my) > Math.abs(mx)) {
        start.current = null; // a scroll, not a swipe
        return;
      }
      claimed.current = true;
      // A drag that began on a field focused it; a swipe is not typing.
      const active = document.activeElement as HTMLElement | null;
      if (active && rowRef.current?.contains(active)) active.blur();
      try { (e.currentTarget as Element).setPointerCapture?.(e.pointerId); } catch { /* pointer already gone */ }
    }
    let next = s.base + mx;
    if (next > 0 && !right) next = 0;
    if (next < 0 && left.length === 0) next = 0;
    // Rubber-band past 60% either way.
    const limit = width() * 0.6;
    if (Math.abs(next) > limit) next = Math.sign(next) * (limit + (Math.abs(next) - limit) / 4);
    setDx(next, false);
  };

  const finish = () => {
    if (!start.current) return;
    start.current = null;
    if (!claimed.current) return;
    const w = width();
    const dx = dxRef.current;
    if (dx > Math.max(REVEAL, w * 0.3) && right) {
      buzz();
      right.onClick();
      setDx(0);
      setRestOpen(false);
    } else if (dx < -w * 0.6 && left.length > 0) {
      buzz();
      left[left.length - 1].onClick();
      setDx(0);
      setRestOpen(false);
    } else if (dx < -REVEAL && left.length > 0) {
      setDx(-openW);
      setRestOpen(true);
    } else {
      setDx(0);
      setRestOpen(false);
    }
  };

  // A click that ends a drag must not also tap whatever is under the finger.
  const onClickCapture = (e: React.MouseEvent) => {
    if (claimed.current) {
      e.stopPropagation();
      e.preventDefault();
      claimed.current = false;
    }
  };

  return (
    <div ref={rowRef} data-swipe-row className={cn('relative overflow-hidden', className)}>
      {/* Behind the row: the right action on the left edge, left actions on the right. */}
      {right && (
        <div
          ref={rightRef}
          aria-hidden
          className={cn('absolute inset-y-0 left-0 flex items-center gap-2 overflow-hidden px-4 text-sm font-semibold', TONE[right.tone ?? 'done'])}
          style={{ width: 0, opacity: side === 1 && armed ? 1 : 0.75, visibility: side === 1 ? undefined : 'hidden' }}
        >
          {right.icon}
          <span className="truncate">{right.label}</span>
        </div>
      )}
      {left.length > 0 && (
        <div ref={leftRef} className="absolute inset-y-0 right-0 flex overflow-hidden" style={{ width: 0, visibility: side === -1 ? undefined : 'hidden' }}>
          {left.map((a, i) => (
            <button
              key={a.label}
              type="button"
              // Hidden from assistive tech: each action has a visible button
              // elsewhere in the row. These are a gesture shortcut only.
              tabIndex={-1}
              aria-hidden
              onClick={() => {
                setDx(0);
                setRestOpen(false);
                a.onClick();
              }}
              className={cn(
                'flex flex-1 flex-col items-center justify-center gap-0.5 text-xs font-semibold',
                TONE[a.tone ?? 'neutral'],
                side === -1 && armed && i < left.length - 1 && 'hidden',
              )}
            >
              {a.icon}
              {a.label}
            </button>
          ))}
        </div>
      )}
      <div
        ref={trackRef}
        data-swipe-track
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={finish}
        onPointerCancel={finish}
        onClickCapture={onClickCapture}
        className="relative bg-inherit"
        style={{ touchAction: 'pan-y' }}
      >
        {children}
      </div>
    </div>
  );
}
