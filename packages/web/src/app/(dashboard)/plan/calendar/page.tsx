import { Suspense } from 'react';
import CalendarView from '@/components/plan/CalendarView';

export default function PlanCalendarPage() {
  // CalendarView reads ?mode= (useSearchParams), which needs a boundary.
  return (
    <Suspense>
      <CalendarView />
    </Suspense>
  );
}
