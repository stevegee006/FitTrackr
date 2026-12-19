'use client';

import { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { Sheet } from '@/components/ui/Sheet';
import { Button } from '@/components/ui/Button';
import { useUnits } from '@/lib/use-units';
import { todayString } from '@/lib/utils';
import { MeasurementForm, useSaveMeasurement } from './MeasurementForm';

const KG_PER_LB = 0.453592;

/**
 * Today's weigh-in, in place (B.2): a peek sheet with one number and Log.
 * "More measurements" expands the SAME sheet to full with the grouped form.
 * Opened from Body and from Me — Me used to jump to Progress for this.
 * `startExpanded` opens straight on the full form (Body > Measurements).
 */
export function LogWeightSheet({ open, onClose, startExpanded = false }: { open: boolean; onClose: () => void; startExpanded?: boolean }) {
  const { isImperial } = useUnits();
  const [value, setValue] = useState('');
  const [expanded, setExpanded] = useState(startExpanded);
  const save = useSaveMeasurement(onClose, 'Weight logged');

  // Each opening starts fresh (reset on close too, so the sheet's detent is
  // back at peek before it next opens).
  useEffect(() => {
    setValue('');
    setExpanded(startExpanded);
  }, [open, startExpanded]);

  const n = parseFloat(value);
  const valid = Number.isFinite(n) && n > 0 && n < 1000;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      detents={['peek', 'full']}
      initial={expanded ? 'full' : 'peek'}
      title={expanded ? 'New measurement' : 'Log weight'}
      description={expanded ? undefined : 'Today'}
      onBack={expanded && !startExpanded ? () => setExpanded(false) : undefined}
    >
      {expanded ? (
        <MeasurementForm initialWeight={value} onSaved={onClose} />
      ) : (
        <div className="space-y-4">
          <form
            className="flex items-center gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!valid) return;
              const kg = isImperial ? n * KG_PER_LB : n;
              save.mutate({ measuredAt: todayString(), weightKg: Math.round(kg * 100) / 100 });
            }}
          >
            <label className="relative min-w-0 flex-1">
              <span className="sr-only">Weight in {isImperial ? 'pounds' : 'kilograms'}</span>
              <input
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder="0"
                className="block w-full rounded-2xl border border-gray-300 bg-white py-3 pl-4 pr-12 text-right text-3xl font-bold tabular-nums dark:border-white/10 dark:bg-white/[0.06]"
              />
              <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-base font-semibold text-gray-500">
                {isImperial ? 'lb' : 'kg'}
              </span>
            </label>
            <Button type="submit" size="lg" disabled={!valid} isLoading={save.isPending}>
              Log
            </Button>
          </form>
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="surface flex w-full items-center justify-between rounded-[18px] px-4 py-3 text-left text-[15px]"
          >
            <span>
              More measurements
              <span className="block text-xs text-gray-500 dark:text-gray-400">Body fat, lean mass, tape</span>
            </span>
            <ChevronRight className="h-4 w-4 text-gray-400" aria-hidden />
          </button>
        </div>
      )}
    </Sheet>
  );
}
