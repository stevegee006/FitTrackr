'use client';

import { PersonalRecordsTab } from '@/components/progress/PersonalRecords';
import { useUnits } from '@/lib/use-units';

export default function ProgressLiftsPage() {
  const { isImperial } = useUnits();
  return <PersonalRecordsTab isImperial={isImperial} />;
}
