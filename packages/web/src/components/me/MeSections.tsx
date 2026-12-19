'use client';

import { useState, useEffect, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';
import { useAuth } from '@/providers/AuthProvider';
import { useTheme } from '@/providers/ThemeProvider';
import { todayString, addDays } from '@/lib/utils';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Card } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { TimezoneCombobox } from '@/components/ui/TimezoneCombobox';
import { getBrowserTimezone, formatTimezoneLabel } from '@/lib/timezones';
import { ACTIVITY_LABELS, TRAINING_GOAL_LABELS } from '@fittrackr/shared';
import type { UserProfile, UserSettings, AiProvider } from '@fittrackr/shared';
import { ServerSettingsCard } from '@/components/settings/ServerSettingsCard';
import { startRegistration } from '@simplewebauthn/browser';
import { GraduationCap, HelpCircle, MessageSquare, Trash2, ExternalLink } from 'lucide-react';
import { compressImage } from '@/lib/image-utils';
import { getApiUrl, getAccessToken } from '@/lib/api-client';
import type { ProgressPhotoMeta } from '@fittrackr/shared';
import { OptionRow } from '@/components/ui/OptionSheet';
import { Sheet } from '@/components/ui/Sheet';
import { LogWeightSheet } from '@/components/progress/LogWeightSheet';


// Conversion helpers
const CM_PER_INCH = 2.54;
const KG_PER_LB = 0.453592;
const LB_PER_KG = 2.20462;
const IN_PER_CM = 1 / CM_PER_INCH;

function cmToFeetInches(cm: number): { feet: number; inches: number } {
  const totalInches = cm * IN_PER_CM;
  const feet = Math.floor(totalInches / 12);
  const inches = Math.round(totalInches % 12);
  return { feet, inches };
}

function feetInchesToCm(feet: number, inches: number): number {
  return (feet * 12 + inches) * CM_PER_INCH;
}

function kgToLbs(kg: number): number {
  return Math.round(kg * LB_PER_KG * 10) / 10;
}

function lbsToKg(lbs: number): number {
  return Math.round(lbs * KG_PER_LB * 100) / 100;
}

// ─── Biometrics Tab ────────────────────────────────────────────

/**
 * Training and body fields, saved as you change them.
 *
 * Profile is the ONE place goal, days per week and the rest are set (spec
 * 1.4); the generators read from here. There is no Save button: a select
 * saves on change, a typed field on blur, and a quiet "Saved" confirms it.
 * Weight is read-only — it is the latest logged weigh-in — with a Log weight
 * action that opens the weigh-in sheet right here (it used to jump to
 * Progress > Body). Pickers are option sheets with a check on the current
 * value, not native selects (Round 2, B.2).
 */
