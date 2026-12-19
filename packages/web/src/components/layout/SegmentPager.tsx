'use client';

import { haptic } from '@/lib/native';
import { useRef, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';

/**
 * Swipe sideways between a tab's segments (Round 2, C) — used by Plan
 * (Schedule · Program · Targets). The content follows the finger; past a
 * quarter of the width, or a quick flick, it goes to the neighbour.
 *
 * Leaves alone anything that swipes on its own: swipe rows, the calendar
 * grid, horizontal scrollers — mark them `data-no-pager` (swipe rows carry
 * `data-swipe-row`). Vertical drags stay scrolls.
 */
export function SegmentPager({ hrefs, children }: { hrefs: string[]; children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const ref = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number; t: number } | null>(null);
  const claimed = useRef(false);
  const dxRef = useRef(0);
  const [dx, setDx] = useState(0);
  const index = hrefs.indexOf(pathname);

  const set = (v: number) => {
    dxRef.current = v;
    setDx(v);
  };

  if (index < 0) return <>{children}</>;

  const onPointerDown = (e: React.PointerEvent) => {
    const target = e.target as HTMLElement;
    if (e.button !== 0 || e.pointerType === 'mouse' || !ref.current?.contains(target)) return;
    if (target.closest('[data-no-pager], [data-swipe-row], input, textarea, select, [role="slider"], .overflow-x-auto')) return;
    start.current = { x: e.clientX, y: e.clientY, t: performance.now() };
    claimed.current = false;
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const s = start.current;
    if (!s) return;
    const mx = e.clientX - s.x;
    const my = e.clientY - s.y;
    if (!claimed.current) {
      if (Math.abs(mx) < 12) return;
      if (Math.abs(my) > Math.abs(mx) * 0.8) {
        start.current = null;
        return;
      }
      claimed.current = true;
    }
    // Resist at the ends: there is nothing past the first or last segment.
    const atEdge = (mx > 0 && index === 0) || (mx < 0 && index === hrefs.length - 1);
    set(atEdge ? mx / 4 : mx);
  };
  const onPointerUp = () => {
    const s = start.current;
    start.current = null;
    if (!s || !claimed.current) return set(0);
    const d = dxRef.current;
    const w = ref.current?.offsetWidth || 360;
    const fast = Math.abs(d) / Math.max(1, performance.now() - s.t) > 0.5;
    const dir = Math.abs(d) > w * 0.25 || (fast && Math.abs(d) > 40) ? (d < 0 ? 1 : -1) : 0;
    const next = index + dir;
    set(0);
    if (dir !== 0 && next >= 0 && next < hrefs.length) {
      haptic();
      router.replace(hrefs[next]);
    }
  };

  return (
    <div
      ref={ref}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => { start.current = null; set(0); }}
      onClickCapture={(e) => {
        if (claimed.current) {
          e.stopPropagation();
          e.preventDefault();
          claimed.current = false;
        }
      }}
      style={{
        touchAction: 'pan-y',
        translate: dx ? `${dx}px 0` : undefined,
        transition: dx ? 'none' : 'translate 220ms cubic-bezier(.2,.8,.3,1)',
      }}
    >
      {children}
    </div>
  );
}
