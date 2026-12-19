'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, BarChart3, Calendar, Check, MoreHorizontal, Pencil, RotateCcw, Sparkles, Trash2 } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { Spinner } from '@/components/ui/Spinner';
import { SwipeRow } from '@/components/ui/SwipeRow';
import { MenuRow } from '@/components/ui/MenuRow';
import { GenerateProgramSheet, nextMonday } from '@/components/plan/GenerateProgramSheet';
import { DAY_NAMES, ProgramDaySheet } from '@/components/plan/ProgramDaySheet';
import { programSchedule } from '@/lib/program-schedule';
import { invalidatePrograms, useProgramEdit } from '@/lib/use-program-edit';
import { addDays, todayString } from '@/lib/utils';
import { useFeedback } from '@/providers/FeedbackProvider';
import { WORKOUT_TYPE_LABELS } from '@fittrackr/shared';
import type { Program, ProgramData, ProgramEdit, Workout } from '@fittrackr/shared';

const DAY_ABBR = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** What the AI edit preview returns. Nothing here has been saved. */
interface AiEditPlan {
  summary: string;
  edits: Array<Record<string, any>>;
  preview: Array<{ op: string; matched: number; warning?: string }>;
  rejected?: string[];
  error?: string;
}

/** One edit, in words. The counts come from the server's dry run. */
function describeEdit(edit: Record<string, any>, matched: number): string {
  const scope = Array.isArray(edit.weeks) && edit.weeks.length
    ? `week${edit.weeks.length > 1 ? 's' : ''} ${edit.weeks.join(', ')}`
    : 'every week';
  switch (edit.op) {
    case 'replaceExercise':
      return `${edit.from} → ${edit.to?.name} in ${scope}`;
    case 'setExerciseFields': {
      const bits = ['sets', 'reps', 'rpe', 'notes'].filter((k) => edit[k] !== undefined).map((k) => `${k} ${edit[k]}`).join(', ');
      return `${edit.name}: ${bits} in ${scope} (${matched})`;
    }
    case 'removeExercise':
      return `Remove ${edit.name} from ${scope} (${matched})`;
    case 'setDay':
      return `Rewrite ${DAY_NAMES[(edit.dayOfWeek ?? 1) - 1]} in ${scope}`;
    case 'setWeekNote':
      return `Note on week ${edit.weekNumber}`;
    default:
      return `${edit.op} (${matched})`;
  }
}

type DayState = 'done' | 'missed' | 'today' | 'upcoming' | 'before';

/**
 * The first day the program could have been trained: the chosen start date,
 * or — for programs made before start dates existed — the day it was
 * created. Days before it are blank, not "missed" (Round 3, I).
 */
export function programFirstDay(p: Pick<Program, 'startsOn' | 'createdAt'>): string {
  if (p.startsOn) return p.startsOn;
  return new Date(p.createdAt).toLocaleDateString('en-CA');
}

/** Short day-cell labels that fit a 1/7-width cell (no "Uppe", "Lowe"). */
const SHORT_TYPE: Record<string, string> = {
  PUSH: 'Push', PULL: 'Pull', LEGS: 'Legs', UPPER: 'Upper', LOWER: 'Lower',
  FULL_BODY: 'Full', CARDIO: 'Cardio', CUSTOM: 'Other',
};

/**
 * Plan › Program (Round 2, F.2).
 *
 * Each program opens on the CURRENT week with today's day highlighted; the
 * day strip shows done / missed / today / upcoming; a day opens in a half
 * sheet (view, Start through the preview, swap, edit). The selected day is
 * kept when paging weeks. Program actions — Rename, Restart, Archive, Delete
 * — live in a labelled ••• menu; delete asks once, in a sheet that says the
 * logged sessions stay.
 */