export function ProfileFields() {
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['profile'],
    queryFn: () => apiFetch<{ data: UserProfile }>('/users/me/profile'),
  });

  const { data: settingsData } = useQuery({
    queryKey: ['settings'],
    queryFn: () => apiFetch<{ data: UserSettings }>('/users/me/settings'),
  });

  const isImperial = settingsData?.data?.preferredUnits === 'IMPERIAL';
  const cardioCounts = settingsData?.data?.cardioCountsAsTraining ?? false;
  const [logWeight, setLogWeight] = useState(false);

  // "Cardio counts toward training days" lives in settings, server-side, so
  // the recap, the streak and Today all read the same answer.
  const cardioMutation = useMutation({
    mutationFn: (value: boolean) =>
      apiFetch<{ data: UserSettings }>('/users/me/settings', { method: 'PUT', body: JSON.stringify({ cardioCountsAsTraining: value }) }),
    onMutate: (value) => {
      queryClient.setQueryData<{ data: UserSettings }>(['settings'], (old) =>
        old ? { ...old, data: { ...old.data, cardioCountsAsTraining: value } } : old,
      );
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['settings'] });
      queryClient.invalidateQueries({ queryKey: ['weekly-recap'] });
      queryClient.invalidateQueries({ queryKey: ['awards'] });
    },
  });

  const [form, setForm] = useState({
    heightCm: '',
    weightKg: '',
    feet: '',
    inches: '',
    weightLbs: '',
    age: '',
    birthDate: '' as string,
    useBirthDate: false,
    sex: '' as string,
    activityLevel: '' as string,
    goal: '' as string,
    weeklyFrequency: '' as string,
  });

  useEffect(() => {
    if (data?.data) {
      const p = data.data;
      const heightCm = p.heightCm ?? 0;
      const weightKg = p.weightKg ?? 0;
      const { feet, inches } = cmToFeetInches(heightCm);

      setForm({
        heightCm: p.heightCm?.toString() || '',
        weightKg: p.weightKg?.toString() || '',
        feet: heightCm ? feet.toString() : '',
        inches: heightCm ? inches.toString() : '',
        weightLbs: weightKg ? kgToLbs(weightKg).toString() : '',
        age: p.age?.toString() || '',
        birthDate: p.birthDate ? p.birthDate.slice(0, 10) : '',
        useBirthDate: !!p.birthDate,
        sex: p.sex || '',
        activityLevel: p.activityLevel || '',
        goal: p.goal || '',
        weeklyFrequency: p.weeklyFrequency?.toString() || '',
      });
    }
  }, [data]);

  const mutation = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      apiFetch('/users/me/profile', { method: 'PUT', body: JSON.stringify(body) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['profile'] }),
  });

  /** Save the whole form — `next` when a change has not reached state yet. */
  function save(next: typeof form = form) {
    let heightCm: number | null = null;

    if (isImperial) {
      const feet = next.feet ? parseInt(next.feet) : 0;
      const inches = next.inches ? parseInt(next.inches) : 0;
      if (feet || inches) {
        heightCm = Math.round(feetInchesToCm(feet, inches) * 10) / 10;
      }
    } else {
      heightCm = next.heightCm ? parseFloat(next.heightCm) : null;
    }

    const body: Record<string, unknown> = {
      heightCm,
      sex: next.sex || null,
      activityLevel: next.activityLevel || null,
      goal: next.goal || null,
      weeklyFrequency: next.weeklyFrequency ? parseInt(next.weeklyFrequency) : null,
    };

    if (next.useBirthDate && next.birthDate) {
      body.birthDate = next.birthDate;
      body.age = null;
    } else {
      body.age = next.age ? parseInt(next.age) : null;
      body.birthDate = null;
    }

    mutation.mutate(body);
  }

  /** A select changed: set it and save at once. */
  function pick<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    const next = { ...form, [key]: value };
    setForm(next);
    save(next);
  }

  if (isLoading) {
    return <div className="flex justify-center py-12"><Spinner /></div>;
  }

  const rowCls = 'flex items-center justify-between gap-3 px-4 py-3';
  const inputCls = 'rounded-lg border border-gray-300 bg-transparent px-2 py-1 text-right text-[15px] dark:border-white/10';
  const weightLabel = isImperial
    ? (form.weightLbs ? `${Math.round(parseFloat(form.weightLbs) * 10) / 10} lb` : '—')
    : (form.weightKg ? `${Math.round(parseFloat(form.weightKg) * 10) / 10} kg` : '—');

  return (
    <>
      <MeGroup
        title="Training"
        footer={
          mutation.isPending ? 'Saving…'
            : mutation.isError ? 'Could not save. Check your connection and try again.'
            : mutation.isSuccess ? 'Saved'
            : 'Programs, targets and your streak all read these.'
        }
      >
        <OptionRow
          label="Goal"
          title="Training goal"
          value={form.goal}
          onChange={(v) => pick('goal', v)}
          options={[{ value: '', label: 'Not set' }, ...Object.entries(TRAINING_GOAL_LABELS).map(([value, label]) => ({ value, label }))]}
        />
        <OptionRow
          label="Days per week"
          title="Training days per week"
          value={form.weeklyFrequency}
          onChange={(v) => pick('weeklyFrequency', v)}
          options={[
            { value: '', label: 'Not set' },
            ...[1, 2, 3, 4, 5, 6, 7].map((n) => ({ value: String(n), label: `${n} ${n === 1 ? 'day' : 'days'}` })),
          ]}
        />
        <OptionRow
          label="Activity level"
          value={form.activityLevel}
          onChange={(v) => pick('activityLevel', v)}
          options={[{ value: '', label: 'Not set' }, ...Object.entries(ACTIVITY_LABELS).map(([value, label]) => ({ value, label }))]}
        />
        <label className={`${rowCls} cursor-pointer`}>
          <span className="min-w-0">
            <span className="block text-[15px]">Cardio counts toward training days</span>
            <span className="block text-xs text-gray-500 dark:text-gray-400">
              {cardioCounts ? 'Walks and runs fill your week and streak' : 'Only strength sessions fill your week and streak'}
            </span>
          </span>
          <input
            type="checkbox"
            role="switch"
            aria-checked={cardioCounts}
            checked={cardioCounts}
            onChange={(e) => cardioMutation.mutate(e.target.checked)}
            className="peer sr-only"
          />
          <span
            aria-hidden
            className="relative h-[31px] w-[51px] shrink-0 rounded-full bg-gray-300 transition-colors peer-checked:bg-indigo-500 peer-focus-visible:ring-2 peer-focus-visible:ring-indigo-400 dark:bg-white/15 after:absolute after:left-[2px] after:top-[2px] after:h-[27px] after:w-[27px] after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-5 motion-reduce:after:transition-none"
          />
        </label>
      </MeGroup>

      <MeGroup title="Body">
        <div className={rowCls}>
          <span className="text-[15px]">Weight</span>
          <span className="flex items-center gap-3">
            <span className="text-[15px] font-medium tabular-nums text-gray-600 dark:text-gray-300">{weightLabel}</span>
            <button type="button" onClick={() => setLogWeight(true)} className="rounded-full bg-indigo-500/15 px-3 py-1 text-xs font-semibold text-indigo-700 dark:text-indigo-300">
              Log weight
            </button>
          </span>
        </div>
        <div className={rowCls}>
          <span className="text-[15px]">Height</span>
          {isImperial ? (
            <span className="flex items-center gap-1.5">
              <input aria-label="Height, feet" type="number" inputMode="numeric" placeholder="ft" value={form.feet}
                onChange={(e) => setForm({ ...form, feet: e.target.value })} onBlur={() => save()} className={`${inputCls} w-14`} />
              <span className="text-xs text-gray-500">ft</span>
              <input aria-label="Height, inches" type="number" inputMode="numeric" placeholder="in" value={form.inches}
                onChange={(e) => setForm({ ...form, inches: e.target.value })} onBlur={() => save()} className={`${inputCls} w-14`} />
              <span className="text-xs text-gray-500">in</span>
            </span>
          ) : (
            <span className="flex items-center gap-1.5">
              <input aria-label="Height in centimetres" type="number" inputMode="decimal" value={form.heightCm}
                onChange={(e) => setForm({ ...form, heightCm: e.target.value })} onBlur={() => save()} className={`${inputCls} w-20`} />
              <span className="text-xs text-gray-500">cm</span>
            </span>
          )}
        </div>
        <div className={rowCls}>
          <span className="text-[15px]">{form.useBirthDate ? 'Birthday' : 'Age'}</span>
          <span className="flex items-center gap-2">
            {form.useBirthDate ? (
              <input aria-label="Birthday" type="date" value={form.birthDate} max={todayString()}
                onChange={(e) => setForm({ ...form, birthDate: e.target.value })} onBlur={() => save()}
                className="rounded-lg border border-gray-300 bg-transparent px-2 py-1 text-[15px] dark:border-white/10" />
            ) : (
              <input aria-label="Age" type="number" inputMode="numeric" value={form.age}
                onChange={(e) => setForm({ ...form, age: e.target.value })} onBlur={() => save()} className={`${inputCls} w-20`} />
            )}
            <button type="button"
              onClick={() => setForm(form.useBirthDate ? { ...form, useBirthDate: false, birthDate: '' } : { ...form, useBirthDate: true, age: '' })}
              className="text-xs font-medium text-indigo-600 dark:text-indigo-300">
              {form.useBirthDate ? 'Use age' : 'Use birthday'}
            </button>
          </span>
        </div>
        <OptionRow
          label="Sex"
          value={form.sex}
          onChange={(v) => pick('sex', v)}
          options={[
            { value: '', label: 'Not set' },
            { value: 'MALE', label: 'Male' },
            { value: 'FEMALE', label: 'Female' },
            { value: 'OTHER', label: 'Other' },
          ]}
        />
      </MeGroup>
      <LogWeightSheet open={logWeight} onClose={() => setLogWeight(false)} />
    </>
  );
}

/** An iOS-style grouped list section: a small title, rows divided by hairlines. */
export function MeGroup({ title, footer, children }: { title?: string; footer?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-1.5">
      {title && <h2 className="px-4 text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">{title}</h2>}
      <div className="divide-y divide-gray-200/80 overflow-hidden rounded-[20px] border border-gray-200/70 bg-white dark:divide-white/[0.06] dark:border-white/[0.07] dark:bg-gray-900">
        {children}
      </div>
      {footer && <p className="px-4 text-xs text-gray-500 dark:text-gray-400">{footer}</p>}
    </section>
  );
}

