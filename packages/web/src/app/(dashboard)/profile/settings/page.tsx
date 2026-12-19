'use client';

import { PageHeader } from '@/components/layout/PageHeader';
import { SettingsTab } from '@/components/me/MeSections';

export default function Page() {
  return (
    <div className="space-y-5">
      <PageHeader title="Settings" back="/profile" />
      <SettingsTab />
    </div>
  );
}
