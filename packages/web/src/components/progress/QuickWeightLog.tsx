'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';
import { useUnits } from '@/lib/use-units';
import { useFeedback } from '@/providers/FeedbackProvider';
import { todayString } from '@/lib/utils';

/**
 * One field, one button: today's weigh-in. The full measurement form (tape
 * measurements, body fat, notes) stays below for when it is wanted; a weight
 * should not need it.
 */
export function QuickWeightLog() {
  const { isImperial } = useUnits();
  const [value, setValue] = useState('');
  const queryClient = useQueryClient();
  const { toast } = useFeedback();

  const log = useMutation({
    mutationFn: (kg: number) =>
      apiFetch('/measurements', {
        method: 'POST',
        body: JSON.stringify({ measuredAt: todayString(), weightKg: Math.round(kg * 100) / 100 }),
      }),
    onSuccess: () => {
      setValue('');
      queryClient.invalidateQueries({ queryKey: ['measurements'] });
      queryClient.invalidateQueries({ queryKey: ['profile'] });
      toast({ message: 'Weight logged', tone: 'success' });
    },
    onError: () => toast({ message: 'Could not log your weight.', tone: 'error' }),
  });

  const n = parseFloat(value);
  const valid = Number.isFinite(n) && n > 0 && n < 1000;

  return (
    <form
      className="glass flex items-center gap-3 rounded-[20px] p-3 pl-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) log.mutate(isImperial ? n / 2.20462 : n);
      }}
    >
      <label htmlFor="quick-weight" className="text-[15px] font-semibold">Today&rsquo;s weight</label>
      <input
        id="quick-weight"
        type="number"
        inputMode="decimal"
        step="any"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={isImperial ? 'lb' : 'kg'}
        className="ml-auto w-24 rounded-xl border border-gray-300 bg-white px-2 py-2 text-right tabular-nums dark:border-white/10 dark:bg-white/[0.06]"
      />
      <button
        type="submit"
        disabled={!valid || log.isPending}
        className="rounded-full bg-indigo-500 px-4 py-2 text-sm font-bold text-white disabled:opacity-40"
      >
        Log
      </button>
    </form>
  );
}