// ─── Security Tab ──────────────────────────────────────────────

export function SecurityTab() {
  return (
    <div className="space-y-6">
      <PasskeyCard />
      <ChangePasswordCard />
    </div>
  );
}

interface PasskeyInfo {
  id: string;
  friendlyName: string | null;
  deviceType: string | null;
  backedUp: boolean;
  createdAt: string;
  lastUsedAt: string | null;
}

function PasskeyCard() {
  const queryClient = useQueryClient();
  const [friendlyName, setFriendlyName] = useState('');
  const [registering, setRegistering] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const { data: passkeysData, isLoading } = useQuery({
    queryKey: ['passkeys'],
    queryFn: () => apiFetch<{ data: PasskeyInfo[] }>('/auth/passkey/list'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/auth/passkey/${id}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['passkeys'] }),
  });

  async function handleRegister() {
    setError('');
    setSuccess('');
    setRegistering(true);
    try {
      const optionsRes = await apiFetch<{ data: any }>('/auth/passkey/register/options', {
        method: 'POST',
      });
      const regResponse = await startRegistration({ optionsJSON: optionsRes.data });
      await apiFetch('/auth/passkey/register/verify', {
        method: 'POST',
        body: JSON.stringify({
          response: regResponse,
          friendlyName: friendlyName.trim() || undefined,
        }),
      });

      setSuccess('Passkey registered successfully!');
      setFriendlyName('');
      queryClient.invalidateQueries({ queryKey: ['passkeys'] });
    } catch (err: any) {
      if (err.name === 'NotAllowedError') {
        setError('Passkey registration was cancelled');
      } else {
        setError(err.message || 'Failed to register passkey');
      }
    } finally {
      setRegistering(false);
    }
  }

  const passkeys = passkeysData?.data ?? [];

  return (
    <Card className="space-y-4">
      <div>
        <h3 className="font-semibold">Passkeys</h3>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Sign in without a password using Face ID, Touch ID, or a security key.
        </p>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-4"><Spinner /></div>
      ) : passkeys.length > 0 ? (
        <div className="space-y-2">
          {passkeys.map((pk) => (
            <div key={pk.id} className="flex items-center justify-between rounded-lg border border-gray-200 dark:border-gray-700 px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium truncate">
                  {pk.friendlyName || 'Passkey'}
                  {pk.deviceType && (
                    <span className="ml-1 text-xs text-gray-400">({pk.deviceType})</span>
                  )}
                </p>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Added {new Date(pk.createdAt).toLocaleDateString()}
                  {pk.lastUsedAt && ` · Last used ${new Date(pk.lastUsedAt).toLocaleDateString()}`}
                </p>
              </div>
              <button aria-label="Delete"
                onClick={() => deleteMutation.mutate(pk.id)}
                disabled={deleteMutation.isPending}
                className="ml-2 p-2 text-gray-400 hover:text-red-500 transition-colors"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-sm text-gray-400 dark:text-gray-500">No passkeys registered yet.</p>
      )}

      <div className="flex gap-2">
        <Input
          placeholder="Passkey name (optional)"
          value={friendlyName}
          onChange={(e) => setFriendlyName(e.target.value)}
          className="flex-1"
        />
        <Button
          onClick={handleRegister}
          isLoading={registering}
          size="sm"
          className="whitespace-nowrap"
        >
          Add Passkey
        </Button>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}
      {success && <p className="text-sm text-indigo-600">{success}</p>}
    </Card>
  );
}

