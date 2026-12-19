import { PlanHeader } from '@/components/plan/PlanHeader';

/** Plan: the program, the calendar and the weekly targets — one tab. */
export default function PlanLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <PlanHeader />
      {children}
    </>
  );
}
