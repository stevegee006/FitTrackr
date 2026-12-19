'use client';

import { parseDateLocal } from '@/lib/utils';

export interface Point {
  /** YYYY-MM-DD */
  date: string;
  value: number;
}

const shortDate = (d: string) => parseDateLocal(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

/** A smooth path through points in a 0–100 box. */
function smoothPath(pts: Array<{ x: number; y: number }>): string {
  if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y} L ${pts[0].x + 0.01} ${pts[0].y}`;
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(i - 1, 0)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(i + 2, pts.length - 1)];
    d += ` C ${p1.x + (p2.x - p0.x) / 6} ${p1.y + (p2.y - p0.y) / 6}, ${p2.x - (p3.x - p1.x) / 6} ${p2.y - (p3.y - p1.y) / 6}, ${p2.x} ${p2.y}`;
  }
  return d;
}

/**
 * A trend line with its dates and range labelled in real 12px HTML text —
 * SVG text inside a scaled viewBox rendered at 9px, under the 12px floor
 * (D.3). Points are placed by DATE, not by index, so a gap in logging reads
 * as a gap.
 *
 * The y-range is padded around the data rather than starting at zero: for a
 * body weight, zero would flatten every change into a straight line. What
 * misled on the exercise chart was BARS that started at 150 — bar height
 * implies size; a line only implies direction, and the axis is labelled.
 */
export function TrendLine({
  data,
  color = 'var(--color-accent)',
  height = 120,
  format = (v) => String(Math.round(v * 10) / 10),
  ariaLabel,
}: {
  data: Point[];
  color?: string;
  height?: number;
  format?: (v: number) => string;
  ariaLabel: string;
}) {
  if (data.length === 0) {
    return <p className="py-8 text-center text-sm text-gray-500 dark:text-gray-400">No data in this range</p>;
  }
  const values = data.map((d) => d.value);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const pad = (hi - lo) * 0.15 || Math.max(1, hi * 0.02);
  const min = lo - pad;
  const max = hi + pad;
  const t0 = parseDateLocal(data[0].date).getTime();
  const t1 = parseDateLocal(data[data.length - 1].date).getTime();
  const span = t1 - t0;
  const pts = data.map((d) => ({
    x: span === 0 ? 50 : ((parseDateLocal(d.date).getTime() - t0) / span) * 100,
    y: 100 - ((d.value - min) / (max - min)) * 100,
    ...d,
  }));
  const path = smoothPath(pts);
  const area = `${path} L ${pts[pts.length - 1].x} 100 L ${pts[0].x} 100 Z`;
  const gradId = `tl-${ariaLabel.replace(/\W/g, '')}`;
  const mid = data.length >= 3 ? data[Math.floor(data.length / 2)] : null;

  return (
    <figure role="img" aria-label={ariaLabel} className="select-none">
      <div className="flex gap-2">
        <div className="flex shrink-0 flex-col justify-between py-0.5 text-right text-xs tabular-nums text-gray-500 dark:text-gray-400" style={{ height }}>
          <span>{format(hi)}</span>
          <span>{format(lo)}</span>
        </div>
        <div className="relative min-w-0 flex-1" style={{ height }}>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden>
            <defs>
              <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={color} stopOpacity="0.22" />
                <stop offset="100%" stopColor={color} stopOpacity="0" />
              </linearGradient>
            </defs>
            <path d={area} fill={`url(#${gradId})`} />
            <path d={path} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {pts.length <= 40 &&
            pts.map((p, i) => (
              <span
                key={`${p.date}-${i}`}
                title={`${shortDate(p.date)}: ${format(p.value)}`}
                className="absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2"
                style={{ left: `${p.x}%`, top: `${p.y}%`, borderColor: color, background: 'var(--surface)' }}
              />
            ))}
        </div>
      </div>
      <figcaption className="mt-1.5 flex justify-between pl-10 text-xs text-gray-500 dark:text-gray-400">
        <span>{shortDate(data[0].date)}</span>
        {mid && <span>{shortDate(mid.date)}</span>}
        {data.length > 1 && <span>{shortDate(data[data.length - 1].date)}</span>}
      </figcaption>
    </figure>
  );
}

/** A row-sized trend: no axes, just the shape of the last few sessions. */
export function Sparkline({ values, color = 'currentColor', width = 64, height = 22 }: { values: number[]; color?: string; width?: number; height?: number }) {
  if (values.length < 2) return <span aria-hidden style={{ width, height }} className="inline-block" />;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const range = hi - lo || 1;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * 100},${hi === lo ? 50 : 92 - ((v - lo) / range) * 84}`);
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" width={width} height={height} className="shrink-0 overflow-visible" aria-hidden>
      <polyline points={pts.join(' ')} fill="none" stroke={color} strokeWidth="1.75" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
