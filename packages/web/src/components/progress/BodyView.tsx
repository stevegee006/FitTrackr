'use client';

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronRight, History, LineChart, Ruler, Scale, Trash2 } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { addDays, parseDateLocal, todayString } from '@/lib/utils';
import { useUnits } from '@/lib/use-units';
import { displayWeight, weightUnit } from '@/lib/units';
import { useFeedback } from '@/providers/FeedbackProvider';
import { Sheet } from '@/components/ui/Sheet';
import { SwipeRow } from '@/components/ui/SwipeRow';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Spinner';
import { OptionChip } from '@/components/ui/OptionSheet';
import type { BodyMeasurement } from '@fittrackr/shared';
import { TrendLine, type Point } from './charts';
import { LogWeightSheet } from './LogWeightSheet';
import { invalidateBody, measuredDay, plural, useAllMeasurements } from './data';

type Range = '30d' | '90d' | '1y' | 'all';
const RANGE_OPTIONS: Array<{ value: Range; label: string }> = [
  { value: '30d', label: '30d' },
  { value: '90d', label: '90d' },
  { value: '1y', label: '1y' },
  { value: 'all', label: 'All' },
];
const RANGE_DAYS: Record<Range, number | null> = { '30d': 30, '90d': 90, '1y': 365, all: null };

const IN_PER_CM = 1 / 2.54;
const fmtDay = (d: string, year = false) =>
  parseDateLocal(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(year ? { year: 'numeric' } : {}) });

function inRange(points: Point[], range: Range) {
  const days = RANGE_DAYS[range];
  if (days == null) return points;
  const from = addDays(todayString(), -days);
  return points.filter((p) => p.date >= from);
}

/** The smallest range that still draws a line; the chip overrides it. */
function autoRange(points: Point[]): Range {
  return RANGE_OPTIONS.find((o) => inRange(points, o.value).length >= 2)?.value ?? 'all';
}

function series(ms: BodyMeasurement[], key: keyof BodyMeasurement, convert: (v: number) => number = (v) => v): Point[] {
  return ms.filter((m) => m[key] != null).map((m) => ({ date: measuredDay(m), value: convert(m[key] as number) }));
}

/**
 * Body (Round 2, D.1): one weight hero, one Log weight button, and three rows
 * that open sheets — no 18-field form inline.
 *
 * Current weight is the LATEST entry of any age. It read "—" while an August
 * entry existed, because the page only fetched the last 30 days.
 */
