'use client';

import { useEffect } from 'react';

/**
 * Attributes on <html> that the motion CSS keys off (Round 4, J.3):
 *
 * - `data-ios`: WebKit on iPhone/iPad (incl. the Capacitor shell and the PWA).
 *   Smaller blur radius, no page scale behind sheets.
 * - `data-scrolling`: set while the page scrolls, cleared 150ms after.
 * - `data-hidden`: the tab is in the background.
 *
 * The last two pause the opt-in ambient crossfade. Listeners are passive.
 */
export function MotionState() {
  useEffect(() => {
    const root = document.documentElement;
    const ua = navigator.userAgent;
    const ios = /iP(hone|ad|od)/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    if (ios) root.dataset.ios = '';

    let t: number | undefined;
    const onScroll = () => {
      if (!('scrolling' in root.dataset)) root.dataset.scrolling = '';
      window.clearTimeout(t);
      t = window.setTimeout(() => delete root.dataset.scrolling, 150);
    };
    const onVis = () => {
      if (document.hidden) root.dataset.hidden = '';
      else delete root.dataset.hidden;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('visibilitychange', onVis);
      window.clearTimeout(t);
    };
  }, []);
  return null;
}
