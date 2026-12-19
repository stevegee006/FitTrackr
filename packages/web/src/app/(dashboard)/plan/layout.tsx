import { PlanHeader } from '@/components/plan/PlanHeader';
import { SegmentPager } from '@/components/layout/SegmentPager';

/** Plan: the program, the calendar and the weekly targets — one tab. */
export default function PlanLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <PlanHeader />
      <SegmentPager hrefs={['/plan', '/plan/calendar', '/plan/goals']}>{children}</SegmentPager>
    </>
  );
}