function ChangePasswordCard() {
  const { user } = useAuth();

  // Only show for LOCAL auth users
  if (user?.authProvider !== 'LOCAL') return null;

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const mutation = useMutation({
    mutationFn: (body: { currentPassword: string; newPassword: string }) =>
      apiFetch('/auth/change-password', { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: () => {
      setSuccess('Password changed successfully!');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setError('');
    },
    onError: (err: any) => {
      setError(err.message || 'Failed to change password');
      setSuccess('');
    },
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    mutation.mutate({ currentPassword, newPassword });
  }

  return (
    <Card className="space-y-4">
      <div>
        <h3 className="font-semibold">Change Password</h3>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Update your account password.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        <Input
          label="Current Password"
          type="password"
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
          required
        />
        <Input
          label="New Password"
          type="password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          required
        />
        <Input
          label="Confirm New Password"
          type="password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          required
        />
        <Button type="submit" isLoading={mutation.isPending} className="w-full">
          Change Password
        </Button>
      </form>

      {error && <p className="text-sm text-red-600">{error}</p>}
      {success && <p className="text-sm text-indigo-600">{success}</p>}
    </Card>
  );
}

// ─── Settings Tab ──────────────────────────────────────────────

const AI_PROVIDERS: { value: AiProvider; label: string }[] = [
  { value: 'OPENAI', label: 'OpenAI' },
  { value: 'ANTHROPIC', label: 'Anthropic' },
  { value: 'GEMINI', label: 'Google Gemini' },
];

const AI_KEY_LINKS: { provider: string; url: string; label: string }[] = [
  { provider: 'OpenAI', url: 'https://platform.openai.com/api-keys', label: 'Get OpenAI API key' },
  { provider: 'Anthropic', url: 'https://console.anthropic.com/settings/keys', label: 'Get Anthropic API key' },
  { provider: 'Google Gemini', url: 'https://aistudio.google.com/apikey', label: 'Get Gemini API key' },
];

function AiProviderInfoPopover() {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
        aria-label="How to get API keys"
      >
        <HelpCircle className="h-4 w-4" />
      </button>
      {open && (
        <>
          {/* Backdrop */}
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          {/* Popover */}
          <div className="absolute left-0 top-8 z-50 w-72 rounded-lg border border-gray-200 bg-white p-3 shadow-lg dark:border-gray-700 dark:bg-gray-800">
            <p className="text-xs font-medium text-gray-700 dark:text-gray-300 mb-2">
              AI features require your own API key (BYOAI). Get one from your preferred provider:
            </p>
            <div className="space-y-1.5">
              {AI_KEY_LINKS.map(({ provider, url, label }) => (
                <a
                  key={provider}
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-gray-700 transition-colors"
                >
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                  {label}
                </a>
              ))}
            </div>
            <p className="mt-2 text-xs text-gray-400 dark:text-gray-500">
              Keys are encrypted with AES-256-GCM and stored securely on the server.
            </p>
          </div>
        </>
      )}
    </div>
  );
}

export function SettingsTab() {
  const queryClient = useQueryClient();
  const { isDark, toggle } = useTheme();

  const { data, isLoading } = useQuery({
    queryKey: ['settings'],
    queryFn: () => apiFetch<{ data: UserSettings }>('/users/me/settings'),
  });

  const [aiProvider, setAiProvider] = useState<AiProvider>('OPENAI');
  const [openaiKey, setOpenaiKey] = useState('');
  const [anthropicKey, setAnthropicKey] = useState('');
  const [geminiKey, setGeminiKey] = useState('');
  const [preferredUnits, setPreferredUnits] = useState('METRIC');
  const [timezone, setTimezone] = useState<string | null>(null);
  const [location, setLocation] = useState('');
  const [tzAutoDetected, setTzAutoDetected] = useState(false);

  useEffect(() => {
    if (data?.data) {
      setPreferredUnits(data.data.preferredUnits);
      setTimezone(data.data.timezone);
      setLocation(data.data.location ?? '');
      setAiProvider(data.data.aiProvider ?? 'OPENAI');
    }
  }, [data]);

  // Auto-detect timezone on first load if not set
  useEffect(() => {
    if (data?.data && data.data.timezone === null && !tzAutoDetected) {
      const detected = getBrowserTimezone();
      setTimezone(detected);
      setTzAutoDetected(true);
      mutation.mutate({ timezone: detected });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, tzAutoDetected]);

  const mutation = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      apiFetch('/users/me/settings', { method: 'PUT', body: JSON.stringify(body) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['settings'] });
    },
  });

  const darkModeMutation = useMutation({
    mutationFn: (dark: boolean) =>
      apiFetch('/users/me/settings', { method: 'PUT', body: JSON.stringify({ darkMode: dark }) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['settings'] });
    },
  });

  function handleSaveAiKey(provider: AiProvider, key: string) {
    if (!key.trim()) return;
    const keyMap: Record<AiProvider, string> = {
      OPENAI: 'openaiApiKey',
      ANTHROPIC: 'anthropicApiKey',
      GEMINI: 'geminiApiKey',
    };
    mutation.mutate({ [keyMap[provider]]: key.trim() });
    if (provider === 'OPENAI') setOpenaiKey('');
    if (provider === 'ANTHROPIC') setAnthropicKey('');
    if (provider === 'GEMINI') setGeminiKey('');
  }

  function handleSwitchProvider(provider: AiProvider) {
    setAiProvider(provider);
    mutation.mutate({ aiProvider: provider });
  }


  function handleToggleDarkMode() {
    const newDark = !isDark;
    toggle();
    darkModeMutation.mutate(newDark);
  }

  if (isLoading) {
    return <div className="flex justify-center py-12"><Spinner /></div>;
  }

  return (
    <div className="space-y-6">
      <Card className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-semibold">Dark Mode</h2>
            <p className="text-sm text-gray-500 dark:text-gray-400">Switch between light and dark theme</p>
          </div>
          <button
            onClick={handleToggleDarkMode}
            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
              isDark ? 'bg-indigo-600' : 'bg-gray-300 dark:bg-gray-600'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 rounded-full bg-white transition-transform ${
                isDark ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      </Card>

      <Card className="space-y-4">
        <div className="flex items-center gap-1.5">
          <h2 className="font-semibold">AI Provider</h2>
          <AiProviderInfoPopover />
        </div>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Choose the AI provider for workout generation, programs, progressive overload and coaching. Bring your own API key (BYOAI).
        </p>

        <div className="flex gap-1.5 flex-wrap">
          {AI_PROVIDERS.map(({ value, label }) => (
            <button
              key={value}
              onClick={() => handleSwitchProvider(value)}
              className={`rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${
                aiProvider === value
                  ? 'bg-indigo-600 text-white'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-gray-700 dark:text-gray-300 dark:hover:bg-gray-600'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="space-y-3">
          {/* OpenAI */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium">OpenAI</span>
              {data?.data.hasOpenaiKey && <span className="text-xs text-indigo-600 bg-indigo-50 dark:bg-indigo-950 px-1.5 py-0.5 rounded">Configured</span>}
            </div>
            <form onSubmit={(e) => { e.preventDefault(); handleSaveAiKey('OPENAI', openaiKey); }} className="flex gap-2">
              <Input
                placeholder={data?.data.hasOpenaiKey ? 'Enter new key to replace' : 'sk-...'}
                type="password"
                value={openaiKey}
                onChange={(e) => setOpenaiKey(e.target.value)}
                className="flex-1"
              />
              <Button type="submit" size="sm" isLoading={mutation.isPending} disabled={!openaiKey.trim()}>
                Save
              </Button>
            </form>
          </div>

          {/* Anthropic */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium">Anthropic</span>
              {data?.data.hasAnthropicKey && <span className="text-xs text-indigo-600 bg-indigo-50 dark:bg-indigo-950 px-1.5 py-0.5 rounded">Configured</span>}
            </div>
            <form onSubmit={(e) => { e.preventDefault(); handleSaveAiKey('ANTHROPIC', anthropicKey); }} className="flex gap-2">
              <Input
                placeholder={data?.data.hasAnthropicKey ? 'Enter new key to replace' : 'sk-ant-...'}
                type="password"
                value={anthropicKey}
                onChange={(e) => setAnthropicKey(e.target.value)}
                className="flex-1"
              />
              <Button type="submit" size="sm" isLoading={mutation.isPending} disabled={!anthropicKey.trim()}>
                Save
              </Button>
            </form>
          </div>

          {/* Gemini */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium">Google Gemini</span>
              {data?.data.hasGeminiKey && <span className="text-xs text-indigo-600 bg-indigo-50 dark:bg-indigo-950 px-1.5 py-0.5 rounded">Configured</span>}
            </div>
            <form onSubmit={(e) => { e.preventDefault(); handleSaveAiKey('GEMINI', geminiKey); }} className="flex gap-2">
              <Input
                placeholder={data?.data.hasGeminiKey ? 'Enter new key to replace' : 'AI...'}
                type="password"
                value={geminiKey}
                onChange={(e) => setGeminiKey(e.target.value)}
                className="flex-1"
              />
              <Button type="submit" size="sm" isLoading={mutation.isPending} disabled={!geminiKey.trim()}>
                Save
              </Button>
            </form>
          </div>
        </div>
      </Card>

      <Card className="space-y-4">
        <h2 className="font-semibold">Units</h2>
        <div className="flex gap-2">
          {(['METRIC', 'IMPERIAL'] as const).map((unit) => (
            <button
              key={unit}
              onClick={() => { setPreferredUnits(unit); mutation.mutate({ preferredUnits: unit }); }}
              aria-pressed={preferredUnits === unit}
              className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
                preferredUnits === unit
                  ? 'bg-indigo-600 text-white'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-gray-700 dark:text-gray-300 dark:hover:bg-gray-600'
              }`}
            >
              {unit === 'METRIC' ? 'Metric (kg, cm)' : 'Imperial (lbs, in)'}
            </button>
          ))}
        </div>
      </Card>

      <Card className="space-y-4">
        <h2 className="font-semibold">Timezone & Location</h2>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Set your timezone for accurate date handling. Location is optional.
        </p>
        <div className="space-y-3">
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Timezone
            </label>
            <TimezoneCombobox value={timezone} onChange={(tz) => { setTimezone(tz); if (tz) mutation.mutate({ timezone: tz }); }} />
            {timezone && (
              <p className="mt-1 text-xs text-gray-400 dark:text-gray-500">
                Current: {formatTimezoneLabel(timezone)}
              </p>
            )}
          </div>
          <Input
            label="Location"
            placeholder="e.g. New York, NY"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            onBlur={() => mutation.mutate({ location: location.trim() || null })}
          />
        </div>
      </Card>


      <p className="text-center text-xs text-gray-500 dark:text-gray-400" aria-live="polite">
        {mutation.isPending ? 'Saving…' : mutation.isSuccess ? 'Saved' : 'Changes save as you make them.'}
      </p>

      <div>
        <ExportCard />
      </div>

      <div>
        <ImportCard />
      </div>

      <div>
        {/* Follows the SAVED unit, not the toggle's local state, so this stays
            consistent with what the in-workout PlateCalculator reads. */}
        <PlateSettingsCard isImperial={data?.data?.preferredUnits === 'IMPERIAL'} />
      </div>

      <div>
        <WatchReminderCard />
      </div>

      <div>
        {/* Renders nothing outside the native iOS shell. */}
        <ServerSettingsCard />
      </div>

      <div>
        <RestartTutorialCard />
      </div>

      <div>
        <FeedbackCard />
      </div>
    </div>
  );
}