export default function ProgramsView() {
  const [generating, setGenerating] = useState(false);
  const { data, isLoading } = useQuery({
    queryKey: ['programs'],
    queryFn: () => apiFetch<{ data: Program[] }>('/programs'),
  });

  // Today's "Next block" lands here with ?next=<id>: open the generator.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has('next')) setGenerating(true);
  }, []);

  const programs = data?.data ?? [];
  // Current first, then archived, newest first within each.
  const sorted = [...programs].sort((a, b) => Number(b.isActive) - Number(a.isActive));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-gray-500 dark:text-gray-400">Your training blocks</p>
        <Button onClick={() => setGenerating(true)} className="gap-1.5" data-tutorial="program-generator">
          <Sparkles className="h-4 w-4" /> New program
        </Button>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-8"><Spinner /></div>
      ) : programs.length === 0 ? (
        <Card className="py-10 text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-500/10">
            <Calendar className="h-6 w-6 text-indigo-500" />
          </div>
          <p className="font-semibold">No program yet</p>
          <p className="mt-1 text-sm text-gray-500">An AI-built block, laid out week by week, that you can edit.</p>
          <Button className="mt-4" onClick={() => setGenerating(true)}><Sparkles className="h-4 w-4" /> Build one</Button>
        </Card>
      ) : (
        <div className="space-y-3">
          {sorted.map((p) => <ProgramCard key={p.id} program={p} />)}
        </div>
      )}

      <GenerateProgramSheet open={generating} onClose={() => setGenerating(false)} />
    </div>
  );
}

