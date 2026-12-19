'use client';

import { AwardsTab } from '@/components/awards/AwardsTab';
import { useUnits } from '@/lib/use-units';

export default function ProgressAwardsPage() {
  const { isImperial } = useUnits();
  return <AwardsTab isImperial={isImperial} />;
}
