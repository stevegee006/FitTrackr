'use client';

import { useState, type ReactNode } from 'react';
import { CalendarDays, Check, ChevronRight, Home, Palette, Play, TrendingUp, UserRound } from 'lucide-react';
import {
  APPEARANCE_ACCENTS,
  APPEARANCE_BACKGROUNDS,
  type AppearanceAccent,
  type AppearanceBackground,
  type AppearanceGlass,
  type AppearanceMode,
  type AppearanceMotion,
} from '@fittrackr/shared';
import { Sheet } from '@/components/ui/Sheet';
import { useTheme } from '@/providers/ThemeProvider';
import { ACCENT_META, BACKGROUND_META, MATCH_ACCENT } from '@/lib/appearance';
import { cn } from '@/lib/utils';

/**
 * Me › Appearance (Round 4, Phase K.1): background, accent, glass, ambient
 * motion and mode, with a live preview on top. Every tap applies at once (the
 * whole app retints behind the sheet) and is saved to the server a moment
 * later, so the choice follows the athlete to other devices.
 */

const GLASS_OPTIONS: Array<{ value: AppearanceGlass; label: string }> = [
  { value: 'clear', label: 'Clear' },
  { value: 'frosted', label: 'Frosted' },
  { value: 'solid', label: 'Solid' },
];
const MOTION_OPTIONS: Array<{ value: AppearanceMotion; label: string }> = [
  { value: 'off', label: 'Off' },
  { value: 'subtle', label: 'Subtle' },
];
const MODE_OPTIONS: Array<{ value: AppearanceMode; label: string }> = [
  { value: 'dark', label: 'Dark' },
  { value: 'light', label: 'Light' },
  { value: 'system', label: 'System' },
];
const GLASS_LABEL: Record<AppearanceGlass, string> = { clear: 'Clear', frosted: 'Frosted', solid: 'Solid' };

function accentLabel(accent: AppearanceAccent) {
  return accent === 'match' ? 'Match' : ACCENT_META[accent].label;
}

/** The grouped-list row on Me that opens the sheet. */
export function AppearanceRow() {
  const [open, setOpen] = useState(false);
  const { appearance } = useTheme();
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.04]"
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-indigo-500/15 text-indigo-600 dark:text-indigo-300" aria-hidden>
          <Palette className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px]">Appearance</span>
          <span className="block truncate text-xs text-gray-500 dark:text-gray-400">
            {BACKGROUND_META[appearance.bg].label} · {accentLabel(appearance.accent)} · {GLASS_LABEL[appearance.glass]}
          </span>
        </span>
        <ChevronRight className="h-4 w-4 text-gray-400" aria-hidden />
      </button>
      <AppearanceSheet open={open} onClose={() => setOpen(false)} />
    </>
  );
}

export function AppearanceSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { appearance, setAppearance } = useTheme();
  const black = appearance.bg === 'black';

  return (
    <Sheet open={open} onClose={onClose} title="Appearance" detents={['half', 'full']}>
      <div className="space-y-6 pb-2">
        <Preview />

        <Section title="Background">
          <div
            role="radiogroup"
            aria-label="Background"
            data-no-pager
            className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-1 pt-1 scrollbar-none"
          >
            {APPEARANCE_BACKGROUNDS.map((bg) => (
              <BackgroundTile key={bg} bg={bg} selected={appearance.bg === bg} onSelect={() => setAppearance({ bg })} />
            ))}
          </div>
          <p className="mt-2 px-1 text-xs text-gray-500 dark:text-gray-400">{BACKGROUND_META[appearance.bg].detail}</p>
        </Section>

        <Section title="Accent">
          <div role="radiogroup" aria-label="Accent" className="grid grid-cols-5 gap-y-3">
            {APPEARANCE_ACCENTS.map((accent) => (
              <AccentSwatch
                key={accent}
                accent={accent}
                bg={appearance.bg}
                selected={appearance.accent === accent}
                onSelect={() => setAppearance({ accent })}
              />
            ))}
          </div>
        </Section>

        <Section title="Glass" footnote="Solid turns the blur off: crisper text, easiest on the battery.">
          <Choice ariaLabel="Glass" options={GLASS_OPTIONS} value={appearance.glass} onChange={(glass) => setAppearance({ glass })} />
        </Section>

        <Section
          title="Ambient motion"
          footnote="Subtle slowly shifts the background colours. It pauses during a workout and while a sheet is open, and stays off if your device asks for reduced motion."
        >
          <Choice ariaLabel="Ambient motion" options={MOTION_OPTIONS} value={appearance.motion} onChange={(motion) => setAppearance({ motion })} />
        </Section>

        <Section title="Mode" footnote={black ? 'True Black is always dark.' : undefined}>
          <Choice
            ariaLabel="Mode"
            options={MODE_OPTIONS}
            value={black ? 'dark' : appearance.mode}
            disabled={black}
            onChange={(mode) => setAppearance({ mode })}
          />
        </Section>
      </div>
    </Sheet>
  );
}

function Section({ title, footnote, children }: { title: string; footnote?: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 px-1 text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">{title}</h3>
      {children}
      {footnote && <p className="mt-2 px-1 text-xs text-gray-500 dark:text-gray-400">{footnote}</p>}
    </section>
  );
}