function ProgramCard({ program: p }: { program: Program }) {
  const qc = useQueryClient();
  const { toast } = useFeedback();
  const edit = useProgramEdit();
  const pd = p.programData as ProgramData;
  const sched = programSchedule(p);
  const today = todayString();
  const nWeeks = pd.weeks?.length ?? 1;
  const homeIdx = Math.min(nWeeks - 1, Math.max(0, sched.currentWeek - 1));

  const [weekIdx, setWeekIdx] = useState(homeIdx);
  // Selected day survives paging weeks; null = none. Opens on today's.
  const [selDow, setSelDow] = useState<number | null>(sched.status === 'active' ? sched.todayDow : null);
  const [dayOpen, setDayOpen] = useState<number | null>(null);
  const [menu, setMenu] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [asking, setAsking] = useState(false);

  const week = pd.weeks?.[weekIdx];
  const weekNumber = week?.weekNumber ?? weekIdx + 1;
  const weekStart = p.startDate ? addDays(p.startDate, (weekNumber - 1) * 7) : null;
  const weekEnd = weekStart ? addDays(weekStart, 6) : null;

  // This week's sessions, to mark days done / missed. Keyed under 'workouts'
  // so a delete-with-Undo anywhere strips them here too.
  const { data: wk } = useQuery({
    queryKey: ['workouts', weekStart, weekEnd],
    queryFn: () => apiFetch<{ data: Workout[] }>(`/workouts?from=${weekStart}&to=${weekEnd}&limit=100`),
    enabled: !!weekStart,
  });

  function dayDate(dow: number) {
    return weekStart ? addDays(weekStart, dow - 1) : today;
  }
  function stateOf(dow: number): DayState {
    const date = dayDate(dow);
    const day = week?.days.find((d) => d.dayOfWeek === dow);
    const done = (wk?.data ?? []).some((w) => {
      if (!w.completedAt) return false;
      if (w.programId === p.id && w.programWeek === weekNumber && w.programDay === dow) return true;
      // Logged that day without the link (started from the calendar, or
      // before workouts were stamped): same date and same type counts.
      return String(w.logDate).slice(0, 10) === date && day != null && w.workoutType === day.workoutType;
    });
    if (done) return 'done';
    if (date < programFirstDay(p)) return 'before';
    if (date === today) return 'today';
    if (date < today) return 'missed';
    return 'upcoming';
  }

  const statusChip =
    p.isActive && sched.status === 'completed' ? { text: 'Complete', cls: 'bg-emerald-500/15 text-emerald-700 dark:text-done' }
    : p.isActive && sched.status === 'upcoming' ? { text: `Starts ${p.startsOn ?? p.startDate ?? ''}`.trim(), cls: 'bg-gray-500/15 text-gray-600 dark:text-gray-300' }
    : p.isActive ? { text: `Week ${sched.currentWeek} of ${p.durationWeeks}${sched.week?.isDeload ? ' · Deload' : ''}`, cls: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300' }
    : { text: 'Archived', cls: 'bg-gray-500/15 text-gray-600 dark:text-gray-300' };

  async function update(body: Record<string, unknown>, message: string) {
    try {
      await apiFetch(`/programs/${p.id}`, { method: 'PATCH', body: JSON.stringify(body) });
      invalidatePrograms(qc);
      toast({ message, tone: 'success' });
      return true;
    } catch (e) {
      toast({ message: (e as Error)?.message || 'Could not update the program.', tone: 'error' });
      return false;
    }
  }

  // Swipe-left on the card header: Archive · Delete (Round 2, C); the •••
  // menu is the tap equivalent.
  const header = (
    <div className="flex items-center gap-2 px-4 py-3" style={{ background: 'var(--surface)' }}>
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{p.name}</p>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${statusChip.cls}`}>{statusChip.text}</span>
          <span className="text-xs text-gray-500">{p.durationWeeks} weeks</span>
        </div>
      </div>
      <Link href={`/programs/${p.id}/summary`} className="inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-semibold text-gray-600 hover:bg-black/5 dark:text-gray-300 dark:hover:bg-white/10">
        <BarChart3 className="h-3.5 w-3.5" aria-hidden /> Stats
      </Link>
      <button type="button" onClick={() => setMenu(true)} aria-label={`Options for ${p.name}`} className="rounded-full p-2 text-gray-500 hover:bg-black/5 dark:hover:bg-white/10">
        <MoreHorizontal className="h-4 w-4" />
      </button>
    </div>
  );

  return (
    <Card className="overflow-hidden p-0">
      <SwipeRow
        left={[
          { label: p.isActive ? 'Archive' : 'Activate', icon: <Archive className="h-4 w-4" />, tone: 'neutral', onClick: () => update({ isActive: !p.isActive }, p.isActive ? 'Archived' : 'Set as current program') },
          { label: 'Delete', icon: <Trash2 className="h-4 w-4" />, tone: 'destructive', onClick: () => setDeleting(true) },
        ]}
      >
        {header}
      </SwipeRow>

      {/* Weeks: deloads say so in words. */}
      {pd.weeks && pd.weeks.length > 1 && (
        <div
          className="scrollbar-none flex gap-1.5 overflow-x-auto px-4 pb-2"
          // The row scrolls; the fade says so instead of cutting a label.
          style={{ maskImage: 'linear-gradient(to right, transparent, #000 20px, #000 calc(100% - 40px), transparent)', WebkitMaskImage: 'linear-gradient(to right, transparent, #000 20px, #000 calc(100% - 40px), transparent)' }}
        >
          {pd.weeks.map((w, i) => (
            <button
              key={i}
              ref={weekIdx === i ? (el) => el?.scrollIntoView({ block: 'nearest', inline: 'center' }) : undefined}
              type="button"
              onClick={() => setWeekIdx(i)}
              aria-pressed={weekIdx === i}
              className={[
                'shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition-colors',
                weekIdx === i ? 'bg-indigo-500 text-white' : 'bg-black/5 text-gray-600 dark:bg-white/[0.06] dark:text-gray-300',
                i === homeIdx && weekIdx !== i && sched.status === 'active' ? 'ring-1 ring-indigo-400' : '',
              ].join(' ')}
            >
              Week {w.weekNumber}{w.isDeload ? ' · Deload' : ''}
            </button>
          ))}
        </div>
      )}

      {(week?.note || week?.loadMultiplier) && (
        <div className="flex items-start gap-2 px-4 pb-2">
          {week?.loadMultiplier != null && Math.round(week.loadMultiplier * 100) !== 100 && (
            <span className="shrink-0 rounded-full bg-black/5 px-2 py-0.5 text-xs font-semibold text-gray-600 dark:bg-white/[0.06] dark:text-gray-300">
              {Math.round(week.loadMultiplier * 100) - 100 > 0 ? '+' : ''}{Math.round(week.loadMultiplier * 100) - 100}% load
            </span>
          )}
          {week?.note && <p className="min-w-0 text-xs italic text-gray-500 dark:text-gray-400">{week.note}</p>}
        </div>
      )}

      {/* Days: tap opens the day sheet. */}
      <div className="grid grid-cols-7 gap-1 px-3 pb-3">
        {DAY_ABBR.map((label, i) => {
          const dow = i + 1;
          const day = week?.days.find((d) => d.dayOfWeek === dow);
          const st = stateOf(dow);
          const selected = selDow === dow;
          const tone = !day || st === 'before'
            ? 'opacity-45'
            : st === 'done' ? 'bg-emerald-500/15 text-emerald-700 dark:text-done'
            : st === 'missed' ? 'bg-rose-500/10 text-rose-600 dark:text-rose-300'
            : st === 'today' ? 'bg-indigo-500 text-white'
            : 'bg-black/[0.04] dark:bg-white/[0.05]';
          return (
            <button
              key={dow}
              type="button"
              disabled={!day}
              onClick={() => { setSelDow(dow); setDayOpen(dow); }}
              aria-label={`${DAY_NAMES[i]}${day ? `, ${WORKOUT_TYPE_LABELS[day.workoutType]}, ${st === 'before' ? 'before the start' : st}` : ', rest'}`}
              className={`flex flex-col items-center gap-0.5 rounded-xl py-2 text-center ${tone} ${selected ? 'ring-2 ring-indigo-400' : ''}`}
            >
              <span className="text-xs font-medium">{label}</span>
              {day ? (
                <span className="max-w-full truncate px-0.5 text-xs font-bold leading-tight tracking-tight">
                  {st === 'done' ? <Check className="mx-auto h-3.5 w-3.5" aria-hidden /> : SHORT_TYPE[day.workoutType] ?? WORKOUT_TYPE_LABELS[day.workoutType]}
                </span>
              ) : (
                <span className="text-xs leading-tight text-gray-400">—</span>
              )}
            </button>
          );
        })}
      </div>

      <div className="border-t border-black/[0.05] px-4 py-2.5 dark:border-white/[0.06]">
        <button type="button" onClick={() => setAsking(true)} className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600 dark:text-indigo-300">
          <Sparkles className="h-4 w-4" /> Ask AI to change this plan
        </button>
      </div>

      {dayOpen != null && week && (
        <ProgramDaySheet program={p} weekNumber={weekNumber} dayOfWeek={dayOpen} date={dayDate(dayOpen)} onClose={() => setDayOpen(null)} />
      )}

      {/* ••• menu */}
      <Sheet open={menu} onClose={() => setMenu(false)} title={p.name}>
        <div data-menu className="pb-2">
          <MenuRow icon={<Pencil className="h-4 w-4" />} label="Rename" onClick={() => { setMenu(false); setRenaming(true); }} />
          <MenuRow icon={<RotateCcw className="h-4 w-4" />} label="Restart" onClick={() => { setMenu(false); setRestarting(true); }} />
          <MenuRow
            icon={<Archive className="h-4 w-4" />}
            label={p.isActive ? 'Archive' : 'Make current'}
            onClick={() => { setMenu(false); void update({ isActive: !p.isActive }, p.isActive ? 'Archived' : 'Set as current program'); }}
          />
          <MenuRow icon={<Trash2 className="h-4 w-4" />} label="Delete" destructive onClick={() => { setMenu(false); setDeleting(true); }} />
        </div>
      </Sheet>

      {renaming && <RenameSheet program={p} onClose={() => setRenaming(false)} onSave={(name) => update({ name }, 'Renamed').then((ok) => ok && setRenaming(false))} />}

      <Sheet open={restarting} onClose={() => setRestarting(false)} title="Restart from week 1" description="Logged sessions stay in history.">
        <div className="space-y-2 pb-2">
          <Button size="lg" className="w-full" onClick={() => update({ startDate: today, isActive: true }, 'Restarted today').then(() => setRestarting(false))}>Start today</Button>
          <Button size="lg" variant="secondary" className="w-full" onClick={() => update({ startDate: nextMonday(today), isActive: true }, 'Restarts next Monday').then(() => setRestarting(false))}>Start next Monday</Button>
        </div>
      </Sheet>

      {/* The one confirm left: a program is weeks of plan, and deleting it is
          not undoable server-side. It says what survives. */}
      <Sheet
        open={deleting}
        onClose={() => setDeleting(false)}
        title={`Delete ${p.name}?`}
        description={`Your ${p.loggedSessions ?? 0} logged ${p.loggedSessions === 1 ? 'session stays' : 'sessions stay'} in history.`}
        footer={
          <div className="flex gap-2">
            <Button variant="secondary" className="flex-1" onClick={() => setDeleting(false)}>Cancel</Button>
            <Button
              variant="danger"
              className="flex-1"
              onClick={async () => {
                setDeleting(false);
                try {
                  await apiFetch(`/programs/${p.id}`, { method: 'DELETE' });
                  invalidatePrograms(qc);
                  toast({ message: 'Program deleted', tone: 'success' });
                } catch {
                  toast({ message: 'Could not delete the program.', tone: 'error' });
                }
              }}
            >
              Delete
            </Button>
          </div>
        }
      >
        <p className="pb-2 text-sm text-gray-500 dark:text-gray-400">The plan itself can’t be brought back.</p>
      </Sheet>

      {asking && (
        <AskAiSheet
          program={p}
          onClose={() => setAsking(false)}
          onApply={async (edits) => {
            const res = await edit(p, edits as ProgramEdit[], 'Applied');
            if (res) setAsking(false);
          }}
        />
      )}
    </Card>
  );
}

function RenameSheet({ program, onClose, onSave }: { program: Program; onClose: () => void; onSave: (name: string) => void }) {
  const [name, setName] = useState(program.name);
  return (
    <Sheet
      open
      onClose={onClose}
      title="Rename"
      footer={<Button size="lg" className="w-full" disabled={!name.trim()} onClick={() => onSave(name.trim().slice(0, 255))}>Save</Button>}
    >
      <input
        autoFocus
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && name.trim()) onSave(name.trim()); }}
        className="mb-2 w-full rounded-2xl border border-black/10 bg-white px-4 py-3 text-base dark:border-white/10 dark:bg-white/[0.04]"
        aria-label="Program name"
      />
    </Sheet>
  );
}

/**
 * Ask the AI to change the plan. Preview first, always; Apply saves and shows
 * "Applied · Undo". The textbox is focused on open (Round 2, F.2).
 */
function AskAiSheet({ program, onClose, onApply }: { program: Program; onClose: () => void; onApply: (edits: unknown[]) => Promise<void> }) {
  const [text, setText] = useState('');
  const [plan, setPlan] = useState<AiEditPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const t = setTimeout(() => ref.current?.focus(), 250);
    return () => clearTimeout(t);
  }, []);

  async function preview() {
    setBusy(true);
    try {
      const res = await apiFetch<{ data: AiEditPlan }>(`/programs/${program.id}/ai-edit`, { method: 'POST', body: JSON.stringify({ instruction: text }) });
      setPlan(res.data);
    } catch (e) {
      setPlan({ summary: '', edits: [], preview: [], error: (e as Error)?.message || 'Could not reach the AI. Check your API key in Settings.' });
    } finally {
      setBusy(false);
    }
  }

  const canApply = plan && !plan.error && plan.edits.some((_, i) => (plan.preview[i]?.matched ?? 0) > 0);

  return (
    <Sheet
      open
      onClose={onClose}
      title="Change this plan"
      description={program.name}
      detents={['half', 'full']}
      footer={
        canApply ? (
          <div className="flex gap-2">
            <Button variant="secondary" className="flex-1" onClick={() => setPlan(null)}>Edit request</Button>
            <Button className="flex-1" isLoading={busy} onClick={async () => { setBusy(true); await onApply(plan!.edits); setBusy(false); }}>
              <Check className="h-4 w-4" /> Apply
            </Button>
          </div>
        ) : (
          <Button size="lg" className="w-full" isLoading={busy} disabled={text.trim().length < 3} onClick={preview}>
            {!busy && <Sparkles className="h-4 w-4" />} {busy ? 'Thinking…' : 'Preview change'}
          </Button>
        )
      }
    >
      <div className="space-y-3 pb-2">
        <textarea
          ref={ref}
          value={text}
          onChange={(e) => { setText(e.target.value.slice(0, 1000)); if (plan) setPlan(null); }}
          placeholder="e.g. swap the cable fly for the pec deck · make Saturday shorter"
          rows={3}
          maxLength={1000}
          className="w-full resize-none rounded-2xl border border-black/10 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:border-white/10 dark:bg-white/[0.04]"
        />
        {plan?.error && <p className="text-sm text-rose-500">{plan.error}</p>}
        {plan && !plan.error && (
          <div className="space-y-1.5 rounded-2xl p-3" style={{ background: 'var(--surface)' }}>
            {plan.summary && <p className="text-sm">{plan.summary}</p>}
            {plan.edits.length === 0 ? (
              <p className="text-sm text-amber-600 dark:text-amber-400">Nothing to change — try naming the exercise as it appears in the plan.</p>
            ) : (
              <ul className="space-y-1 text-sm">
                {plan.edits.map((e, i) => {
                  const matched = plan.preview[i]?.matched ?? 0;
                  return (
                    <li key={i} className={matched === 0 ? 'text-amber-600 dark:text-amber-400' : 'text-gray-700 dark:text-gray-200'}>
                      {matched === 0 ? '⚠ ' : '• '}{describeEdit(e, matched)}
                    </li>
                  );
                })}
              </ul>
            )}
            {plan.rejected && plan.rejected.length > 0 && (
              <p className="text-xs text-gray-500">Discarded {plan.rejected.length} malformed operation{plan.rejected.length > 1 ? 's' : ''}.</p>
            )}
          </div>
        )}
      </div>
    </Sheet>
  );
}
