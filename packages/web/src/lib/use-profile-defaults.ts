'use client';

import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';
import type { UserProfile } from '@fittrackr/shared';

/** Spread N training days across the week, Monday = 1. */
export function defaultDays(n: number): number[] {
  const spreads: Record<number, number[]> = {
    1: [1], 2: [1, 4], 3: [1, 3, 5], 4: [1, 2, 4, 5], 5: [1, 2, 3, 5, 6], 6: [1, 2, 3, 4, 5, 6], 7: [1, 2, 3, 4, 5, 6, 7],
  };
  return spreads[Math.min(7, Math.max(1, n))];
}

/**
 * The profile's goal and days per week, for prefilling a generator.
 *
 * Profile is the single source (spec 1.4). These forms used to default to
 * "4 days, Mon/Wed/Fri/Sat" whatever the athlete had set — three places
 * asking the same question with three different answers. `apply` runs once,
 * when the profile first arrives, so it never overwrites an edit in the form.
 */
export function useProfileDefaults(apply: (d: { goal: string | null; days: number | null }) => void) {
  const { data } = useQuery({
    queryKey: ['profile'],
    queryFn: () => apiFetch<{ data: UserProfile }>('/users/me/profile'),
  });
  const done = useRef(false);
  const p = data?.data;
  useEffect(() => {
    if (done.current || !p) return;
    done.current = true;
    apply({ goal: p.goal ?? null, days: p.weeklyFrequency ?? null });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p]);
  return { goal: p?.goal ?? null, days: p?.weeklyFrequency ?? null };
}
