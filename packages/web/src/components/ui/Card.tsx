import { cn } from '@/lib/utils';
import type { HTMLAttributes } from 'react';

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  /**
   * `solid` (default) for anything carrying data — lists, tables, set rows.
   * `glass` for hero cards and chrome only: the Up Next card, sheets. Glass
   * under dense numbers costs legibility, and used everywhere it stops
   * meaning anything.
   */
  variant?: 'solid' | 'glass';
}

export function Card({ className, children, variant = 'solid', ...props }: CardProps) {
  return (
    <div
      className={cn(
        'rounded-[20px] p-4',
        variant === 'glass'
          ? 'glass'
          : 'border border-gray-200/70 bg-white shadow-sm shadow-indigo-950/[0.03] dark:border-white/[0.07] dark:bg-gray-900 dark:shadow-black/20',
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}
