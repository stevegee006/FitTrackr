'use client';

import { cn } from '@/lib/utils';
import type { ButtonHTMLAttributes } from 'react';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /**
   * `primary` is THE accent — every primary action in the app, one colour.
   * `success` is green and means "done"; it is not a general button colour
   * (the redesign's colour rule: green only for completed/success).
   * `glass` is for secondary actions sitting on a glass surface.
   */
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'success' | 'glass';
  size?: 'sm' | 'md' | 'lg';
  isLoading?: boolean;
}

export function Button({
  variant = 'primary',
  size = 'md',
  isLoading,
  className,
  disabled,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      className={cn(
        'inline-flex items-center justify-center gap-1.5 font-semibold transition-[transform,opacity] duration-[120ms] ease-[cubic-bezier(.32,.72,0,1)] active:scale-[0.97] active:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-transparent disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100',
        {
          'bg-gradient-to-b from-indigo-400 to-indigo-600 text-on-accent accent-glow hover:from-indigo-400 hover:to-indigo-500': variant === 'primary',
          'bg-emerald-500 text-white hover:bg-emerald-600 dark:bg-emerald-400 dark:text-gray-950 dark:hover:bg-emerald-300': variant === 'success',
          'bg-gray-200 text-gray-900 hover:bg-gray-300 dark:bg-white/10 dark:text-gray-100 dark:hover:bg-white/15': variant === 'secondary',
          'border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 dark:border-white/15 dark:bg-white/[0.04] dark:text-gray-200 dark:hover:bg-white/10': variant === 'outline',
          'text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/10': variant === 'ghost',
          'bg-rose-600 text-white hover:bg-rose-700 dark:bg-rose-500 dark:hover:bg-rose-400': variant === 'danger',
          'glass text-gray-900 dark:text-gray-100': variant === 'glass',
        },
        {
          'rounded-xl px-3 py-1.5 text-sm': size === 'sm',
          'rounded-[14px] px-4 py-2.5 text-sm': size === 'md',
          'rounded-2xl px-6 py-3.5 text-base': size === 'lg',
        },
        className,
      )}
      disabled={disabled || isLoading}
      {...props}
    >
      {isLoading && (
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
      )}
      {children}
    </button>
  );
}