export function BodyView() {
  const { units, isImperial } = useUnits();
  const u = weightUnit(units);
  const { data, isLoading } = useAllMeasurements();
  const [range, setRange] = useState<Range | null>(null);
  const [sheet, setSheet] = useState<'log' | 'measure' | 'history' | 'trends' | null>(null);

  const all = data?.data ?? [];
  const weights = series(all, 'weightKg');
  const latest = weights[weights.length - 1] ?? null;

  // Change over ~30 days: against the last entry on or before 30 days before
  // the latest, else the earliest there is.
  let baseline: Point | null = null;
  if (latest) {
    const cutoff = addDays(latest.date, -30);
    baseline = [...weights].reverse().find((p) => p.date <= cutoff) ?? weights[0];
    if (baseline === latest) baseline = null;
  }
  const change = latest && baseline ? latest.value - baseline.value : null;

  const shownRange = range ?? autoRange(weights);
  const chart = inRange(weights, shownRange);
  const latestTape = [...all].reverse().find((m) => m.waist != null || m.chest != null || m.bodyFatPct != null || m.hip != null);

  return (
    <div className="space-y-4">
      {/* Hero */}
      <section className="glass rounded-[24px] p-5">
        {isLoading ? (
          <Skeleton className="h-40" />
        ) : (
          <>
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Weight</p>
                <p className="mt-1 text-4xl font-extrabold tabular-nums tracking-tight">
                  {latest ? displayWeight(latest.value, units) : '—'}
                  {latest && <span className="ml-1 text-lg font-semibold text-gray-500">{u}</span>}
                </p>
                <p className="mt-0.5 text-sm text-gray-500 dark:text-gray-400">
                  {latest
                    ? latest.date === todayString() ? 'Today' : `As of ${fmtDay(latest.date, !latest.date.startsWith(todayString().slice(0, 4)))}`
                    : 'No weigh-ins yet'}
                </p>
              </div>
              {change != null && baseline && (
                <div className="text-right">
                  <p className="text-xl font-bold tabular-nums">
                    {change > 0 ? '+' : change < 0 ? '−' : ''}
                    {displayWeight(Math.abs(change), units)} {u}
                  </p>
                  <p className="text-xs text-gray-500 dark:text-gray-400">since {fmtDay(baseline.date)}</p>
                </div>
              )}
            </div>
            {weights.length >= 2 && (
              <div className="mt-4">
                <div className="mb-2 flex justify-end">
                  <OptionChip title="Chart range" ariaLabel="Chart range" options={RANGE_OPTIONS} value={shownRange} onChange={setRange} />
                </div>
                <TrendLine
                  data={chart}
                  format={(kg) => displayWeight(kg, units)}
                  ariaLabel={`Body weight in ${u}`}
                />
              </div>
            )}
            <Button size="lg" className="mt-4 w-full" onClick={() => setSheet('log')}>
              <Scale className="h-4 w-4" aria-hidden /> Log weight
            </Button>
          </>
        )}
      </section>

      <div className="surface divide-y divide-black/5 overflow-hidden rounded-[20px] dark:divide-white/[0.06]">
        <BodyRow
          icon={<Ruler className="h-4 w-4" />}
          label="Measurements"
          detail={latestTape ? `Last taken ${fmtDay(measuredDay(latestTape))}` : 'Body fat, lean mass, tape'}
          onClick={() => setSheet('measure')}
        />
        <BodyRow
          icon={<LineChart className="h-4 w-4" />}
          label="Trends"
          detail="Body fat, lean mass and tape over time"
          onClick={() => setSheet('trends')}
        />
        <BodyRow
          icon={<History className="h-4 w-4" />}
          label="History"
          detail={all.length ? plural(all.length, 'entry', 'entries') : 'Nothing logged yet'}
          onClick={() => setSheet('history')}
        />
      </div>

      <LogWeightSheet open={sheet === 'log'} onClose={() => setSheet(null)} />
      <LogWeightSheet open={sheet === 'measure'} onClose={() => setSheet(null)} startExpanded />
      <HistorySheet open={sheet === 'history'} onClose={() => setSheet(null)} entries={all} isImperial={isImperial} />
      <TrendsSheet open={sheet === 'trends'} onClose={() => setSheet(null)} entries={all} isImperial={isImperial} />
    </div>
  );
}

function BodyRow({ icon, label, detail, onClick }: { icon: React.ReactNode; label: string; detail: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.04]">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-indigo-500/15 text-indigo-600 dark:text-indigo-300" aria-hidden>
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px]">{label}</span>
        <span className="block truncate text-xs text-gray-500 dark:text-gray-400">{detail}</span>
      </span>
      <ChevronRight className="h-4 w-4 text-gray-400" aria-hidden />
    </button>
  );
}

