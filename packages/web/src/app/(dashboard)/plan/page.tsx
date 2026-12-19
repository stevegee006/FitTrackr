import { Suspense } from 'react';
import CalendarView from '@/components/plan/CalendarView';

/**
 * Plan opens on Schedule (Round 4, L.1): the calendar, planned and logged
 * together. CalendarView reads ?show= (useSearchParams), which needs a
 * boundary.
 */
export default function PlanSchedulePage() {
  return (
    <Suspense>
      <CalendarView />
    </Suspense>
  );
}
