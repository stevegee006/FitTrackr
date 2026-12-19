'use client';

import { SkipForward } from 'lucide-react';
import { REST_PRESETS } from '@/lib/rest';
import { Sheet } from '@/components/ui/Sheet';
import { useRestTimer, useRestTick } from '@/providers/RestTimerProvider';

/**
 * The full-screen rest countdown.
 *
 * PRESENTATION ONLY. It owns no clock and no state: the countdown, the
 * end-of-rest alert and the Apple Watch subscription all live in
 * `RestTimerProvider`, because they have to keep running when this is not on
 * screen. Minimising it must not cancel a rest, which is exactly what used to
 * happen when the timer owned its own `endAt`.
 */
export function RestTimerModal() {
  const { rest, total, adjust, choosePreset, stop, minimize } = useRestTimer();
  const { remaining, done } = useRestTick();

  if (!rest) return null;

  const mins = Math.floor(remaining / 60);
  const secs = remaining % 60;
  const label = mins > 0 ? `${mins}:${String(secs).padStart(2, '0')}` : String(secs);

  const size = 108;
  const stroke = 8;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  // Clamped: pressing −10s near the end floors `remaining` at the minimum,
  // which can briefly exceed `total` and would otherwise invert the arc.
  const progress = total > 0 ? Math.min(1, remaining / total) : 0;

  // Round 3, G.2: sized to content, the ring in the middle and every control
  // in the pinned footer — the thumb zone. Closing (×, drag down, scrim)
  // minimises: the rest keeps running in the bar. Skip is the cancel.
  return (
    <Sheet
      open
      onClose={minimize}
      title={done ? 'Rest complete' : 'Rest'}
      description={`${rest.exerciseName}${rest.totalSets > 0 ? ` · set ${rest.setNumber} of ${rest.totalSets}` : ''}`}
      footer={
        <div className="space-y-2">
          <div className="flex items-center justify-center gap-1.5">
            {REST_PRESETS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => choosePreset(s)}
                aria-pressed={total === s}
                className={`rounded-full px-3 py-1.5 text-xs transition-colors ${
                  total === s ? 'bg-indigo-500 font-semibold text-white' : 'glass text-gray-600 dark:text-gray-300'
                }`}
              >
                {s >= 120 ? `${s / 60}min` : `${s}s`}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => adjust(-10)} disabled={done}
              className="glass flex-1 rounded-2xl py-3 text-sm font-semibold disabled:opacity-40">
              −10s
            </button>
            <button type="button" onClick={stop}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-b from-indigo-400 to-indigo-600 py-3 text-sm font-semibold text-white accent-glow">
              <SkipForward className="h-4 w-4" />
              {done ? 'Done' : 'Skip'}
            </button>
            <button type="button" onClick={() => adjust(10)} disabled={done}
              className="glass flex-1 rounded-2xl py-3 text-sm font-semibold disabled:opacity-40">
              +10s
            </button>
          </div>
        </div>
      }
    >
      <div className="flex justify-center">
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="timer" aria-label={`${label} left`}>
          <g transform={`rotate(-90 ${size / 2} ${size / 2})`}>
            <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor"
              className="text-gray-200 dark:text-white/10" strokeWidth={stroke} />
            <circle
              cx={size / 2} cy={size / 2} r={r} fill="none"
              stroke={done ? 'var(--done)' : '#6e73f5'}
              strokeWidth={stroke}
              strokeDasharray={circ}
              strokeDashoffset={circ * (1 - progress)}
              strokeLinecap="round"
              style={{ transition: 'stroke-dashoffset 250ms linear' }}
            />
          </g>
          <text x={size / 2} y={size / 2} textAnchor="middle" dominantBaseline="central"
            className="fill-current font-bold text-gray-900 dark:text-white" fontSize={30}>
            {label}
          </text>
        </svg>
      </div>
    </Sheet>
  );
}
