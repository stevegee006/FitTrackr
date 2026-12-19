import { ProgressShell } from '@/components/progress/ProgressShell';

/**
 * Progress: Summary · Lifts · Body (Round 2, D.1). Recap, Awards and Coach
 * stay as routes for deep links (Today's "Recap ›") but open as sheets from
 * Summary rather than being segments of their own.
 */
export default function ProgressLayout({ children }: { children: React.ReactNode }) {
  return <ProgressShell>{children}</ProgressShell>;
}
