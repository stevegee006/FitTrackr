'use client';

import Link from 'next/link';
import { Camera, ChevronRight, LogOut, Settings, Shield, Wrench } from 'lucide-react';
import { useAuth } from '@/providers/AuthProvider';
import { PageHeader } from '@/components/layout/PageHeader';
import { MeGroup, ProfileFields } from '@/components/me/MeSections';
import { AppearanceRow } from '@/components/me/AppearanceSheet';

/**
 * Me: one grouped list.
 *
 * It used to be a tab bar (Bio / Photos / Security / Settings) under the app's
 * own tab bar, with a second row of sub-tabs inside Bio — three levels of tabs
 * to reach a weight. PRs, measurements and awards moved to Progress; what is
 * left is the athlete's own settings, in groups, with the rarer ones a row
 * away.
 */
export default function MePage() {
  const { user, logout } = useAuth();
  const first = user?.displayName?.split(' ')[0] || user?.email?.split('@')[0] || 'You';
  const initial = first.charAt(0).toUpperCase();

  return (
    <div className="space-y-6">
      <PageHeader title="Me" />

      <div className="flex items-center gap-4 px-1">
        <span
          aria-hidden
          className="flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-b from-indigo-400 to-indigo-600 text-xl font-bold text-on-accent accent-glow"
        >
          {initial}
        </span>
        <div className="min-w-0">
          <p className="truncate text-lg font-bold">{user?.displayName || first}</p>
          <p className="truncate text-sm text-gray-500 dark:text-gray-400">{user?.email}</p>
        </div>
      </div>

      <ProfileFields />

      <MeGroup title="More">
        <AppearanceRow />
        <MeLink href="/profile/photos" icon={<Camera className="h-4 w-4" />} label="Progress photos" />
        <MeLink href="/profile/settings" icon={<Settings className="h-4 w-4" />} label="Settings" detail="Units, AI, plates, import & export" />
        <MeLink href="/profile/security" icon={<Shield className="h-4 w-4" />} label="Security" detail="Passkeys, password" />
        {user?.isAdmin && <MeLink href="/admin" icon={<Wrench className="h-4 w-4" />} label="Admin" />}
      </MeGroup>

      <button
        type="button"
        onClick={logout}
        className="flex w-full items-center justify-center gap-2 rounded-[20px] border border-gray-200/70 bg-white py-3.5 text-[15px] font-semibold text-rose-600 dark:border-white/[0.07] dark:bg-gray-900 dark:text-alert"
      >
        <LogOut className="h-4 w-4" aria-hidden />
        Sign out
      </button>
    </div>
  );
}

function MeLink({ href, icon, label, detail }: { href: string; icon: React.ReactNode; label: string; detail?: string }) {
  return (
    <Link href={href} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.04]">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-indigo-500/15 text-indigo-600 dark:text-indigo-300" aria-hidden>
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px]">{label}</span>
        {detail && <span className="block truncate text-xs text-gray-500 dark:text-gray-400">{detail}</span>}
      </span>
      <ChevronRight className="h-4 w-4 text-gray-400" aria-hidden />
    </Link>
  );
}
