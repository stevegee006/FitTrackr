import { PlanHeader } from '@/components/plan/PlanHeader';
import { SegmentPager } from '@/components/layout/SegmentPager';

/** Plan: the schedule (default), the program and the weekly targets — one tab (Round 4, L.1). */
export default function PlanLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <PlanHeader />
      <SegmentPager hrefs={['/plan', '/plan/program', '/plan/goals']}>{children}</SegmentPager>
    </>
  );
}
