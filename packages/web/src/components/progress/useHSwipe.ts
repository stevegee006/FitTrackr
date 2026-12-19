'use client';

import { useRef, useState } from 'react';

/**
 * A horizontal swipe on one element (the week card): follows the finger,
 * fires `onSwipe(-1 | 1)` past the threshold. Vertical drags stay scrolls.
 * Mark the element `data-no-pager` so the Progress pager leaves it alone.
 */
export function useHSwipe(onSwipe: (dir: -1 | 1) => void, threshold = 56) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const claimed = useRef(false);
  const [dx, setDx] = useState(0);

  const handlers = {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      start.current = { x: e.clientX, y: e.clientY };
      claimed.current = false;
    },
    onPointerMove: (e: React.PointerEvent) => {
      const s = start.current;
      if (!s) return;
      const mx = e.clientX - s.x;
      const my = e.clientY - s.y;
      if (!claimed.current) {
        if (Math.abs(mx) < 10) return;
        if (Math.abs(my) > Math.abs(mx)) {
          start.current = null;
          return;
        }
        claimed.current = true;
        try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* gone */ }
      }
      setDx(mx);
    },
    onPointerUp: () => {
      if (!start.current) return;
      start.current = null;
      if (claimed.current && Math.abs(dx) > threshold) onSwipe(dx < 0 ? 1 : -1);
      setDx(0);
    },
    onPointerCancel: () => {
      start.current = null;
      setDx(0);
    },
    // The click that ends a swipe must not also tap the card.
    onClickCapture: (e: React.MouseEvent) => {
      if (claimed.current) {
        e.stopPropagation();
        e.preventDefault();
        claimed.current = false;
      }
    },
  };

  return { dx, handlers };
}
