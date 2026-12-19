'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';
import { todayString } from '@/lib/utils';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Card } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { Trash2 } from 'lucide-react';
import type { BodyMeasurement } from '@fittrackr/shared';

// Conversion helpers
const CM_PER_INCH = 2.54;
const KG_PER_LB = 0.453592;
const LB_PER_KG = 2.20462;
const IN_PER_CM = 1 / CM_PER_INCH;

function kgToLbs(kg: number): number {
  return Math.round(kg * LB_PER_KG * 10) / 10;
}

function lbsToKg(lbs: number): number {
  return Math.round(lbs * KG_PER_LB * 100) / 100;
}

// ─── Measurements Tab ─────────────────────────────────────────

const MEASUREMENT_FIELDS = [
  { key: 'waist', label: 'Waist' },
  { key: 'hip', label: 'Hip' },
  { key: 'abdomen', label: 'Abdomen' },
  { key: 'chest', label: 'Chest' },
  { key: 'thighR', label: 'Thigh (R)' },
  { key: 'thighL', label: 'Thigh (L)' },
  { key: 'bicepR', label: 'Bicep (R)' },
  { key: 'bicepL', label: 'Bicep (L)' },
  { key: 'neck', label: 'Neck' },
  { key: 'calfR', label: 'Calf (R)' },
  { key: 'calfL', label: 'Calf (L)' },
  { key: 'shoulder', label: 'Shoulder' },
] as const;

// Fields that aren't length-based (need different unit handling)
const EXTRA_FIELDS = [
  { key: 'weightKg', label: 'Weight', unitMetric: 'kg', unitImperial: 'lbs' },
  { key: 'bodyFatPct', label: 'Body Fat', unit: '%' },
  { key: 'leanMassKg', label: 'Lean Mass', unitMetric: 'kg', unitImperial: 'lbs' },
] as const;

