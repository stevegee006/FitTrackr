'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';
import { todayString } from '@/lib/utils';
import { useUnits } from '@/lib/use-units';
import { useFeedback } from '@/providers/FeedbackProvider';
import { Button } from '@/components/ui/Button';
import { invalidateBody } from './data';

const CM_PER_INCH = 2.54;
const KG_PER_LB = 0.453592;

type Kind = 'mass' | 'length' | 'pct';
interface Field { key: string; label: string; kind: Kind }

/**
 * The 15 fields, grouped the way you measure (B.2): the scale first, then the
 * tape from the top down. It was one 18-field grid inline on Body.
 */
export const MEASUREMENT_GROUPS: Array<{ title: string; fields: Field[] }> = [
  {
    title: 'Weight & composition',
    fields: [
      { key: 'weightKg', label: 'Weight', kind: 'mass' },
      { key: 'bodyFatPct', label: 'Body fat', kind: 'pct' },
      { key: 'leanMassKg', label: 'Lean mass', kind: 'mass' },
    ],
  },
  {
    title: 'Upper body',
    fields: [
      { key: 'neck', label: 'Neck', kind: 'length' },
      { key: 'shoulder', label: 'Shoulders', kind: 'length' },
      { key: 'chest', label: 'Chest', kind: 'length' },
      { key: 'bicepL', label: 'Bicep (L)', kind: 'length' },
      { key: 'bicepR', label: 'Bicep (R)', kind: 'length' },
    ],
  },
  {
    title: 'Lower body',
    fields: [
      { key: 'waist', label: 'Waist', kind: 'length' },
      { key: 'abdomen', label: 'Abdomen', kind: 'length' },
      { key: 'hip', label: 'Hip', kind: 'length' },
      { key: 'thighL', label: 'Thigh (L)', kind: 'length' },
      { key: 'thighR', label: 'Thigh (R)', kind: 'length' },
      { key: 'calfL', label: 'Calf (L)', kind: 'length' },
      { key: 'calfR', label: 'Calf (R)', kind: 'length' },
    ],
  },
];

const inputCls =
  'block w-full rounded-xl border border-gray-300 bg-white px-3 py-2 text-right text-[15px] tabular-nums focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 dark:border-white/10 dark:bg-white/[0.06]';

/** Save one measurement entry. Shared by the quick weight log and the full form. */
export function useSaveMeasurement(onSaved?: () => void, message = 'Measurement saved') {
  const qc = useQueryClient();
  const { toast } = useFeedback();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      apiFetch('/measurements', { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: () => {
      invalidateBody(qc);
      toast({ message, tone: 'success' });
      onSaved?.();
    },
    onError: (err) => toast({ message: err instanceof Error ? err.message : 'Could not save.', tone: 'error' }),
  });
}

/**
 * The full measurement form. `initialWeight` carries a number already typed
 * into the quick weight field across when the sheet expands.
 */
export function MeasurementForm({ initialWeight = '', onSaved }: { initialWeight?: string; onSaved?: () => void }) {
  const { isImperial } = useUnits();
  const [measuredAt, setMeasuredAt] = useState(todayString());
  const [notes, setNotes] = useState('');
  const [values, setValues] = useState<Record<string, string>>({ weightKg: initialWeight });
  const save = useSaveMeasurement(onSaved);

  const unitFor = (k: Kind) => (k === 'pct' ? '%' : k === 'mass' ? (isImperial ? 'lb' : 'kg') : isImperial ? 'in' : 'cm');
  const toMetric = (k: Kind, n: number) =>
    k === 'mass' && isImperial ? Math.round(n * KG_PER_LB * 100) / 100
      : k === 'length' && isImperial ? Math.round(n * CM_PER_INCH * 100) / 100
        : n;

  const filled = Object.values(values).some((v) => v.trim() !== '');

  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        const body: Record<string, unknown> = { measuredAt };
        if (notes.trim()) body.notes = notes.trim();
        for (const g of MEASUREMENT_GROUPS) {
          for (const f of g.fields) {
            const n = parseFloat(values[f.key] ?? '');
            if (Number.isFinite(n) && n > 0) body[f.key] = toMetric(f.kind, n);
          }
        }
        save.mutate(body);
      }}
    >
      <label className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium text-gray-700 dark:text-gray-300">Date</span>
        <input
          type="date"
          value={measuredAt}
          max={todayString()}
          onChange={(e) => setMeasuredAt(e.target.value || todayString())}
          className="rounded-xl border border-gray-300 bg-white px-3 py-2 text-[15px] dark:border-white/10 dark:bg-white/[0.06]"
        />
      </label>

      {MEASUREMENT_GROUPS.map((g) => (
        <fieldset key={g.title} className="space-y-2">
          <legend className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">{g.title}</legend>
          <div className="grid grid-cols-2 gap-x-3 gap-y-2.5">
            {g.fields.map((f) => (
              <label key={f.key} className="block">
                <span className="mb-1 block text-xs text-gray-500 dark:text-gray-400">
                  {f.label} ({unitFor(f.kind)})
                </span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="0"
                  value={values[f.key] ?? ''}
                  onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                  className={inputCls}
                />
              </label>
            ))}
          </div>
        </fieldset>
      ))}

      <label className="block">
        <span className="mb-1 block text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Notes</span>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Optional"
          rows={2}
          className="block w-full rounded-xl border border-gray-300 bg-white px-3 py-2 text-[15px] dark:border-white/10 dark:bg-white/[0.06]"
        />
      </label>

      <Button type="submit" size="lg" className="w-full" isLoading={save.isPending} disabled={!filled}>
        Save measurement
      </Button>
    </form>
  );
}
