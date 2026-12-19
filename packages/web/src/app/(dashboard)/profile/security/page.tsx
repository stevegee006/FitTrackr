'use client';

import { PageHeader } from '@/components/layout/PageHeader';
import { SecurityTab } from '@/components/me/MeSections';

export default function Page() {
  return (
    <div className="space-y-5">
      <PageHeader title="Security" back="/profile" />
      <SecurityTab />
    </div>
  );
}