export function MeasurementsTab() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);

  const { data: settingsData } = useQuery({
    queryKey: ['settings'],
    queryFn: () => apiFetch<{ data: { preferredUnits: string } }>('/users/me/settings'),
  });

  const isImperial = settingsData?.data?.preferredUnits === 'IMPERIAL';
  const unitLabel = isImperial ? 'in' : 'cm';

  const { data, isLoading } = useQuery({
    queryKey: ['measurements', page],
    queryFn: () =>
      apiFetch<{ data: BodyMeasurement[]; meta: { page: number; totalPages: number } }>(
        `/measurements?page=${page}&limit=10`,
      ),
  });

  const [measuredAt, setMeasuredAt] = useState(todayString());
  const [notes, setNotes] = useState('');
  const allFieldKeys = [...MEASUREMENT_FIELDS.map(f => f.key), ...EXTRA_FIELDS.map(f => f.key)];
  const emptyFields = () => Object.fromEntries(allFieldKeys.map((k) => [k, '']));
  const [fields, setFields] = useState<Record<string, string>>(emptyFields);

  const createMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      apiFetch('/measurements', { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['measurements'] });
      queryClient.invalidateQueries({ queryKey: ['profile'] });
      setFields(emptyFields());
      setNotes('');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/measurements/${id}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['measurements'] }),
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const body: Record<string, unknown> = { measuredAt };
    if (notes.trim()) body.notes = notes.trim();

    // Length-based fields: convert inches → cm when imperial
    for (const { key } of MEASUREMENT_FIELDS) {
      const val = fields[key];
      if (val) {
        const num = parseFloat(val);
        body[key] = isImperial ? Math.round(num * CM_PER_INCH * 100) / 100 : num;
      }
    }

    // Weight: convert lbs → kg when imperial
    if (fields.weightKg) {
      const num = parseFloat(fields.weightKg);
      body.weightKg = isImperial ? lbsToKg(num) : num;
    }

    // Body fat % — no conversion needed
    if (fields.bodyFatPct) body.bodyFatPct = parseFloat(fields.bodyFatPct);

    // Lean mass: convert lbs → kg when imperial
    if (fields.leanMassKg) {
      const num = parseFloat(fields.leanMassKg);
      body.leanMassKg = isImperial ? lbsToKg(num) : num;
    }

    createMutation.mutate(body);
  }

  // Convert cm values for display when imperial
  function displayVal(cmVal: number | null): string {
    if (cmVal == null) return '-';
    if (isImperial) return (cmVal * IN_PER_CM).toFixed(1);
    return cmVal.toFixed(1);
  }

  const measurements = data?.data ?? [];
  const latest = measurements[0];
  const totalPages = data?.meta?.totalPages ?? 1;

  // Ratios from latest measurement
  const waistToHip =
    latest?.waist && latest?.hip ? (latest.waist / latest.hip).toFixed(2) : null;
  const chestToHip =
    latest?.chest && latest?.hip ? (latest.chest / latest.hip).toFixed(2) : null;
  const waistToChest =
    latest?.waist && latest?.chest ? (latest.waist / latest.chest).toFixed(2) : null;

  if (isLoading) {
    return <div className="flex justify-center py-12"><Spinner /></div>;
  }

  return (
    <div className="space-y-6">
      {/* Add measurement form */}
      <Card>
        <form onSubmit={handleSubmit} className="space-y-4">
          <h3 className="font-semibold">New Measurement</h3>
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Date</label>
            <input
              type="date"
              value={measuredAt}
              max={todayString()}
              onChange={(e) => setMeasuredAt(e.target.value)}
              className="block w-full rounded-lg border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 dark:bg-gray-800 dark:border-gray-600 dark:text-gray-100 appearance-none [-webkit-appearance:none] [&::-webkit-date-and-time-value]:text-left"
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            {MEASUREMENT_FIELDS.map(({ key, label }) => (
              <Input
                key={key}
                label={`${label} (${unitLabel})`}
                type="number"
                step="0.1"
                value={fields[key]}
                onChange={(e) => setFields({ ...fields, [key]: e.target.value })}
              />
            ))}
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Input
              label={`Weight (${isImperial ? 'lbs' : 'kg'})`}
              type="number"
              step="0.1"
              value={fields.weightKg}
              onChange={(e) => setFields({ ...fields, weightKg: e.target.value })}
            />
            <Input
              label="Body Fat (%)"
              type="number"
              step="0.1"
              value={fields.bodyFatPct}
              onChange={(e) => setFields({ ...fields, bodyFatPct: e.target.value })}
            />
            <Input
              label={`Lean Mass (${isImperial ? 'lbs' : 'kg'})`}
              type="number"
              step="0.1"
              value={fields.leanMassKg}
              onChange={(e) => setFields({ ...fields, leanMassKg: e.target.value })}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Notes</label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional notes..."
              rows={2}
              className="block w-full rounded-lg border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 dark:bg-gray-800 dark:border-gray-600 dark:text-gray-100"
            />
          </div>
          <Button type="submit" isLoading={createMutation.isPending} className="w-full">
            Save Measurement
          </Button>
          {createMutation.isSuccess && (
            <p className="text-sm text-indigo-600 text-center">Measurement saved!</p>
          )}
          {createMutation.isError && (
            <p className="text-sm text-red-600 text-center">
              {(createMutation.error as any)?.message || 'Failed to save measurement'}
            </p>
          )}
        </form>
      </Card>

      {/* Ratios card */}
      {(waistToHip || chestToHip || waistToChest) && (
        <Card>
          <h3 className="font-semibold mb-3">Body Ratios (latest)</h3>
          <div className="grid grid-cols-3 gap-4 text-sm">
            {waistToHip && (
              <div>
                <p className="text-gray-500 dark:text-gray-400">Waist : Hip</p>
                <p className="font-medium text-lg">{waistToHip}</p>
              </div>
            )}
            {chestToHip && (
              <div>
                <p className="text-gray-500 dark:text-gray-400">Chest : Hip</p>
                <p className="font-medium text-lg">{chestToHip}</p>
              </div>
            )}
            {waistToChest && (
              <div>
                <p className="text-gray-500 dark:text-gray-400">Waist : Chest</p>
                <p className="font-medium text-lg">{waistToChest}</p>
              </div>
            )}
          </div>
        </Card>
      )}

      {/* History */}
      {measurements.length > 0 ? (
        <Card>
          <h3 className="font-semibold mb-3">History</h3>
          <div className="space-y-3">
            {measurements.map((m) => (
              <div
                key={m.id}
                className="flex items-start justify-between rounded-lg border border-gray-200 dark:border-gray-700 p-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">
                    {new Date(m.measuredAt).toLocaleDateString()}
                  </p>
                  <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-gray-500 dark:text-gray-400">
                    {m.waist != null && <span>Waist: {displayVal(m.waist)}{unitLabel}</span>}
                    {m.hip != null && <span>Hip: {displayVal(m.hip)}{unitLabel}</span>}
                    {m.chest != null && <span>Chest: {displayVal(m.chest)}{unitLabel}</span>}
                    {m.neck != null && <span>Neck: {displayVal(m.neck)}{unitLabel}</span>}
                    {m.shoulder != null && <span>Shoulder: {displayVal(m.shoulder)}{unitLabel}</span>}
                    {m.weightKg != null && <span className="font-medium">Wt: {isImperial ? kgToLbs(m.weightKg).toFixed(1) + 'lbs' : m.weightKg.toFixed(1) + 'kg'}</span>}
                    {m.bodyFatPct != null && <span>BF: {m.bodyFatPct.toFixed(1)}%</span>}
                    {m.leanMassKg != null && <span>Lean: {isImperial ? kgToLbs(m.leanMassKg).toFixed(1) + 'lbs' : m.leanMassKg.toFixed(1) + 'kg'}</span>}
                  </div>
                  {m.notes && (
                    <p className="mt-1 text-xs text-gray-400 dark:text-gray-500 italic">{m.notes}</p>
                  )}
                </div>
                <button
                  onClick={() => deleteMutation.mutate(m.id)}
                  disabled={deleteMutation.isPending}
                  className="ml-2 p-2 text-gray-400 hover:text-red-500 transition-colors"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 mt-4">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
              >
                Prev
              </Button>
              <span className="text-sm text-gray-500 dark:text-gray-400">
                {page} / {totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
              >
                Next
              </Button>
            </div>
          )}
        </Card>
      ) : (
        <Card>
          <p className="text-sm text-gray-400 dark:text-gray-500 text-center py-4">
            No measurements recorded yet. Add your first one above!
          </p>
        </Card>
      )}
    </div>
  );
}

