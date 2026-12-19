'use client';

import { PageHeader } from '@/components/layout/PageHeader';
import { PhotosTab } from '@/components/me/MeSections';

export default function Page() {
  return (
    <div className="space-y-5">
      <PageHeader title="Progress photos" back="/profile" />
      <PhotosTab />
    </div>
  );
}
