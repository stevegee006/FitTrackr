'use client';

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, X } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * `fit` — as tall as the content, capped at 62% (Round 3, G.1). The default.
 * `peek` 38%, `half` 62%, `full` 92%.
 */
export type Detent = 'fit' | 'peek' | 'half' | 'full';

/** Share of the viewport height each fixed detent occupies. */
const DETENT_VH: Record<Exclude<Detent, 'fit'>, number> = { peek: 38, half: 62, full: 92 };
const FIT_MAX_VH = 62;

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  /** Shown under the title, muted. */
  description?: ReactNode;
  children: ReactNode;
  /** Footer pinned below the scrolling body — the sheet's actions, in the thumb zone. */
  footer?: ReactNode;
  className?: string;
  /** Class for the scrolling body (e.g. `flex flex-col justify-end` for bottom-anchored results). */
  bodyClassName?: string;
  /** Accessible name when there is no visible title. */
  ariaLabel?: string;
  /**
   * Heights the sheet snaps between. Omitted → `['fit']`: sized to content.
   * A sheet NEVER opens at `full` (G.1): `['full']` behaves as
   * `['half', 'full']`, and it expands when dragged up, when its list is
   * scrolled, or when a field in it is focused.
   */
  detents?: Detent[];
  /** Starting detent; defaults to the first. `full` opens at the one below. A later change moves the sheet. */
  initial?: Detent;
  /** A pushed step: shows a back chevron in the header that calls this. */
  onBack?: () => void;
  /**
   * Keep the sheet (and its content) in the DOM while closed — hidden, inert,
   * off-screen — so opening is a class change, not a mount (Round 4, J.3:
   * the first open of the Start sheet froze for ~300ms). For sheets opened
   * often from the same place; most should not use it.
   */
  keepMounted?: boolean;
}

/* How many sheets are open, mirrored onto <html data-sheets>. The tab bar and
   rest dock slide away while it is set (globals.css, `.ft-chrome`), so a sheet
   owns the bottom of the screen and nothing floats over its buttons. A count,
   not a boolean: a confirm opened over a sheet must not bring the bars back
   when it closes. */
let openSheets = 0;
function sheetOpened() {
  openSheets += 1;
  const root = document.documentElement;
  // Scale the page about the middle of what is on screen, not the top of the
  // document — otherwise a scrolled page jumps sideways into the corner.
  root.style.setProperty('--sheet-origin-y', `${window.scrollY + window.innerHeight / 2}px`);
  root.dataset.sheets = String(openSheets);
}
function sheetClosed() {
  openSheets = Math.max(0, openSheets - 1);
  const root = document.documentElement;
  if (openSheets === 0) delete root.dataset.sheets;
  else root.dataset.sheets = String(openSheets);
}

const FOCUSABLE =
  'input:not([type=hidden]):not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

/**
 * The one modal surface in the app: a glass sheet that rises from the bottom.
 *
 * - Escape, the × and tapping the scrim close it;
 * - the whole header drags (G.3): up to the next detent, down to the lower one
 *   or closed. On touch the body drags too, once its list is scrolled to the
 *   top — scroll first, then keep pulling to dismiss (the iOS hand-off);
 * - past 30% of its height, or a flick faster than 0.5 px/ms, it closes;
 * - focus moves in on open, is trapped while open, and returns on close;
 * - the page behind does not scroll, recedes slightly, and the floating bars
 *   slide away (see `sheetOpened`).
 *
 * The drag uses the `translate` property, not `transform`: the entry
 * animation owns `transform`, and an animated property beats an inline one,
 * which is why the Round 2 sheet never visibly followed the finger.
 *
 * Rendered through a portal at <body> so nothing in the page tree — a
 * transformed card, an overflow clip, a stacking context — can sit above it.
 * Phone layout at every width by the owner's choice: no desktop dialog form.
 */