/** One entry as a line of text: "Weight 180 lb · Waist 34 in · BF 18%". */
function summarize(m: BodyMeasurement, isImperial: boolean) {
  const units = isImperial ? 'IMPERIAL' : 'METRIC';
  const len = (cm: number) => `${Math.round((isImperial ? cm * IN_PER_CM : cm) * 10) / 10} ${isImperial ? 'in' : 'cm'}`;
  const parts: string[] = [];
  if (m.weightKg != null) parts.push(`${displayWeight(m.weightKg, units)} ${weightUnit(units)}`);
  if (m.bodyFatPct != null) parts.push(`BF ${Math.round(m.bodyFatPct * 10) / 10}%`);
  if (m.leanMassKg != null) parts.push(`Lean ${displayWeight(m.leanMassKg, units)} ${weightUnit(units)}`);
  const tape: Array<[keyof BodyMeasurement, string]> = [
    ['waist', 'Waist'], ['hip', 'Hip'], ['chest', 'Chest'], ['abdomen', 'Abdomen'], ['neck', 'Neck'], ['shoulder', 'Shoulders'],
    ['bicepL', 'Bicep L'], ['bicepR', 'Bicep R'], ['thighL', 'Thigh L'], ['thighR', 'Thigh R'], ['calfL', 'Calf L'], ['calfR', 'Calf R'],
  ];
  for (const [k, label] of tape) if (m[k] != null) parts.push(`${label} ${len(m[k] as number)}`);
  return parts.join(' · ');
}

/** Every entry, newest first. Swipe left (or the trash button) deletes, with Undo. */
function HistorySheet({ open, onClose, entries, isImperial }: { open: boolean; onClose: () => void; entries: BodyMeasurement[]; isImperial: boolean }) {
  const qc = useQueryClient();
  const { undoable, toast } = useFeedback();
  const rows = [...entries].reverse();

  const remove = (m: BodyMeasurement) => {
    // Out of every view at once — the hero, the chart, this list — and back
    // on Undo. The DELETE itself waits for the Undo window.
    const key = ['measurements', 'all'];
    const snapshot = qc.getQueryData<{ data: BodyMeasurement[] }>(key);
    qc.setQueryData<{ data: BodyMeasurement[] }>(key, (old) => (old ? { ...old, data: old.data.filter((x) => x.id !== m.id) } : old));
    undoable({
      message: `Entry from ${fmtDay(measuredDay(m))} deleted`,
      onCommit: async () => {
        try {
          await apiFetch(`/measurements/${m.id}`, { method: 'DELETE' });
        } catch {
          toast({ message: 'Could not delete that entry.', tone: 'error' });
        }
        invalidateBody(qc);
      },
      onUndo: () => qc.setQueryData(key, snapshot),
    });
  };

  return (
    <Sheet open={open} onClose={onClose} title="History" detents={['half', 'full']}>
      {rows.length === 0 ? (
        <p className="py-8 text-center text-sm text-gray-500 dark:text-gray-400">Nothing logged yet.</p>
      ) : (
        <div className="divide-y divide-black/5 overflow-hidden rounded-[18px] border border-black/5 dark:divide-white/[0.06] dark:border-white/[0.07]">
          {rows.map((m) => (
            <SwipeRow key={m.id} left={[{ label: 'Delete', icon: <Trash2 className="h-4 w-4" />, tone: 'destructive', onClick: () => remove(m) }]}>
              <div className="flex items-start gap-3 px-4 py-3" style={{ background: 'var(--surface)' }}>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">{fmtDay(measuredDay(m), true)}</p>
                  <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{summarize(m, isImperial) || 'No values'}</p>
                  {m.notes && <p className="mt-0.5 text-xs italic text-gray-500 dark:text-gray-400">{m.notes}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => remove(m)}
                  aria-label={`Delete entry from ${fmtDay(measuredDay(m), true)}`}
                  className="-mr-1 rounded-full p-2 text-gray-400 hover:text-rose-500"
                >
                  <Trash2 className="h-4 w-4" aria-hidden />
                </button>
              </div>
            </SwipeRow>
          ))}
        </div>
      )}
    </Sheet>
  );
}

