'use client';

import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import type { ReactNode } from 'react';

interface PageHeaderProps {
  title: ReactNode;
  subtitle?: ReactNode;
  /**
   * Where Back goes. A string is a route; `true` means browser history.
   * Omit on tab roots (Today, Plan, Progress, Me), which have nothing to go
   * back to. Library, Training Goals and Admin used to have no way back at
   * all while Coach and Recap did — one header, one rule.
   */
  back?: string | true;
  /** Right-side actions. */
  actions?: ReactNode;
  /** Small uppercase line above the title (a date, a section). */
  eyebrow?: ReactNode;
}

export function PageHeader({ title, subtitle, back, actions, eyebrow }: PageHeaderProps) {
  const router = useRouter();
  return (
    <header className="mb-5 flex items-start gap-2">
      {back && (
        <button
          type="button"
          aria-label="Back"
          onClick={() => (back === true ? router.back() : router.push(back))}
          className="glass -ml-1 mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
      )}
      <div className="min-w-0 flex-1">
        {eyebrow && (
          <p className="mb-0.5 text-xs font-bold uppercase tracking-[0.16em] text-indigo-500 dark:text-indigo-300">
            {eyebrow}
          </p>
        )}
        <h1 className="truncate text-[28px] font-extrabold leading-tight tracking-tight">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-gray-500 dark:text-gray-400">{subtitle}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2 pt-1">{actions}</div>}
    </header>
  );
}

/**
 * Segmented sub-navigation for a tab with several views (Plan, Progress).
 * Glass pill; the active segment is a lifted chip.
 */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
}: {
  value: T;
  onChange: (v: T) => void;
  options: Array<{ value: T; label: ReactNode }>;
  ariaLabel: string;
}) {
  return (
    <div role="tablist" aria-label={ariaLabel} className="glass mb-5 flex gap-1 overflow-x-auto rounded-full p-1 scrollbar-none">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            role="tab"
            type="button"
            aria-selected={active}
            onClick={() => onChange(o.value)}
            className={
              'flex-1 whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-semibold transition-colors ' +
              (active
                ? 'bg-white text-gray-900 shadow-sm dark:bg-white/15 dark:text-white'
                : 'text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-100')
            }
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * The same segmented control, for sub-views that are ROUTES (/plan/calendar,
 * /progress/recap): each segment is a link, so the browser's back button and
 * a shared URL both land on the right view.
 */
export function SegmentedNav({
  items,
  ariaLabel,
}: {
  items: Array<{ href: string; label: ReactNode; exact?: boolean }>;
  ariaLabel: string;
}) {
  const pathname = usePathname();
  return (
    <nav aria-label={ariaLabel} className="glass mb-5 flex gap-1 overflow-x-auto rounded-full p-1 scrollbar-none">
      {items.map((it) => {
        const active = it.exact ? pathname === it.href : pathname === it.href || pathname.startsWith(it.href + '/');
        return (
          <Link
            key={it.href}
            href={it.href}
            aria-current={active ? 'page' : undefined}
            className={
              'flex-1 whitespace-nowrap rounded-full px-3.5 py-1.5 text-center text-sm font-semibold transition-colors ' +
              (active
                ? 'bg-white text-gray-900 shadow-sm dark:bg-white/15 dark:text-white'
                : 'text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-100')
            }
          >
            {it.label}
          </Link>
        );
      })}
    </nav>
  );
}
