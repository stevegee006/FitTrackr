'use client';

import { useEffect, useState } from 'react';
import { CalendarDays, X } from 'lucide-react';

const dismissKey = (workoutId: string) => `fittrackr:session-note-dismissed:${workoutId}`;

/**
 * The program week's note at the top of the logger (Round 3, H.2).
 *
 * "Baseline week: establish working weights…" used to appear in the preview
 * and nowhere once the session started — exactly when it matters. Full text
 * until the first set is ticked, then one line (tap to read it again), since
 * by then it has been read and the sets need the room. Dismissing is per
 * workout and remembered on this device.
 */
export function SessionNoteBanner({
  workoutId,
  note,
  programWeek,
  collapsed,
}: {
  workoutId: string;
  note: string;
  programWeek?: number | null;
  /** True once the first set is completed. */
  collapsed: boolean;
}) {
  const [dismissed, setDismissed] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    try {
      setDismissed(localStorage.getItem(dismissKey(workoutId)) === '1');
    } catch {
      /* private mode: show it */
    }
  }, [workoutId]);

  if (dismissed) return null;

  const oneLine = collapsed && !expanded;
  const prefix = programWeek != null ? `Week ${programWeek} · ` : '';

  return (
    <div className="flex items-start gap-2 rounded-2xl bg-indigo-500/10 py-2.5 pl-3 pr-1.5 text-indigo-900 dark:text-indigo-100">
      <CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-indigo-500 dark:text-indigo-300" aria-hidden />
      <button
        type="button"
        onClick={() => collapsed && setExpanded((v) => !v)}
        aria-expanded={collapsed ? expanded : undefined}
        className={`min-w-0 flex-1 text-left text-sm ${oneLine ? 'truncate' : 'whitespace-pre-wrap'} ${collapsed ? '' : 'cursor-default'}`}
      >
        <span className="font-semibold">{prefix}</span>
        {note}
      </button>
      <button
        type="button"
        aria-label="Dismiss the week note"
        onClick={() => {
          setDismissed(true);
          try {
            localStorage.setItem(dismissKey(workoutId), '1');
          } catch {
            /* fine: dismissed for this visit */
          }
        }}
        className="shrink-0 rounded-full p-1.5 text-indigo-500 hover:bg-indigo-500/15 dark:text-indigo-300"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
