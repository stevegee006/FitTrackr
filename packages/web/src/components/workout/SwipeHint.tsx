'use client';

import { useEffect, useState } from 'react';
import { X } from 'lucide-react';

const KEY = 'fittrackr-swipe-hint-seen';

/** Call when the athlete has swiped a set — the hint has done its job. */
export function markSwipeHintSeen() {
  try {
    localStorage.setItem(KEY, '1');
    window.dispatchEvent(new Event(KEY));
  } catch { /* private mode */ }
}

/**
 * The one-time coach mark (Round 2, C): "Swipe right to complete". Shown in
 * an unfinished session until the first swipe or a tap on ×, then never
 * again on this device. The check and trash buttons stay, so nothing
 * depends on reading it.
 */
export function SwipeHint() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    try {
      setShow(localStorage.getItem(KEY) !== '1');
    } catch { /* private mode */ }
    const hide = () => setShow(false);
    window.addEventListener(KEY, hide);
    return () => window.removeEventListener(KEY, hide);
  }, []);
  if (!show) return null;
  return (
    <div role="note" className="flex items-center gap-2 rounded-2xl bg-indigo-500/10 px-3 py-2 text-sm text-indigo-700 dark:text-indigo-200">
      <span aria-hidden className="ft-swipe-hint inline-block">👉</span>
      <span className="min-w-0 flex-1">
        <span className="font-semibold">Swipe a set right</span> to complete it · left to delete
      </span>
      <button type="button" aria-label="Dismiss tip" onClick={markSwipeHintSeen} className="rounded-full p-1 hover:bg-black/5 dark:hover:bg-white/10">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
