import { Home, CalendarDays, TrendingUp, UserRound, type LucideIcon } from 'lucide-react';

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /**
   * Route prefixes that belong to this tab, so a page reached FROM a tab
   * keeps it highlighted. Before, Library, Training Goals, Coach, Recap and
   * Admin lit no tab at all, and you couldn't tell where you were.
   */
  match: string[];
}

/** The four destinations. The fifth slot, in the middle, is Start. */
export const navItems: NavItem[] = [
  { href: '/dashboard', label: 'Today', icon: Home, match: ['/dashboard'] },
  {
    href: '/plan',
    label: 'Plan',
    icon: CalendarDays,
    match: ['/plan', '/programs', '/training-goals', '/exercises', '/import', '/workouts'],
  },
  {
    href: '/progress',
    label: 'Progress',
    icon: TrendingUp,
    match: ['/progress', '/trends', '/recap', '/coach'],
  },
  { href: '/profile', label: 'Me', icon: UserRound, match: ['/profile', '/admin'] },
];

export function isActive(item: NavItem, pathname: string): boolean {
  return item.match.some((m) => pathname === m || pathname.startsWith(m + '/'));
}
