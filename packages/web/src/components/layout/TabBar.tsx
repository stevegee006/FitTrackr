'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Plus, Play, Dumbbell } from 'lucide-react';
import { cn } from '@/lib/utils';
import { navItems, isActive } from './nav-items';
import { useRestTimer } from '@/providers/RestTimerProvider';
import { useStartSheet, useStartOptions } from '@/components/start/StartSheet';

/**
 * The centre slot: Start, or Resume while a session is open.
 *
 * It used to link to /dashboard — the most reachable spot on the phone spent
 * on a page that already had its own way in. Now it does the one thing you
 * open a training app to do.
 */
function useCentreAction() {
  const { session } = useRestTimer();
  const { open } = useStartSheet();
  const { planToday } = useStartOptions();
  return { session, open, breathe: !session && !!planToday };
}

/**
 * Phone and tablet: a floating glass pill, 12px above the home indicator,
 * as wide as the content column (it used to stretch the full window, icons
 * ~300px apart on a desktop).
 *
 * The fixed wrapper carries NO backdrop-filter — see `glass-chrome` in
 * globals.css and handoff #56 for why the blur lives on a child.
 */
export function TabBar() {
  const pathname = usePathname();
  const { session, open, breathe } = useCentreAction();
  const left = navItems.slice(0, 2);
  const right = navItems.slice(2);

  const tab = (item: (typeof navItems)[number]) => {
    const active = isActive(item, pathname);
    const Icon = item.icon;
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={active ? 'page' : undefined}
        data-tutorial={`tab-${item.label.toLowerCase()}`}
        data-tutorial-ctx="mobile"
        className={cn(
          'flex flex-1 flex-col items-center gap-0.5 rounded-full py-1.5 text-[11px] font-semibold transition-colors',
          active
            ? 'text-gray-900 dark:text-white'
            : 'text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200',
        )}
      >
        <Icon className={cn('h-5 w-5', active && 'text-indigo-500 dark:text-indigo-300')} strokeWidth={active ? 2.4 : 2} />
        {item.label}
      </Link>
    );
  };

  return (
    <nav
      aria-label="Main"
      style={{ transform: 'translateZ(0)', bottom: 'calc(env(safe-area-inset-bottom, 0px) + 12px)' }}
      className="fixed inset-x-0 z-50 px-3 lg:hidden"
    >
      <div className="glass-chrome mx-auto flex max-w-lg items-center rounded-full px-2 py-1.5">
        {left.map(tab)}
        <div className="flex flex-1 justify-center">
          {session ? (
            <Link
              href={`/workouts/${session.workoutId}`}
              aria-label={`Resume ${session.name}`}
              className="relative -my-4 flex h-16 w-16 flex-col items-center justify-center rounded-full bg-gradient-to-b from-indigo-400 to-indigo-600 text-[11px] font-bold text-white accent-glow active:scale-95 transition-transform"
            >
              {/* The live ring: a slow sweep while the clock runs. */}
              {session.running && (
                <span
                  aria-hidden
                  className="absolute -inset-1 rounded-full border-2 border-transparent border-t-indigo-200/90 animate-spin motion-reduce:animate-none"
                  style={{ animationDuration: '2.4s' }}
                />
              )}
              <Dumbbell className="h-5 w-5" />
              Resume
            </Link>
          ) : (
            <button
              type="button"
              onClick={open}
              aria-label="Start a workout"
              data-tutorial="start"
              data-tutorial-ctx="mobile"
              className={cn(
                '-my-4 flex h-16 w-16 flex-col items-center justify-center rounded-full bg-gradient-to-b from-indigo-400 to-indigo-600 text-[11px] font-bold text-white accent-glow active:scale-95 transition-transform',
                breathe && 'ft-breathe',
              )}
            >
              {breathe ? <Play className="h-5 w-5 fill-current" /> : <Plus className="h-6 w-6" strokeWidth={2.6} />}
              Start
            </button>
          )}
        </div>
        {right.map(tab)}
      </div>
    </nav>
  );
}

/**
 * Desktop (>= 1024px): a glass rail down the left. The content widens to two
 * columns where a page has them (Today); the rail itself never scrolls with
 * the page, so it is the same fixed-chrome case as the tab bar.
 */
export function SideRail() {
  const pathname = usePathname();
  const { session, open, breathe } = useCentreAction();

  return (
    <nav
      aria-label="Main"
      style={{ transform: 'translateZ(0)' }}
      className="fixed inset-y-0 left-0 z-50 hidden w-60 p-4 lg:block"
    >
      <div className="glass-chrome flex h-full flex-col gap-1 rounded-[28px] p-3">
        <div className="flex items-center gap-2 px-3 pb-5 pt-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-b from-indigo-400 to-indigo-600 text-white accent-glow">
            <Dumbbell className="h-4 w-4" />
          </span>
          <span className="text-lg font-bold tracking-tight">FitTrackr</span>
        </div>

        {session ? (
          <Link
            href={`/workouts/${session.workoutId}`}
            className="mb-3 flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-indigo-400 to-indigo-600 px-4 py-3 text-sm font-bold text-white accent-glow"
          >
            <Dumbbell className="h-4 w-4" /> Resume {session.name}
          </Link>
        ) : (
          <button
            type="button"
            onClick={open}
            data-tutorial="start"
            data-tutorial-ctx="desktop"
            className={cn(
              'mb-3 flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-indigo-400 to-indigo-600 px-4 py-3 text-sm font-bold text-white accent-glow',
              breathe && 'ft-breathe',
            )}
          >
            <Plus className="h-4 w-4" strokeWidth={2.6} /> Start workout
          </button>
        )}

        {navItems.map((item) => {
          const active = isActive(item, pathname);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              data-tutorial={`tab-${item.label.toLowerCase()}`}
              data-tutorial-ctx="desktop"
              className={cn(
                'flex items-center gap-3 rounded-2xl px-3 py-2.5 text-sm font-semibold transition-colors',
                active
                  ? 'bg-white/70 text-gray-900 shadow-sm dark:bg-white/10 dark:text-white'
                  : 'text-gray-500 hover:bg-white/40 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-white/5 dark:hover:text-gray-100',
              )}
            >
              <Icon className={cn('h-5 w-5', active && 'text-indigo-500 dark:text-indigo-300')} />
              {item.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