/** Everything that is not the weight: body fat, lean mass, each tape site, ratios. */
function TrendsSheet({ open, onClose, entries, isImperial }: { open: boolean; onClose: () => void; entries: BodyMeasurement[]; isImperial: boolean }) {
  const units = isImperial ? 'IMPERIAL' : 'METRIC';
  const [range, setRange] = useState<Range>('all');
  const len = (cm: number) => (isImperial ? cm * IN_PER_CM : cm);
  const lenUnit = isImperial ? 'in' : 'cm';
  const charts: Array<{ label: string; data: Point[]; color: string; format: (v: number) => string }> = [
    { label: 'Body fat (%)', data: series(entries, 'bodyFatPct'), color: '#f59e0b', format: (v: number) => `${Math.round(v * 10) / 10}` },
    { label: `Lean mass (${weightUnit(units)})`, data: series(entries, 'leanMassKg'), color: '#06b6d4', format: (v: number) => displayWeight(v, units) },
    ...([
      ['waist', 'Waist', '#3b82f6'], ['hip', 'Hip', '#a855f7'], ['chest', 'Chest', '#ef4444'], ['abdomen', 'Abdomen', '#f97316'],
      ['neck', 'Neck', '#06b6d4'], ['shoulder', 'Shoulders', '#8b5cf6'], ['thighR', 'Thigh (R)', '#ec4899'], ['thighL', 'Thigh (L)', '#f43f5e'],
      ['bicepR', 'Bicep (R)', '#14b8a6'], ['bicepL', 'Bicep (L)', '#0d9488'], ['calfR', 'Calf (R)', '#64748b'], ['calfL', 'Calf (L)', '#475569'],
    ] as Array<[keyof BodyMeasurement, string, string]>).map(([k, label, color]) => ({
      label: `${label} (${lenUnit})`,
      data: series(entries, k, len),
      color,
      format: (v: number) => `${Math.round(v * 10) / 10}`,
    })),
  ]
    .map((c) => ({ ...c, data: inRange(c.data, range) }))
    .filter((c) => c.data.length > 0);

  const latest = [...entries].reverse();
  const pick = (k: keyof BodyMeasurement) => latest.find((m) => m[k] != null)?.[k] as number | undefined;
  const waist = pick('waist');
  const hip = pick('hip');
  const chest = pick('chest');
  const ratios = [
    waist && hip ? ['Waist : hip', (waist / hip).toFixed(2)] : null,
    chest && hip ? ['Chest : hip', (chest / hip).toFixed(2)] : null,
    waist && chest ? ['Waist : chest', (waist / chest).toFixed(2)] : null,
  ].filter(Boolean) as Array<[string, string]>;

  return (
    <Sheet open={open} onClose={onClose} title="Trends" detents={['full']}>
      <div className="space-y-3">
        <div className="flex justify-end">
          <OptionChip title="Chart range" ariaLabel="Chart range" options={RANGE_OPTIONS} value={range} onChange={setRange} />
        </div>
        {ratios.length > 0 && (
          <section className="surface grid grid-cols-3 gap-2 rounded-[20px] p-4 text-center">
            {ratios.map(([label, v]) => (
              <div key={label}>
                <p className="text-lg font-bold tabular-nums">{v}</p>
                <p className="text-xs text-gray-500 dark:text-gray-400">{label}</p>
              </div>
            ))}
          </section>
        )}
        {charts.length === 0 ? (
          <p className="py-8 text-center text-sm text-gray-500 dark:text-gray-400">
            No body fat, lean mass or tape measurements in this range.
          </p>
        ) : (
          charts.map((c) => (
            <section key={c.label} className="surface rounded-[20px] p-4">
              <div className="mb-2 flex items-baseline justify-between">
                <h3 className="text-sm font-semibold">{c.label}</h3>
                <span className="text-xs text-gray-500 dark:text-gray-400">Latest {c.format(c.data[c.data.length - 1].value)}</span>
              </div>
              <TrendLine data={c.data} color={c.color} format={c.format} height={96} ariaLabel={c.label} />
            </section>
          ))
        )}
      </div>
    </Sheet>
  );
}
