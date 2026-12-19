'use client';

import Link from 'next/link';
import { BookOpen } from 'lucide-react';
import { PageHeader, SegmentedNav } from '@/components/layout/PageHeader';

export function PlanHeader() {
  return (
    <>
      <PageHeader
        title="Plan"
        actions={
          <Link
            href="/exercises"
            className="glass inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold"
          >
            <BookOpen className="h-4 w-4" aria-hidden /> Library
          </Link>
        }
      />
      <SegmentedNav
        ariaLabel="Plan views"
        items={[
          { href: '/plan', label: 'Program', exact: true },
          { href: '/plan/calendar', label: 'Calendar' },
          { href: '/plan/goals', label: 'Targets' },
        ]}
      />
    </>
  );
}
