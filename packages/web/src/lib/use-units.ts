'use client';

import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';
import type { Units } from '@/lib/units';

/** The athlete's preferred units, from the shared ['settings'] cache. */
export function useUnits(): { units: Units; isImperial: boolean } {
  const { data } = useQuery({
    queryKey: ['settings'],
    queryFn: () => apiFetch<{ data: { preferredUnits: Units } }>('/users/me/settings'),
  });
  const units: Units = data?.data?.preferredUnits ?? 'METRIC';
  return { units, isImperial: units === 'IMPERIAL' };
}
