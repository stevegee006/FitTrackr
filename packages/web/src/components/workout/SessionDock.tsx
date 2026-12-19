'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Dumbbell } from 'lucide-react';
import { RestTimerModal } from '@/components/workout/RestTimerModal';
import { useRestTimer, useRestTick } from '@/providers/RestTimerProvider';

function clock(totalSeconds: number) {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * The rest countdown and the running session, on every screen.
 *
 * Mounted once in the dashboard layout so both survive navigation. Two states,
 * in priority order:
 *
 * - a rest is running → the countdown, expanded as the modal or collapsed to a
 *   pill with Skip on it;
 * - otherwise a session is open → a pill showing the workout clock, which is
 *   the "at least let me see the current session" half of this.
 *
 * The session pill is hidden on the session's OWN page, where the header
 * already shows the same clock. The rest pill is not: minimising the timer
 * there has to leave something to tap.
 */
export function SessionDock() {
  const { rest, expanded, session, expand, stop, adjust, total } = useRestTimer();
  const { remaining, done } = useRestTick();
  const pathname = usePathname();
  const [now, setNow] = useState(() => Date.now());

  // Only ticks for the session pill. The rest countdown has its own tick in
  // the provider, which runs whether or not this is mounted.
  const showSessionPill =
    !rest && session != null && pathname !== `/workouts/${session.workoutId}`;

  useEffect(() => {
    if (!showSessionPill || !session?.running) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [showSessionPill, session?.running]);

  // Swipe gestures on the docked rest bar. Kept local: the bar is one row
  // with two gestures, not a list row (SwipeRow is for those).
  const startPt = useRef<{ x: number; y: number } | null>(null);
  const [swipeDx, setSwipeDx] = useState(0);
  const swipe = {
    onPointerDown: (e: React.PointerEvent) => {
      if ((e.target as Element).closest('button[data-no-swipe]')) return;
      startPt.current = { x: e.clientX, y: e.clientY };
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (!startPt.current) return;
      const dx = e.clientX - startPt.current.x;
      if (dx < -10) setSwipeDx(Math.max(dx, -160));
    },
    onPointerUp: (e: React.PointerEvent) => {
      const s = startPt.current;
      startPt.current = null;
      setSwipeDx(0);
      if (!s) return;
      const dx = e.clientX - s.x;
      const dy = e.clientY - s.y;
      if (dx < -90 && Math.abs(dy) < 60) {
        try { navigator.vibrate?.(10); } catch { /* unsupported */ }
        stop();
      } else if (dy < -40 && Math.abs(dx) < 40) {
        expand();
      }
    },
    onPointerCancel: () => {
      startPt.current = null;
      setSwipeDx(0);
    },
  };

  if (rest && expanded) return <RestTimerModal />;

  if (rest) {
    const mins = Math.floor(remaining / 60);
    const secs = remaining % 60;
    const label = `${mins}:${String(secs).padStart(2, '0')}`;
    const progress = total > 0 ? Math.min(1, remaining / total) : 0;
    const R = 17;
    const C = 2 * Math.PI * R;

    return (
      <DockFrame>
        <div
          className="glass-chrome flex items-center gap-3 rounded-[26px] py-2 pl-2 pr-2"
          // Swipe left to Skip, up to expand (Round 2, Phase C). Both have
          // buttons: Skip on the right, and tapping the countdown expands.
          {...swipe}
          style={{ touchAction: 'pan-y', transform: swipeDx ? `translateX(${swipeDx}px)` : undefined, transition: swipeDx ? 'none' : 'transform 200ms' }}
        >
          {/* Tap the countdown to expand the full ring. */}
          <button
            type="button"
            onClick={expand}
            aria-label="Expand rest timer"
            className="flex min-w-0 flex-1 items-center gap-3 text-left"
          >
            <svg width="44" height="44" viewBox="0 0 44 44" className="shrink-0" aria-hidden>
              <g transform="rotate(-90 22 22)">
                <circle cx="22" cy="22" r={R} fill="none" strokeWidth="4" stroke="currentColor" className="text-gray-300 dark:text-white/10" />
                <circle
                  cx="22" cy="22" r={R} fill="none" strokeWidth="4" strokeLinecap="round"
                  stroke={done ? 'var(--done)' : '#8c90f7'}
                  strokeDasharray={C}
                  strokeDashoffset={C * (1 - progress)}
                  style={{ transition: 'stroke-dashoffset 250ms linear' }}
                />
              </g>
            </svg>
            <span className="min-w-0">
              <span className="block text-2xl font-extrabold leading-none tabular-nums">{done ? 'Go' : label}</span>
              <span className="mt-1 block truncate text-xs text-gray-500 dark:text-gray-400">
                {done ? 'Rest complete' : 'Rest'} · {rest.exerciseName}
                {rest.totalSets > 0 && ` set ${rest.setNumber} of ${rest.totalSets}`}
              </span>
            </span>
          </button>
          {!done && (
            <>
              <button type="button" onClick={() => adjust(-10)} aria-label="Ten seconds less"
                className="shrink-0 rounded-full bg-black/5 px-3 py-2 text-sm font-bold tabular-nums dark:bg-white/10">
                −10
              </button>
              <button type="button" onClick={() => adjust(10)} aria-label="Ten seconds more"
                className="shrink-0 rounded-full bg-black/5 px-3 py-2 text-sm font-bold tabular-nums dark:bg-white/10">
                +10
              </button>
            </>
          )}
          <button
            type="button"
            onClick={stop}
            className={`shrink-0 rounded-full px-4 py-2 text-sm font-bold text-white ${done ? 'bg-emerald-500 dark:bg-emerald-400 dark:text-gray-950' : 'bg-indigo-500 accent-glow'}`}
          >
            {done ? 'Done' : 'Skip'}
          </button>
        </div>
      </DockFrame>
    );
  }

  if (!showSessionPill || !session) return null;

  const elapsed = session.running
    ? Math.max(0, Math.floor((now - session.anchor) / 1000))
    : Math.max(0, session.pausedElapsed);

  return (
    <DockFrame>
        <Link
          href={`/workouts/${session.workoutId}`}
          className="glass-chrome flex items-center gap-3 rounded-full px-4 py-2.5 active:scale-[0.99] transition-transform"
        >
          <span className="relative flex h-2 w-2 shrink-0">
            {session.running && (
              <span className="absolute inline-flex h-full w-full rounded-full bg-indigo-400 opacity-75 animate-ping" />
            )}
            <span className="relative inline-flex h-2 w-2 rounded-full bg-indigo-500" />
          </span>
          <Dumbbell className="h-4 w-4 shrink-0 text-indigo-500" />
          <span className="min-w-0 flex-1 truncate text-sm font-semibold">{session.name}</span>
          <span className="shrink-0 tabular-nums text-sm font-bold text-indigo-600 dark:text-indigo-400">
            {clock(elapsed)}
          </span>
          {!session.running && (
            <span className="shrink-0 text-xs font-semibold uppercase tracking-wide text-gray-400">
              Paused
            </span>
          )}
        </Link>
    </DockFrame>
  );
}

/**
 * Where the dock sits: above the floating tab bar, or at the bottom of the
 * screen in workout focus (`--dock-bottom`, globals.css). Slides away while a
 * sheet is open. The fixed element
 * carries no backdrop-filter (#56) — the glass is on the child.
 */
function DockFrame({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="ft-chrome pointer-events-none fixed inset-x-0 px-3"
      style={{ transform: 'translateZ(0)', bottom: 'var(--rest-bottom, var(--dock-bottom))', zIndex: 'var(--z-chrome)' }}
    >
      <div className="pointer-events-auto mx-auto max-w-lg">{children}</div>
    </div>
  );
}
