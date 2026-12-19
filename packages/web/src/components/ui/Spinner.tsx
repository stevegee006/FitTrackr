import { cn } from '@/lib/utils';

export function Spinner({ className }: { className?: string }) {
  return (
    <div
      role="status"
      aria-label="Loading"
      className={cn(
        'h-6 w-6 animate-spin rounded-full border-2 border-indigo-500 border-t-transparent',
        className,
      )}
    />
  );
}

/**
 * A placeholder shaped like the content it stands in for. Preferred over a
 * spinner for anything that loads into a known layout: the page doesn't jump
 * when the data lands, and it reads as "almost there" rather than "waiting".
 */
export function Skeleton({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return <div aria-hidden className={cn('ft-skeleton', className)} style={style} />;
}

/** A stack of card-shaped skeletons, for list pages. */
export function SkeletonList({ count = 3, height = 88 }: { count?: number; height?: number }) {
  return (
    <div role="status" aria-label="Loading" className="space-y-3">
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} style={{ height }} />
      ))}
    </div>
  );
}
