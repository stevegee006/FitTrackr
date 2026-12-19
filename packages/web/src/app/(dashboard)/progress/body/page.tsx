import OverviewView from '@/components/progress/OverviewView';
import { MeasurementsTab } from '@/components/progress/Measurements';
import { QuickWeightLog } from '@/components/progress/QuickWeightLog';

/**
 * Body: the trend and the log, together. Trends > Body used to say "No data"
 * with no way to add any — logging lived under Profile > Measurements.
 */
export default function ProgressBodyPage() {
  return (
    <div className="space-y-6">
      <QuickWeightLog />
      <OverviewView view="measurements" />
      <MeasurementsTab />
    </div>
  );
}
