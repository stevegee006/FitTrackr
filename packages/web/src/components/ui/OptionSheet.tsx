'use client';

import { useState, type ReactNode } from 'react';
import { Check, ChevronDown, ChevronRight } from 'lucide-react';
import { Sheet } from '@/components/ui/Sheet';
import { cn } from '@/lib/utils';

export interface Option<T extends string> {
  value: T;
  label: ReactNode;
  detail?: ReactNode;
}

/**
 * Pick one of a few values in a sheet, with a check on the current one
 * (Round 2, B.2). Replaces native <select>s, whose iOS wheel looks nothing
 * like the app, and page-level segment bars for small choices like a range.
 */
export function OptionSheet<T extends string>({
  open,
  onClose,
  title,
  options,
  value,
  onChange,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  options: Option<T>[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <div role="radiogroup" className="divide-y divide-black/5 overflow-hidden rounded-[18px] surface dark:divide-white/[0.06]">
        {options.map((o) => {
          const active = o.value === value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => {
                onChange(o.value);
                onClose();
              }}
              className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.04]"
            >
              <span className="min-w-0 flex-1">
                <span className={cn('block text-[15px]', active && 'font-semibold')}>{o.label}</span>
                {o.detail && <span className="block text-xs text-gray-500 dark:text-gray-400">{o.detail}</span>}
              </span>
              {active && <Check className="h-5 w-5 shrink-0 text-indigo-500 dark:text-indigo-300" aria-hidden />}
            </button>
          );
        })}
      </div>
    </Sheet>
  );
}

/** A small chip ("4w ▾") that opens an OptionSheet — the range control inside a chart card. */
export function OptionChip<T extends string>({
  title,
  options,
  value,
  onChange,
  ariaLabel,
}: {
  title: ReactNode;
  options: Option<T>[];
  value: T;
  onChange: (v: T) => void;
  ariaLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-black/[0.05] px-2.5 py-1 text-xs font-semibold text-gray-700 dark:bg-white/[0.08] dark:text-gray-200"
      >
        {current?.label ?? value}
        <ChevronDown className="h-3.5 w-3.5" aria-hidden />
      </button>
      <OptionSheet open={open} onClose={() => setOpen(false)} title={title} options={options} value={value} onChange={onChange} />
    </>
  );
}

/** A grouped-list row ("Goal · Hypertrophy ›") that opens an OptionSheet. */
export function OptionRow<T extends string>({
  label,
  title,
  options,
  value,
  onChange,
  placeholder = 'Not set',
}: {
  label: ReactNode;
  title?: ReactNode;
  options: Option<T>[];
  value: T;
  onChange: (v: T) => void;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.04]"
      >
        <span className="text-[15px]">{label}</span>
        <span className="flex min-w-0 items-center gap-1 text-[15px] font-medium text-gray-600 dark:text-gray-300">
          <span className="truncate">{current?.label ?? placeholder}</span>
          <ChevronRight className="h-4 w-4 shrink-0 text-gray-400" aria-hidden />
        </span>
      </button>
      <OptionSheet
        open={open}
        onClose={() => setOpen(false)}
        title={title ?? label}
        options={options}
        value={value}
        onChange={onChange}
      />
    </>
  );
}
