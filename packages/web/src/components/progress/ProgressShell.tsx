'use client';

import { useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { PageHeader } from '@/components/layout/PageHeader';
import { Sheet } from '@/components/ui/Sheet';
import { AwardsTab } from '@/components/awards/AwardsTab';
import { useUnits } from '@/lib/use-units';
import { StreakChip } from './SummaryCards';

const SEGMENTS = [
  { href: '/progress', label: 'Summary' },
  { href: '/progress/lifts', label: 'Lifts' },
  { href: '/progress/body', label: 'Body' },
];

/** Deep-link routes that are no longer segments: a title and a way back. */
const STANDALONE: Record<string, string> = {
  '/progress/recap': 'Weekly recap',
  '/progress/awards': 'Awards',
  '/progress/coach': 'Coach',
};

const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Progress: three segments — Summary · Lifts · Body (Round 2, D.1) — with no
 * second bar under them. The segment content is a pager: drag sideways and it
 * follows the finger (and so does the indicator); let go past a quarter of the
 * width, or with a flick, and it moves to the next or previous segment.
 *
 * Anything that swipes on its own (the week card, the PR strip) carries
 * `data-no-pager`. Sheets are portalled out of this DOM subtree, so a swipe
 * in a sheet never reaches here either — React bubbles portal events through
 * the component tree, which is why the check is on the DOM, not the tree.
 */
export function ProgressShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { isImperial } = useUnits();
  const [awards, setAwards] = useState(false);

  const index = SEGMENTS.findIndex((s) => s.href === pathname);
  const pagerRef = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number; t: number } | null>(null);
  const claimed = useRef(false);
  const [dx, setDx] = useState(0);

  const standalone = STANDALONE[pathname];
  if (index < 0) {
    return (
      <>
        <PageHeader title={standalone ?? 'Progress'} back="/progress" />
        {children}
      </>
    );
  }

  const width = () => pagerRef.current?.offsetWidth || 360;

  const onPointerDown = (e: React.PointerEvent) => {
    const target = e.target as HTMLElement;
    // Same rules as Plan's SegmentPager: touch and pen only (a mouse drag is
    // text selection), and never over something that swipes on its own.
    if (e.button !== 0 || e.pointerType === 'mouse' || !pagerRef.current?.contains(target)) return;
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
        start.current = null; // a scroll
        return;
      }
      claimed.current = true;
      try { pagerRef.current?.setPointerCapture(e.pointerId); } catch { /* gone */ }
    }
    // Rubber-band at the ends: there is nothing before Summary or after Body.
    const atEdge = (mx > 0 && index === 0) || (mx < 0 && index === SEGMENTS.length - 1);
    setDx(atEdge ? mx / 4 : mx);
  };
  const onPointerUp = () => {
    const s = start.current;
    start.current = null;
    if (!s || !claimed.current) return;
    const w = width();
    const velocity = Math.abs(dx) / Math.max(1, performance.now() - s.t); // px per ms
    const dir = dx < 0 ? 1 : -1;
    const next = index + dir;
    if ((Math.abs(dx) > w * 0.25 || (velocity > 0.5 && Math.abs(dx) > 40)) && next >= 0 && next < SEGMENTS.length) {
      router.push(SEGMENTS[next].href);
    }
    setDx(0);
  };
  const onClickCapture = (e: React.MouseEvent) => {
    if (claimed.current) {
      e.stopPropagation();
      e.preventDefault();
      claimed.current = false;
    }
  };

  // The indicator moves with the drag, a fraction of a segment per width.
  const offset = Math.max(-1, Math.min(1, -dx / width()));
  const indicatorPos = Math.max(0, Math.min(SEGMENTS.length - 1, index + offset));
  const animate = !dx && !reducedMotion();

  return (
    <>
      <PageHeader title="Progress" actions={<StreakChip onOpen={() => setAwards(true)} />} />

      <nav aria-label="Progress views" className="glass relative mb-5 flex rounded-full p-1">
        <span
          aria-hidden
          className="absolute inset-y-1 left-1 rounded-full bg-white shadow-sm dark:bg-white/15"
          style={{
            width: `calc((100% - 0.5rem) / ${SEGMENTS.length})`,
            transform: `translateX(${indicatorPos * 100}%)`,
            transition: animate ? 'transform 260ms var(--ease-out-soft)' : 'none',
          }}
        />
        {SEGMENTS.map((s, i) => (
          <Link
            key={s.href}
            href={s.href}
            aria-current={i === index ? 'page' : undefined}
            className={
              'relative z-[1] flex-1 rounded-full px-3.5 py-1.5 text-center text-sm font-semibold transition-colors ' +
              (i === index ? 'text-gray-900 dark:text-white' : 'text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-100')
            }
          >
            {s.label}
          </Link>
        ))}
      </nav>

      <div
        ref={pagerRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => { start.current = null; setDx(0); }}
        onClickCapture={onClickCapture}
        style={{
          touchAction: 'pan-y',
          transform: dx ? `translateX(${dx}px)` : undefined,
          opacity: dx ? 1 - Math.min(0.35, Math.abs(dx) / width()) : undefined,
          transition: animate ? 'transform 220ms var(--ease-out-soft), opacity 220ms' : 'none',
        }}
      >
        {children}
      </div>

      <Sheet open={awards} onClose={() => setAwards(false)} title="Awards" detents={['full']}>
        <AwardsTab isImperial={isImperial} />
      </Sheet>
    </>
  );
}