export function Sheet({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  className,
  bodyClassName,
  ariaLabel,
  detents: detentsProp,
  initial,
  onBack,
  keepMounted,
}: SheetProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<Element | null>(null);
  // Drag offset lives in a ref and is written straight to the panel's style
  // in a rAF — no React render per pointer move (Round 4, J.3).
  const dragRef = useRef(0);
  const rafRef = useRef(0);
  const [mounted, setMounted] = useState(false);

  const detents: Detent[] =
    !detentsProp || detentsProp.length === 0
      ? ['fit']
      : detentsProp.length === 1 && detentsProp[0] === 'full'
        ? ['half', 'full']
        : detentsProp;
  const opening = (): Detent => {
    const d = initial && detents.includes(initial) ? initial : detents[0];
    return d === 'full' ? (detents.find((x) => x !== 'full') ?? 'half') : d;
  };
  const [detent, setDetent] = useState<Detent>(opening);

  useEffect(() => setMounted(true), []);

  // Latest onClose without re-running the open effect when a parent passes a
  // fresh arrow every render (that used to steal focus back on each keystroke).
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    openerRef.current = document.activeElement;
    sheetOpened();
    const onKey = (e: KeyboardEvent) => {
      const panel = panelRef.current;
      if (!panel) return;
      // Only the topmost sheet answers the keyboard.
      const sheets = document.querySelectorAll('[data-sheet-panel]');
      if (sheets[sheets.length - 1] !== panel) return;
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeRef.current();
        return;
      }
      if (e.key === 'Tab') {
        const items = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
        if (items.length === 0) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    requestAnimationFrame(() => {
      const panel = panelRef.current;
      if (!panel) return;
      // Focus the first CONTROL, not a text field: focusing a search would
      // raise the keyboard and expand the sheet before the user asked.
      const first = panel.querySelector<HTMLElement>('[data-autofocus]')
        ?? panel.querySelector<HTMLElement>('[data-sheet-body] button, [data-sheet-body] [href], [data-sheet-footer] button');
      (first ?? panel).focus({ preventScroll: true });
    });
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      sheetClosed();
      const opener = openerRef.current as HTMLElement | null;
      opener?.focus?.({ preventScroll: true });
    };
  }, [open]);

  useEffect(() => {
    if (!open) {
      dragRef.current = 0;
      setDetent(opening());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // A CHANGED `initial` moves the sheet there — how a peek sheet expands
  // itself to full ("More measurements") without a second sheet.
  const prevInitial = useRef(initial);
  useEffect(() => {
    if (initial && initial !== prevInitial.current) setDetent(initial);
    prevInitial.current = initial;
  }, [initial]);

  // The host swapped detent sets (a pushed step, e.g. Start sheet → preview):
  // if the current one is no longer allowed, move to the new opening detent.
  const detentKey = detents.join();
  useEffect(() => {
    if (!detents.includes(detent)) setDetent(opening());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detentKey]);

  const stepDetent = useCallback(
    (dir: 1 | -1) => {
      const i = detents.indexOf(detent) + dir;
      if (i < 0 || i >= detents.length) return false;
      setDetent(detents[i]);
      return true;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [detents.join(), detent],
  );
  const stepRef = useRef(stepDetent);
  stepRef.current = stepDetent;
  const canGrow = detents.indexOf(detent) < detents.length - 1;
  const canGrowRef = useRef(canGrow);
  canGrowRef.current = canGrow;

  const REST_TRANSITION = 'height var(--dur-sheet) var(--ease-ios), translate var(--dur-sheet) var(--ease-ios)';
  const setDragging = (on: boolean) => {
    const el = panelRef.current;
    if (el) el.style.transition = on ? 'none' : REST_TRANSITION;
  };
  const setD = (v: number) => {
    dragRef.current = v;
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      const el = panelRef.current;
      if (el) el.style.translate = v ? `0 ${v}px` : '';
    });
  };

  /** Let go: close, change detent, or spring back. `v` in px/ms, + is down. */
  const release = useCallback((dy: number, v: number) => {
    setDragging(false);
    setD(0);
    const h = panelRef.current?.offsetHeight || 400;
    if (dy > 0) {
      const lower = stepRef.current;
      if (dy > h * 0.3 || v > 0.5) {
        // A long pull or a flick from a raised detent drops one level first,
        // unless it was pulled most of the way out.
        if (dy < h * 0.6 && v < 1.2 && lower(-1)) return;
        closeRef.current();
        return;
      }
      if (dy > 60) lower(-1);
    } else if (dy < -40 || v < -0.5) {
      stepRef.current(1);
    }
  }, []);

  // ── Header: pointer drag (mouse and touch). Claims after 6px so the back
  // and close buttons still get their clicks.
  const hdr = useRef<{ y: number; t: number; lastY: number; lastT: number; v: number; claimed: boolean; id: number } | null>(null);
  // Move and up are tracked on the WINDOW from the press on (Round 4, M):
  // a quick mouse drag leaves the 56px header before its first move event,
  // so header-only handlers never saw the drag and the sheet sat still.
  const onHeaderDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const el = e.currentTarget as HTMLElement;
    const now0 = performance.now();
    hdr.current = { y: e.clientY, t: now0, lastY: e.clientY, lastT: now0, v: 0, claimed: false, id: e.pointerId };
    const onMove = (ev: PointerEvent) => {
      const s = hdr.current;
      if (!s || ev.pointerId !== s.id) return;
      const dy = ev.clientY - s.y;
      if (!s.claimed) {
        if (Math.abs(dy) < 6) return;
        s.claimed = true;
        setDragging(true);
        try { el.setPointerCapture(ev.pointerId); } catch { /* gone */ }
        window.getSelection()?.removeAllRanges();
      }
      const now = performance.now();
      s.v = (ev.clientY - s.lastY) / Math.max(1, now - s.lastT);
      s.lastY = ev.clientY;
      s.lastT = now;
      // Down follows the finger; up rubber-bands (a third of the distance).
      setD(dy >= 0 ? dy : dy / 3);
    };
    const onUp = (ev: PointerEvent) => {
      const s = hdr.current;
      if (s && ev.pointerId !== s.id) return;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      hdr.current = null;
      if (!s?.claimed) return;
      release(dragRef.current, s.v);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // ── Body: touch only, native listeners (touchmove must be non-passive to
  // stop the scroll once the sheet has the gesture).
  useEffect(() => {
    if (!open || !mounted) return;
    const body = bodyRef.current;
    if (!body) return;
    let st: { x: number; y: number; lastY: number; lastT: number; v: number; base: number; claimed: boolean; skip: boolean } | null = null;
    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) { st = null; return; }
      const t = e.touches[0];
      const skip = !!(e.target as HTMLElement).closest('input[type=range], [data-no-sheet-drag], [data-swipe-row] [data-swipe-track]');
      st = { x: t.clientX, y: t.clientY, lastY: t.clientY, lastT: performance.now(), v: 0, base: 0, claimed: false, skip };
    };
    const onMove = (e: TouchEvent) => {
      if (!st || st.skip) return;
      const t = e.touches[0];
      const now = performance.now();
      const stepY = t.clientY - st.lastY;
      st.v = stepY / Math.max(1, now - st.lastT);
      st.lastY = t.clientY;
      st.lastT = now;
      if (!st.claimed) {
        const dy = t.clientY - st.y;
        const dx = t.clientX - st.x;
        // Pulling down with the list at its top: the sheet takes over.
        if (body.scrollTop <= 0 && stepY > 0 && dy > 6 && Math.abs(dy) > Math.abs(dx) && e.cancelable) {
          st.claimed = true;
          st.base = t.clientY;
          setDragging(true);
        } else {
          return;
        }
      }
      if (e.cancelable) e.preventDefault();
      setD(Math.max(0, t.clientY - st.base));
    };
    const onEnd = () => {
      const s = st;
      st = null;
      if (!s?.claimed) return;
      release(dragRef.current, s.v);
    };
    // Scrolling the list grows the sheet to its next detent, as iOS does.
    const onScroll = () => {
      if (body.scrollTop > 24 && canGrowRef.current) stepRef.current(1);
    };
    // Focusing a field (search) grows it too — the keyboard needs the room.
    const onFocus = (e: FocusEvent) => {
      const el = e.target as HTMLElement;
      if (el.matches('input:not([type=checkbox]):not([type=radio]):not([type=range]), textarea') && detents.includes('full')) {
        setDetent('full');
      }
    };
    // Mouse (Round 4, M): a desktop pull-down on the body dismisses too. Same
    // rules as touch — list at its top, clearly downward — but never from a
    // field or a control the drag would steal a selection or click from.
    let ms: { x: number; y: number; lastY: number; lastT: number; v: number; claimed: boolean } | null = null;
    const onMouseDown = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      if ((e.target as HTMLElement).closest('input, textarea, select, [contenteditable], [data-no-sheet-drag], [data-swipe-row] [data-swipe-track]')) return;
      ms = { x: e.clientX, y: e.clientY, lastY: e.clientY, lastT: performance.now(), v: 0, claimed: false };
    };
    const onMouseMove = (e: PointerEvent) => {
      if (!ms) return;
      const now = performance.now();
      ms.v = (e.clientY - ms.lastY) / Math.max(1, now - ms.lastT);
      ms.lastY = e.clientY;
      ms.lastT = now;
      const dy = e.clientY - ms.y;
      if (!ms.claimed) {
        if (body.scrollTop > 0 || dy <= 6 || Math.abs(dy) <= Math.abs(e.clientX - ms.x)) {
          if (Math.abs(e.clientX - ms.x) > 6 || dy < -6) ms = null;
          return;
        }
        ms.claimed = true;
        setDragging(true);
        try { body.setPointerCapture(e.pointerId); } catch { /* gone */ }
        window.getSelection()?.removeAllRanges();
      }
      setD(Math.max(0, dy));
    };
    const onMouseUp = () => {
      const s = ms;
      ms = null;
      if (!s?.claimed) return;
      // The click that ends a drag must not land on a row under the cursor.
      const eat = (ev: Event) => { ev.stopPropagation(); ev.preventDefault(); };
      body.addEventListener('click', eat, { capture: true, once: true });
      window.setTimeout(() => body.removeEventListener('click', eat, { capture: true }), 0);
      release(dragRef.current, s.v);
    };
    body.addEventListener('pointerdown', onMouseDown);
    body.addEventListener('pointermove', onMouseMove, { passive: true });
    body.addEventListener('pointerup', onMouseUp);
    body.addEventListener('pointercancel', onMouseUp);
    body.addEventListener('touchstart', onStart, { passive: true });
    body.addEventListener('touchmove', onMove, { passive: false });
    body.addEventListener('touchend', onEnd);
    body.addEventListener('touchcancel', onEnd);
    body.addEventListener('scroll', onScroll, { passive: true });
    const panel = panelRef.current;
    panel?.addEventListener('focusin', onFocus);
    return () => {
      body.removeEventListener('pointerdown', onMouseDown);
      body.removeEventListener('pointermove', onMouseMove);
      body.removeEventListener('pointerup', onMouseUp);
      body.removeEventListener('pointercancel', onMouseUp);
      body.removeEventListener('touchstart', onStart);
      body.removeEventListener('touchmove', onMove);
      body.removeEventListener('touchend', onEnd);
      body.removeEventListener('touchcancel', onEnd);
      body.removeEventListener('scroll', onScroll);
      panel?.removeEventListener('focusin', onFocus);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mounted, release, detents.join()]);

  if (!mounted || (!open && !keepMounted)) return null;
  const hidden = !open;

  const fixedVh = detent === 'fit' ? null : DETENT_VH[detent];

  return createPortal(
    // React bubbles events through portals along the COMPONENT tree, so a
    // sheet opened from inside a clickable card would also click the card.
    <div
      className="fixed inset-0 flex items-end justify-center"
      style={{ zIndex: 'var(--z-sheet)', visibility: hidden ? 'hidden' : undefined, pointerEvents: hidden ? 'none' : undefined }}
      aria-hidden={hidden || undefined}
      inert={hidden || undefined}
      onClick={(e) => e.stopPropagation()}
    >
      <div
        aria-hidden
        className={cn(!hidden && 'ft-fade-in', 'ft-scrim absolute inset-0')}
        onClick={() => closeRef.current()}
      />
      <div
        ref={panelRef}
        data-sheet-panel
        data-detent={detent}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-label={title ? undefined : ariaLabel}
        tabIndex={-1}
        style={{
          height: fixedVh ? `${fixedVh}dvh` : undefined,
          maxHeight: fixedVh ? undefined : `${FIT_MAX_VH}dvh`,
          transition: REST_TRANSITION,
        }}
        className={cn(
          !hidden && 'ft-sheet-in',
          'glass-sheet ft-sheet-chrome relative flex w-full max-w-lg flex-col rounded-t-[28px] rounded-b-none border-b-0 outline-none',
          className,
        )}
      >
        {/* The header is the drag zone: handle + title row, 56px at least. */}
        <div
          data-sheet-header
          onPointerDown={onHeaderDown}
          className="shrink-0 touch-none select-none"
          style={{ minHeight: 56 }}
        >
          <button
            type="button"
            data-sheet-handle
            tabIndex={-1}
            aria-label={canGrow ? 'Expand' : 'Close'}
            onClick={() => {
              // A tap on the handle grows the sheet, or closes it from the top.
              if (!stepDetent(1)) closeRef.current();
            }}
            className="mx-auto mt-2 flex h-5 w-16 items-center justify-center"
          >
            <span className="h-1.5 w-10 rounded-full bg-gray-400/50" />
          </button>
          <div className="flex items-start gap-2 px-5 pb-2">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                aria-label="Back"
                className="-ml-2 mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-gray-500 hover:bg-black/5 dark:text-gray-400 dark:hover:bg-white/10"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
            )}
            <div className="min-w-0 flex-1">
              {title && (
                <h2 id={titleId} className="text-xl font-bold tracking-tight">
                  {title}
                </h2>
              )}
              {description && <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{description}</p>}
            </div>
            <button
              type="button"
              onClick={() => closeRef.current()}
              aria-label="Close"
              className="-mr-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-black/5 text-gray-500 hover:bg-black/10 dark:bg-white/10 dark:text-gray-300 dark:hover:bg-white/15"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div
          ref={bodyRef}
          data-sheet-body
          className={cn('min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4', bodyClassName)}
        >
          {children}
        </div>
        {footer && (
          <div
            data-sheet-footer
            className="shrink-0 border-t border-black/5 px-5 pt-3 pb-[calc(16px+env(safe-area-inset-bottom,0px))] dark:border-white/10"
          >
            {footer}
          </div>
        )}
        {!footer && <div className="shrink-0 pb-[calc(8px+env(safe-area-inset-bottom,0px))]" />}
      </div>
    </div>,
    document.body,
  );
}