// ─── Photos Tab ───────────────────────────────────────────────

function PhotoCard({ photo, onDelete, onView }: { photo: ProgressPhotoMeta; onDelete: (id: string) => void; onView: (url: string, photo: ProgressPhotoMeta) => void }) {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function loadImage() {
      try {
        const res = await fetch(getApiUrl() + '/progress-photos/' + photo.id + '/image', {
          headers: { Authorization: 'Bearer ' + getAccessToken() },
        });
        if (!res.ok) throw new Error('Failed to load image');
        const blob = await res.blob();
        if (!cancelled) {
          setImageUrl(URL.createObjectURL(blob));
        }
      } catch {
        // silently fail
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    loadImage();
    return () => {
      cancelled = true;
    };
  }, [photo.id]);

  useEffect(() => {
    return () => {
      if (imageUrl) URL.revokeObjectURL(imageUrl);
    };
  }, [imageUrl]);

  return (
    <div className="rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
      <button
        type="button"
        onClick={() => imageUrl && onView(imageUrl, photo)}
        className="aspect-square w-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center cursor-pointer"
        disabled={!imageUrl}
      >
        {loading ? (
          <Spinner />
        ) : imageUrl ? (
          <img src={imageUrl} alt="Progress" className="w-full h-full object-cover" />
        ) : (
          <p className="text-xs text-gray-400">Failed to load</p>
        )}
      </button>
      <div className="p-2">
        <p className="text-xs font-medium">{photoDay(photo.takenAt)}</p>
        {photo.notes && (
          <p className="text-xs text-gray-500 dark:text-gray-400 truncate">{photo.notes}</p>
        )}
        {confirmDelete ? (
          <div className="flex gap-1 mt-1">
            <button
              onClick={() => onDelete(photo.id)}
              className="text-xs text-red-600 hover:underline"
            >
              Confirm
            </button>
            <button
              onClick={() => setConfirmDelete(false)}
              className="text-xs text-gray-500 hover:underline"
            >
              Cancel
            </button>
          </div>
        ) : (
          <button aria-label="Delete"
            onClick={() => setConfirmDelete(true)}
            className="mt-1 p-1 text-gray-400 hover:text-red-500 transition-colors"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}

export function PhotosTab() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [takenAt, setTakenAt] = useState(todayString());
  const [photoNotes, setPhotoNotes] = useState('');
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [lightbox, setLightbox] = useState<{ url: string; photo: ProgressPhotoMeta } | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['progress-photos', page],
    queryFn: () =>
      apiFetch<{ data: ProgressPhotoMeta[]; meta: { page: number; totalPages: number } }>(
        `/progress-photos?page=${page}&limit=12`,
      ),
  });

  const uploadMutation = useMutation({
    mutationFn: (body: { takenAt: string; notes?: string; image: string }) =>
      apiFetch('/progress-photos', { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['progress-photos'] });
      setImageBase64(null);
      setPhotoNotes('');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/progress-photos/${id}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['progress-photos'] }),
  });

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setCompressing(true);
    try {
      const base64 = await compressImage(file);
      setImageBase64(base64);
    } catch {
      // ignore
    } finally {
      setCompressing(false);
    }
  }

  function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!imageBase64) return;
    const body: { takenAt: string; notes?: string; image: string } = {
      takenAt,
      image: imageBase64,
    };
    if (photoNotes.trim()) body.notes = photoNotes.trim();
    uploadMutation.mutate(body);
  }

  const photos = data?.data ?? [];
  const totalPages = data?.meta?.totalPages ?? 1;

  if (isLoading) {
    return <div className="flex justify-center py-12"><Spinner /></div>;
  }

  return (
    <div className="space-y-6">
      {/* Upload form */}
      <Card>
        <form onSubmit={handleUpload} className="space-y-4">
          <h3 className="font-semibold">Upload Progress Photo</h3>
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Photo</label>
            <input
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="block w-full text-sm text-gray-500 dark:text-gray-400 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-medium file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100 dark:file:bg-indigo-950 dark:file:text-indigo-300"
            />
            {compressing && <p className="text-xs text-gray-400 mt-1">Compressing image...</p>}
            {imageBase64 && !compressing && (
              <img src={imageBase64} alt="Preview" className="mt-2 h-32 rounded-lg object-cover" />
            )}
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Date</label>
            <input
              type="date"
              value={takenAt}
              max={todayString()}
              onChange={(e) => setTakenAt(e.target.value)}
              className="block w-full rounded-lg border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 dark:bg-gray-800 dark:border-gray-600 dark:text-gray-100 appearance-none [-webkit-appearance:none] [&::-webkit-date-and-time-value]:text-left"
            />
          </div>
          <Input
            label="Notes (optional)"
            value={photoNotes}
            onChange={(e) => setPhotoNotes(e.target.value)}
            placeholder="e.g. Front pose, morning"
          />
          <Button
            type="submit"
            isLoading={uploadMutation.isPending}
            disabled={!imageBase64 || compressing}
            className="w-full"
          >
            Upload Photo
          </Button>
          {uploadMutation.isSuccess && (
            <p className="text-sm text-indigo-600 text-center">Photo uploaded!</p>
          )}
          {uploadMutation.isError && (
            <p className="text-sm text-red-600 text-center">
              {(uploadMutation.error as any)?.message || 'Failed to upload photo'}
            </p>
          )}
        </form>
      </Card>

      {/* Gallery */}
      {photos.length > 0 ? (
        <div>
          <div className="grid grid-cols-2 gap-3">
            {photos.map((photo) => (
              <PhotoCard
                key={photo.id}
                photo={photo}
                onDelete={(id) => deleteMutation.mutate(id)}
                onView={(url, p) => setLightbox({ url, photo: p })}
              />
            ))}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 mt-4">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
              >
                Prev
              </Button>
              <span className="text-sm text-gray-500 dark:text-gray-400">
                {page} / {totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
              >
                Next
              </Button>
            </div>
          )}
        </div>
      ) : (
        <Card>
          <p className="text-sm text-gray-400 dark:text-gray-500 text-center py-4">
            No progress photos yet. Upload your first one above!
          </p>
        </Card>
      )}

      {/* Photo viewer: a sheet, like every other overlay (it was a
          `fixed inset-0 z-50` div under the floating chrome). */}
      <Sheet
        open={lightbox != null}
        onClose={() => setLightbox(null)}
        detents={['full']}
        title={lightbox ? photoDay(lightbox.photo.takenAt) : undefined}
        description={lightbox?.photo.notes ?? undefined}
        ariaLabel="Progress photo"
      >
        {lightbox && (
          <img src={lightbox.url} alt={`Progress photo, ${photoDay(lightbox.photo.takenAt)}`} className="mx-auto max-h-full w-auto rounded-2xl object-contain" />
        )}
      </Sheet>
    </div>
  );
}

