'use client';

import { haptic } from '@/lib/native';
import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';

/** Tab roots: nothing to go back to. Everything else is a pushed page. */
const ROOTS = [/^\/dashboard$/, /^\/plan(\/program|\/goals)?$/, /^\/progress(\/lifts|\/body)?$/, /^\/profile$/];

/**
 * Swipe in from the left edge to go back, on pushed pages (Round 2, C).
 *
 * Starts only within 24px of the edge, only when no sheet is open, and only
 * once the finger has clearly gone sideways — a vertical scroll that happens
 * to start at the edge stays a scroll. The page follows the finger a little,
 * so the gesture reads as "back" before it commits.
 */
export function EdgeSwipeBack() {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (ROOTS.some((r) => r.test(pathname))) return;
    const main = document.querySelector('main');
    let start: { x: number; y: number } | null = null;
    let active = false;

    const reset = () => {
      if (main) {
        main.style.transition = 'translate 200ms ease';
        main.style.translate = '';
      }
      start = null;
      active = false;
    };
    const onStart = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!t || e.touches.length > 1 || t.clientX > 24) return;
      if (document.documentElement.hasAttribute('data-sheets')) return;
      // A swipe row owns its own horizontal gesture (a set row's swipe-right
      // completes the set); never let one finger do both.
      if ((e.target as Element | null)?.closest?.('[data-swipe-row]')) return;
      start = { x: t.clientX, y: t.clientY };
    };
    const onMove = (e: TouchEvent) => {
      if (!start) return;
      const t = e.touches[0];
      const dx = t.clientX - start.x;
      const dy = t.clientY - start.y;
      if (!active) {
        if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { start = null; return; }
        if (dx < 12) return;
        active = true;
      }
      if (main) {
        main.style.transition = 'none';
        main.style.translate = `${Math.min(dx, 160) * 0.5}px 0`;
      }
    };
    const onEnd = (e: TouchEvent) => {
      if (!start) return;
      const t = e.changedTouches[0];
      const dx = t ? t.clientX - start.x : 0;
      const go = active && dx > 90;
      reset();
      if (go) {
        haptic();
        router.back();
      }
    };
    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchmove', onMove, { passive: true });
    window.addEventListener('touchend', onEnd);
    window.addEventListener('touchcancel', reset);
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', reset);
      if (main) main.style.translate = '';
    };
  }, [pathname, router]);

  return null;
}