/** A segmented single choice. Radio semantics: it is a setting, not tabs. */
function Choice<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  disabled,
}: {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (v: T) => void;
  ariaLabel: string;
  disabled?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} aria-disabled={disabled || undefined} className={cn('flex gap-1 rounded-full bg-black/[0.05] p-1 dark:bg-white/[0.07]', disabled && 'opacity-50')}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={disabled}
            onClick={() => onChange(o.value)}
            className={cn(
              'min-h-[40px] flex-1 rounded-full px-3 text-sm font-semibold transition-colors',
              active
                ? 'bg-white text-gray-900 shadow-sm dark:bg-white/15 dark:text-white'
                : 'text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-100',
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function tileBackground(bg: AppearanceBackground) {
  const [base, a, b] = BACKGROUND_META[bg].swatch;
  if (bg === 'black') return base;
  return `radial-gradient(circle at 15% 10%, ${a} 0%, transparent 62%), radial-gradient(circle at 90% 85%, ${b} 0%, transparent 60%), ${base}`;
}

function BackgroundTile({ bg, selected, onSelect }: { bg: AppearanceBackground; selected: boolean; onSelect: () => void }) {
  const meta = BACKGROUND_META[bg];
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      aria-label={meta.label}
      onClick={onSelect}
      className="flex w-[68px] shrink-0 flex-col items-center gap-1.5"
    >
      <span
        aria-hidden
        className={cn(
          'relative flex h-[84px] w-[64px] items-end justify-end rounded-2xl border border-white/10 p-1.5',
          selected && 'outline-2 outline-offset-2 outline-indigo-500',
        )}
        style={{ background: tileBackground(bg) }}
      >
        {selected && (
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-500 text-on-accent">
            <Check className="h-3.5 w-3.5" strokeWidth={3} />
          </span>
        )}
      </span>
      <span className={cn('text-xs', selected ? 'font-semibold text-gray-900 dark:text-white' : 'text-gray-600 dark:text-gray-400')}>
        {meta.label}
      </span>
    </button>
  );
}

function AccentSwatch({
  accent,
  bg,
  selected,
  onSelect,
}: {
  accent: AppearanceAccent;
  bg: AppearanceBackground;
  selected: boolean;
  onSelect: () => void;
}) {
  const match = accent === 'match';
  const color = ACCENT_META[match ? MATCH_ACCENT[bg] : accent].color;
  const label = match ? 'Match background' : ACCENT_META[accent].label;
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      aria-label={label}
      onClick={onSelect}
      className="flex flex-col items-center gap-1.5"
    >
      <span
        aria-hidden
        className={cn(
          'relative flex h-10 w-10 items-center justify-center rounded-full',
          selected && 'outline-2 outline-offset-2 outline-gray-900 dark:outline-white',
        )}
        style={
          match
            ? { background: `conic-gradient(from 200deg, ${color} 0 50%, ${BACKGROUND_META[bg].swatch[0]} 50% 100%)`, boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.18)' }
            : { background: color }
        }
      >
        {selected && <Check className="h-4 w-4 text-white drop-shadow" strokeWidth={3} />}
      </span>
      <span className={cn('text-xs', selected ? 'font-semibold text-gray-900 dark:text-white' : 'text-gray-600 dark:text-gray-400')}>
        {match ? 'Match' : ACCENT_META[accent].label}
      </span>
    </button>
  );
}

/**
 * A miniature Today: the Up Next card and the tab bar, drawn with the live
 * tokens over this background's own colour fields — so it IS the current
 * choice, not a picture of it.
 */
function Preview() {
  return (
    <div
      aria-hidden
      className="relative overflow-hidden rounded-[22px] border border-black/5 px-3.5 pb-3 pt-4 dark:border-white/[0.07]"
      style={{
        backgroundColor: 'var(--bg-0)',
        backgroundImage:
          'radial-gradient(80% 90% at 0% 0%, var(--ambient-1), transparent 70%), radial-gradient(70% 80% at 100% 45%, var(--ambient-2), transparent 70%), radial-gradient(80% 80% at 25% 110%, var(--ambient-3), transparent 70%)',
      }}
    >
      <div className="glass rounded-[20px] p-3.5">
        <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-300">Up next · Today</p>
        <p className="mt-1 text-[17px] font-bold text-gray-900 dark:text-white">Push · Week 3</p>
        <p className="text-xs text-gray-500 dark:text-gray-400">6 exercises · about 50 min</p>
        <div className="mt-3 flex items-center gap-2">
          <span className="rounded-full bg-indigo-500/15 px-2.5 py-1 text-xs font-semibold text-indigo-700 dark:text-indigo-300">Chest +4 sets</span>
          <span className="rounded-full bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:text-done">2 done</span>
          <span className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-gradient-to-b from-indigo-400 to-indigo-600 px-3.5 py-1.5 text-sm font-semibold text-on-accent accent-glow">
            <Play className="h-3.5 w-3.5 fill-current" />
            Start
          </span>
        </div>
      </div>

      <div className="glass mt-4 flex items-center rounded-full px-2 py-1.5">
        <span className="flex flex-1 justify-center text-indigo-500 dark:text-indigo-300"><Home className="h-5 w-5" strokeWidth={2.4} /></span>
        <span className="flex flex-1 justify-center text-gray-500 dark:text-gray-400"><CalendarDays className="h-5 w-5" /></span>
        <span className="flex flex-1 justify-center">
          <span className="-my-3 flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-b from-indigo-400 to-indigo-600 text-on-accent accent-glow">
            <Play className="h-4 w-4 fill-current" />
          </span>
        </span>
        <span className="flex flex-1 justify-center text-gray-500 dark:text-gray-400"><TrendingUp className="h-5 w-5" /></span>
        <span className="flex flex-1 justify-center text-gray-500 dark:text-gray-400"><UserRound className="h-5 w-5" /></span>
      </div>
    </div>
  );
}
