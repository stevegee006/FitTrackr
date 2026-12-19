'use client';

import type { ReactNode } from 'react';

/**
 * One row of a ••• menu sheet (Round 3, G.2): at least 52px tall, 16px text.
 * Destructive rows carry `data-destructive`; inside a `data-menu` list they
 * are moved to the TOP, above a divider — away from the thumb, so Delete is
 * never the easiest tap (globals.css).
 */
export function MenuRow({ icon, label, onClick, destructive }: {
  icon: ReactNode;
  label: ReactNode;
  onClick: () => void;
  destructive?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-destructive={destructive || undefined}
      className={`flex min-h-[52px] w-full items-center gap-3 rounded-2xl px-3 text-left text-base font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/[0.06] ${destructive ? 'text-rose-600 dark:text-alert' : ''}`}
    >
      <span className={destructive ? '' : 'text-gray-500 dark:text-gray-400'}>{icon}</span>
      {label}
    </button>
  );
}

/** The class for menu rows that are links or custom buttons. */
export const menuRowClass =
  'flex min-h-[52px] w-full items-center gap-3 rounded-2xl px-3 text-left text-base font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/[0.06]';