/** A photo's day as stored (slice; parsing the timestamp shifts it a day west of UTC). */
function photoDay(takenAt: string) {
  const [y, m, d] = String(takenAt).slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

// ─── Watch Reminder Card ──────────────────────────────────────
// Mirrors WATCH_REMINDER_KEY in workouts/[id]/page.tsx. Exists so the
// "Don't remind me again" link in that banner is reversible.

const WATCH_REMINDER_KEY = 'fittrackr_watch_reminder';

function WatchReminderCard() {
  const [enabled, setEnabled] = useState(true);

  useEffect(() => {
    try { setEnabled(localStorage.getItem(WATCH_REMINDER_KEY) !== 'off'); } catch { /* ignore */ }
  }, []);

  function toggle() {
    const next = !enabled;
    setEnabled(next);
    try {
      if (next) localStorage.removeItem(WATCH_REMINDER_KEY);
      else localStorage.setItem(WATCH_REMINDER_KEY, 'off');
    } catch { /* ignore */ }
  }

  return (
    <Card className="flex items-center gap-4">
      <div className="flex-1 min-w-0">
        <h3 className="font-semibold">Start-your-watch reminder</h3>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Show a reminder to start your watch when you start a workout.
        </p>
      </div>
      {/* Knob is a padded flex child with an inline offset, not an absolutely
          positioned span: `absolute` with no `left` resolves against the static
          position, which pushed the knob outside the track. */}
      <button
        type="button"
        onClick={toggle}
        role="switch"
        aria-checked={enabled}
        aria-label="Start-your-watch reminder"
        className={`shrink-0 flex items-center h-6 w-11 rounded-full p-0.5 transition-colors ${
          enabled ? 'bg-indigo-600' : 'bg-gray-300 dark:bg-gray-600'
        }`}
      >
        <span
          className="block h-5 w-5 rounded-full bg-white shadow-sm transition-transform"
          style={{ transform: `translateX(${enabled ? 20 : 0}px)` }}
        />
      </button>
    </Card>
  );
}

// ─── Plate Settings Card ──────────────────────────────────────

interface PlateConfig {
  // perSide=false means the load goes on ONE side (sled, some machines), so the
  // calculator doesn't halve the target. Absent means true — a normal barbell.
  bars: Array<{ name: string; weightKg: number; perSide?: boolean }>;
  defaultBarIndex: number;
  platesKg: number[];
  platesLbs: number[];
}

const DEFAULT_PLATE_CONFIG: PlateConfig = {
  bars: [
    { name: 'Standard Bar', weightKg: 20.41 },
    { name: 'EZ Bar', weightKg: 6.8 },
    { name: "Women's Bar", weightKg: 15 },
    { name: 'No Bar', weightKg: 0 },
    { name: 'Sled', weightKg: 0, perSide: false },
  ],
  defaultBarIndex: 0,
  platesKg: [25, 20, 15, 10, 5, 2.5, 1.25],
  platesLbs: [45, 35, 25, 10, 5, 2.5, 1.25],
};

const ALL_PLATES_KG = [25, 20, 15, 10, 5, 2.5, 1.25];
const ALL_PLATES_LBS = [45, 35, 25, 10, 5, 2.5, 1.25];

const PLATE_CONFIG_KEY = 'fittrackr_plate_config';

function loadPlateConfig(): PlateConfig {
  try {
    if (typeof window === 'undefined') return DEFAULT_PLATE_CONFIG;
    const raw = localStorage.getItem(PLATE_CONFIG_KEY);
    if (!raw) return DEFAULT_PLATE_CONFIG;
    return JSON.parse(raw) as PlateConfig;
  } catch {
    return DEFAULT_PLATE_CONFIG;
  }
}

function PlateSettingsCard({ isImperial }: { isImperial: boolean }) {
  const [config, setConfig] = useState<PlateConfig>(DEFAULT_PLATE_CONFIG);
  // Bar weights are stored in kg but edited in the user's unit. Keep the raw
  // keystrokes in a draft so converting on every change can't mangle typing.
  const [barDrafts, setBarDrafts] = useState<Record<number, string>>({});

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setConfig(loadPlateConfig());
    }
  }, []);

  // Switching units invalidates any in-progress edit.
  useEffect(() => {
    setBarDrafts({});
  }, [isImperial]);

  const unitLabel = isImperial ? 'lbs' : 'kg';
  const toDisplay = (kg: number) => (isImperial ? kgToLbs(kg) : kg);

  function save(next: PlateConfig) {
    setConfig(next);
    if (typeof window !== 'undefined') {
      localStorage.setItem(PLATE_CONFIG_KEY, JSON.stringify(next));
    }
  }

  function handleBarNameChange(index: number, name: string) {
    const bars = config.bars.map((b, i) => (i === index ? { ...b, name } : b));
    save({ ...config, bars });
  }

  function handleBarWeightCommit(index: number, raw: string) {
    setBarDrafts((d) => {
      const next = { ...d };
      delete next[index];
      return next;
    });
    const displayVal = parseFloat(raw) || 0;
    // Display rounds to 1 decimal, so converting an unchanged value back would
    // drift the stored kg (15 kg → 33.1 lb → 15.01 kg). Blur without an edit
    // must be a no-op.
    if (displayVal === toDisplay(config.bars[index].weightKg)) return;
    const weightKg = isImperial ? Math.round(lbsToKg(displayVal) * 100) / 100 : displayVal;
    const bars = config.bars.map((b, i) => (i === index ? { ...b, weightKg } : b));
    save({ ...config, bars });
  }

  function handleSetDefault(index: number) {
    save({ ...config, defaultBarIndex: index });
  }

  function handleDeleteBar(index: number) {
    const bars = config.bars.filter((_, i) => i !== index);
    const defaultBarIndex = config.defaultBarIndex >= bars.length
      ? Math.max(0, bars.length - 1)
      : config.defaultBarIndex === index
        ? 0
        : config.defaultBarIndex > index
          ? config.defaultBarIndex - 1
          : config.defaultBarIndex;
    save({ ...config, bars, defaultBarIndex });
  }

  function handleAddBar() {
    // 20.41 kg == 45 lb, so a new bar reads as a round number in either unit.
    save({ ...config, bars: [...config.bars, { name: 'Custom Bar', weightKg: isImperial ? 20.41 : 20 }] });
  }

  function handleToggleSides(index: number) {
    const bars = config.bars.map((b, i) =>
      i === index ? { ...b, perSide: b.perSide === false } : b,
    );
    save({ ...config, bars });
  }

  function togglePlateKg(plate: number) {
    const has = config.platesKg.includes(plate);
    const platesKg = has
      ? config.platesKg.filter((p) => p !== plate)
      : [...config.platesKg, plate].sort((a, b) => b - a);
    save({ ...config, platesKg });
  }

  function togglePlateLbs(plate: number) {
    const has = config.platesLbs.includes(plate);
    const platesLbs = has
      ? config.platesLbs.filter((p) => p !== plate)
      : [...config.platesLbs, plate].sort((a, b) => b - a);
    save({ ...config, platesLbs });
  }

  return (
    <Card className="space-y-6">
      <div>
        <h3 className="font-semibold">Plate Calculator</h3>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Configure bars and available plates for the plate calculator.
        </p>
      </div>

      <div className="space-y-3">
        <h4 className="text-sm font-medium text-gray-700 dark:text-gray-300">Bar Presets</h4>
        <div className="space-y-2">
          {config.bars.map((bar, i) => (
            <div key={i} className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleSetDefault(i)}
                className={`shrink-0 h-4 w-4 rounded-full border-2 transition-colors ${
                  config.defaultBarIndex === i
                    ? 'border-indigo-600 bg-indigo-600'
                    : 'border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800'
                }`}
                aria-label={`Set ${bar.name} as default`}
              />
              <input
                type="text"
                value={bar.name}
                onChange={(e) => handleBarNameChange(i, e.target.value)}
                className="flex-1 min-w-0 rounded-lg border border-gray-300 dark:border-gray-600 px-2 py-1.5 text-sm bg-white dark:bg-gray-800 dark:text-gray-100 focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500"
              />
              <div className="flex items-center gap-1 shrink-0">
                <input
                  type="number"
                  inputMode="decimal"
                  value={barDrafts[i] ?? String(toDisplay(bar.weightKg))}
                  step={isImperial ? '0.1' : '0.01'}
                  min="0"
                  onChange={(e) => setBarDrafts((d) => ({ ...d, [i]: e.target.value }))}
                  onBlur={(e) => handleBarWeightCommit(i, e.target.value)}
                  className="w-20 rounded-lg border border-gray-300 dark:border-gray-600 px-2 py-1.5 text-sm bg-white dark:bg-gray-800 dark:text-gray-100 focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500"
                />
                <span className="text-xs text-gray-400 dark:text-gray-500 w-7">{unitLabel}</span>
              </div>
              <button
                type="button"
                onClick={() => handleToggleSides(i)}
                className={`shrink-0 px-2 py-1 rounded-md text-xs font-medium transition-colors ${
                  bar.perSide === false
                    ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                    : 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400'
                }`}
                title={
                  bar.perSide === false
                    ? 'Loads one side only — the calculator will not halve the target'
                    : 'Loads both sides — the calculator splits the target in half'
                } aria-label={
                  bar.perSide === false
                    ? 'Loads one side only — the calculator will not halve the target'
                    : 'Loads both sides — the calculator splits the target in half'
                }
              >
                {bar.perSide === false ? '1 side' : '2 sides'}
              </button>
              <button
                type="button"
                onClick={() => handleDeleteBar(i)}
                disabled={config.bars.length <= 1}
                className="shrink-0 p-1.5 text-gray-400 hover:text-red-500 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                aria-label={`Delete ${bar.name}`}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={handleAddBar}
          className="text-sm text-indigo-600 dark:text-indigo-400 hover:underline"
        >
          + Add Bar
        </button>
      </div>

      <div className="space-y-2">
        <h4 className="text-sm font-medium text-gray-700 dark:text-gray-300">
          Available Plates ({unitLabel})
        </h4>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          Which plates you actually have on the rack, per side.
        </p>
        <div className="flex flex-wrap gap-2">
          {(isImperial ? ALL_PLATES_LBS : ALL_PLATES_KG).map((plate) => {
            const active = (isImperial ? config.platesLbs : config.platesKg).includes(plate);
            return (
              <button
                key={plate}
                type="button"
                onClick={() => (isImperial ? togglePlateLbs(plate) : togglePlateKg(plate))}
                className={`rounded-full px-3 py-1 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-indigo-600 text-white'
                    : 'bg-gray-100 text-gray-500 hover:bg-gray-200 dark:bg-gray-700 dark:text-gray-400 dark:hover:bg-gray-600'
                }`}
              >
                {plate}
              </button>
            );
          })}
        </div>
      </div>
    </Card>
  );
}

// ─── Import Card ───────────────────────────────────────────────

function ImportCard() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [csvText, setCsvText] = useState<string | null>(null);
  const [summary, setSummary] = useState<{ workoutsCreated: number; setsCreated: number; exercisesCreated: number; skipped: number } | null>(null);
  const [error, setError] = useState('');
  const [importing, setImporting] = useState(false);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setSummary(null);
    setError('');
    const reader = new FileReader();
    reader.onload = (ev) => setCsvText(ev.target?.result as string);
    reader.readAsText(file);
  }

  async function handleImport() {
    if (!csvText) return;
    setImporting(true);
    setError('');
    try {
      const res = await apiFetch<{ data: { workoutsCreated: number; setsCreated: number; exercisesCreated: number; skipped: number } }>(
        '/workouts/import-csv',
        { method: 'POST', body: JSON.stringify({ csv: csvText }) },
      );
      setSummary(res.data);
      setCsvText(null);
      setFileName(null);
    } catch (err: any) {
      setError(err.message || 'Import failed');
    } finally {
      setImporting(false);
    }
  }

  return (
    <Card className="space-y-4">
      <h3 className="font-semibold">Import Workouts</h3>
      <p className="text-sm text-gray-500 dark:text-gray-400">
        Upload a CSV export from your previous fitness app to import your workout history.
      </p>
      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        className="flex w-full items-center justify-center gap-2 rounded-lg border-2 border-dashed border-gray-300 dark:border-gray-600 px-4 py-4 text-sm transition-colors hover:border-indigo-400 hover:bg-indigo-50/50 dark:hover:border-indigo-500 dark:hover:bg-indigo-950/20"
      >
        <span className="font-medium text-gray-700 dark:text-gray-300">
          {fileName ? fileName : 'Click to select a CSV file'}
        </span>
      </button>
      <input ref={fileInputRef} type="file" accept=".csv" className="hidden" onChange={handleFileChange} />
      {csvText && (
        <Button variant="outline" onClick={handleImport} isLoading={importing} className="w-full">
          Import Workouts
        </Button>
      )}
      {summary && (
        <p className="text-sm text-green-600 dark:text-green-400">
          Imported {summary.workoutsCreated} workout{summary.workoutsCreated !== 1 ? 's' : ''},{' '}
          {summary.setsCreated} {summary.setsCreated === 1 ? 'set' : 'sets'}
          {summary.skipped > 0 ? ` (${summary.skipped} sessions skipped — already imported)` : ''}
        </p>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}
    </Card>
  );
}

