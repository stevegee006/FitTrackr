'use client';

import { useEffect } from 'react';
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
 * Every screen size: a floating glass pill, 12px above the home indicator,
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
      style={{ transform: 'translateZ(0)', bottom: 'calc(env(safe-area-inset-bottom, 0px) + 12px)', zIndex: 'var(--z-chrome)' }}
      className="ft-chrome ft-tabbar fixed inset-x-0 px-3"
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
 * Mirrors app state onto <html> for the chrome rules in globals.css:
 *
 * - `data-focus`: the open session's own logger is on screen. The tab bar
 *   hides (three stacked bottom layers — Finish, rest bar, tab bar — used to
 *   overlap there); the back arrow returns to Today and Resume brings you back.
 * - `data-docked`: the rest dock or session pill is showing, so content needs
 *   the extra bottom padding to clear it.
 */
export function ChromeState() {
  const pathname = usePathname();
  const { session, rest } = useRestTimer();
  const loggerId = pathname.match(/^\/workouts\/([^/]+)$/)?.[1];
  const focus = loggerId != null && loggerId !== 'new' && session?.workoutId === loggerId;
  const docked = rest != null || (session != null && !focus);

  useEffect(() => {
    const root = document.documentElement;
    if (focus) root.dataset.focus = '';
    else delete root.dataset.focus;
    if (docked) root.dataset.docked = '';
    else delete root.dataset.docked;
  }, [focus, docked]);

  useEffect(
    () => () => {
      delete document.documentElement.dataset.focus;
      delete document.documentElement.dataset.docked;
    },
    [],
  );
  return null;
}
