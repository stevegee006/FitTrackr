import { PageHeader, SegmentedNav } from '@/components/layout/PageHeader';

/**
 * Progress: everything about how training is going, in one tab. Recap, PRs,
 * streaks and the coach already existed — scattered across Trends, Profile,
 * a small link on Today and an unlabelled icon on the program card.
 */
export default function ProgressLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <PageHeader title="Progress" />
      <SegmentedNav
        ariaLabel="Progress views"
        items={[
          { href: '/progress', label: 'Overview', exact: true },
          { href: '/progress/recap', label: 'Recap' },
          { href: '/progress/lifts', label: 'Lifts' },
          { href: '/progress/body', label: 'Body' },
          { href: '/progress/awards', label: 'Awards' },
          { href: '/progress/coach', label: 'Coach' },
        ]}
      />
      {children}
    </>
  );
}