// ─── Export Card ───────────────────────────────────────────────

function ExportCard() {
  const [from, setFrom] = useState(addDays(todayString(), -30));
  const [to, setTo] = useState(todayString());
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');

  /**
   * The CSV is built by the SERVER, one row per set.
   *
   * It used to be assembled here from `/workouts/range`, which returns a set
   * COUNT and no sets — so every export ever produced read "Sets: 0" on every
   * row and contained no exercises, reps or loads at all. Moving it to the
   * API also puts the quoting somewhere it can be tested, which is the half
   * of this codebase that has tests.
   */
  async function handleExport() {
    setExporting(true);
    setError('');
    try {
      const csv = await apiFetch<string>(
        `/workouts/export?from=${from}&to=${to}`,
        { responseType: 'text' },
      );

      // Header row only (after the BOM) means the range held nothing. Said
      // here rather than downloading an empty file the athlete has to open to
      // discover is empty.
      const rows = csv.split('\n').map((r) => r.trim()).filter(Boolean);
      if (rows.length <= 1) {
        setError('No workouts found for this date range.');
        return;
      }

      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `fittrackr-${from}-to-${to}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setError(err.message || 'Export failed');
    } finally {
      setExporting(false);
    }
  }

  return (
    <Card className="space-y-4">
      <h3 className="font-semibold">Export Workouts</h3>
      <p className="text-sm text-gray-500 dark:text-gray-400">
        Download your workout history as a CSV file — one row per set, with
        the exercise, reps, weight and RPE.
      </p>
      <div className="flex gap-2 items-end overflow-hidden">
        <div className="flex-1 min-w-0">
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">From</label>
          <input
            type="date"
            value={from}
            max={to}
            onChange={(e) => setFrom(e.target.value)}
            className="block w-full rounded-lg border border-gray-300 px-2 py-2 text-sm shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 dark:bg-gray-800 dark:border-gray-600 dark:text-gray-100 appearance-none [-webkit-appearance:none] [&::-webkit-date-and-time-value]:text-left"
          />
        </div>
        <div className="flex-1 min-w-0">
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">To</label>
          <input
            type="date"
            value={to}
            max={todayString()}
            onChange={(e) => setTo(e.target.value)}
            className="block w-full rounded-lg border border-gray-300 px-2 py-2 text-sm shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 dark:bg-gray-800 dark:border-gray-600 dark:text-gray-100 appearance-none [-webkit-appearance:none] [&::-webkit-date-and-time-value]:text-left"
          />
        </div>
      </div>
      <Button variant="outline" onClick={handleExport} isLoading={exporting} className="w-full">
        Export to CSV
      </Button>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </Card>
  );
}

// ─── Restart Tutorial Card ────────────────────────────────────

function RestartTutorialCard() {
  return (
    <Card className="space-y-3">
      <h3 className="font-semibold">App Tutorial</h3>
      <p className="text-sm text-gray-500 dark:text-gray-400">
        Take a guided tour of FitTrackr&apos;s features.
      </p>
      <Button
        variant="outline"
        onClick={() => {
          localStorage.removeItem('FitTrackr-tutorial-complete');
          window.dispatchEvent(new CustomEvent('tutorial-restart'));
        }}
        className="w-full"
      >
        <GraduationCap className="h-4 w-4 mr-2" />
        Restart Tutorial
      </Button>
    </Card>
  );
}

// ─── Feedback Card ────────────────────────────────────────────

function FeedbackCard() {
  return (
    <Card className="space-y-3">
      <h3 className="font-semibold">Send Feedback</h3>
      <p className="text-sm text-gray-500 dark:text-gray-400">
        Found a bug or have a feature request? We&apos;d love to hear from you.
      </p>
      <Button
        variant="outline"
        onClick={() => {
          window.location.href = 'mailto:fittrackr@geehive.com?subject=FitTrackr Feedback';
        }}
        className="w-full"
      >
        <MessageSquare className="h-4 w-4 mr-2" />
        Send Feedback
      </Button>
    </Card>
  );
}
