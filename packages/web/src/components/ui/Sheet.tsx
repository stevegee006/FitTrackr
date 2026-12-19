'use client';

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft } from 'lucide-react';
import { cn } from '@/lib/utils';

export type Detent = 'peek' | 'half' | 'full';

/** Share of the viewport height each detent occupies. */
const DETENT_VH: Record<Detent, number> = { peek: 38, half: 62, full: 94 };

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  /** Shown under the title, muted. */
  description?: ReactNode;
  children: ReactNode;
  /** Footer pinned below the scrolling body — the sheet's actions. */
  footer?: ReactNode;
  className?: string;
  /** Accessible name when there is no visible title. */
  ariaLabel?: string;
  /**
   * Fixed heights the sheet snaps between. Omit for a sheet that fits its
   * content (menus, confirms) — it can still be dragged down to close.
   */
  detents?: Detent[];
  /** Starting detent; defaults to the first in `detents`. */
  initial?: Detent;
  /** A pushed step: shows a back chevron in the header that calls this. */
  onBack?: () => void;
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
 * Replaces centred modals, inline panels and native confirm(). One pattern
 * everywhere means one set of behaviours to get right:
 *
 * - Escape closes; tapping the scrim closes;
 * - the handle drags: up to the next detent, down to the lower one or closed;
 * - focus moves in on open, is trapped while open, and returns on close;
 * - the page behind does not scroll, recedes slightly, and the floating bars
 *   slide away (see `sheetOpened`).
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
  ariaLabel,
  detents,
  initial,
  onBack,
}: SheetProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<Element | null>(null);
  const [drag, setDrag] = useState(0);
  const dragStart = useRef<number | null>(null);
  const [mounted, setMounted] = useState(false);
  const [detent, setDetent] = useState<Detent | null>(initial ?? detents?.[0] ?? null);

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
      const first = panel.querySelector<HTMLElement>(
        'input:not([type=hidden]), select, textarea, button:not([data-sheet-handle]), [href], [tabindex]:not([tabindex="-1"])',
      );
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
      setDrag(0);
      setDetent(initial ?? detents?.[0] ?? null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // A new `initial` moves the sheet there — how a peek sheet expands itself
  // to full ("More measurements") without a second sheet.
  useEffect(() => {
    if (initial) setDetent(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial]);

  const stepDetent = useCallback(
    (dir: 1 | -1) => {
      if (!detents || !detent) return false;
      const i = detents.indexOf(detent) + dir;
      if (i < 0 || i >= detents.length) return false;
      setDetent(detents[i]);
      return true;
    },
    [detents, detent],
  );

  if (!open || !mounted) return null;

  const onPointerDown = (e: React.PointerEvent) => {
    dragStart.current = e.clientY;
    try { (e.target as Element).setPointerCapture?.(e.pointerId); } catch { /* pointer already gone */ }
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (dragStart.current == null) return;
    // Down follows the finger; up rubber-bands (a third of the distance).
    const dy = e.clientY - dragStart.current;
    setDrag(dy >= 0 ? dy : dy / 3);
  };
  const onPointerUp = () => {
    if (dragStart.current == null) return;
    dragStart.current = null;
    const dy = drag;
    setDrag(0);
    if (dy < -40) {
      stepDetent(1);
    } else if (dy > 80) {
      if (!stepDetent(-1)) closeRef.current();
    } else if (Math.abs(dy) < 4) {
      // A tap on the handle cycles up, then closes from the top — the
      // keyboard and switch-access equivalent of the drag.
      if (!stepDetent(1) && !detents) closeRef.current();
    }
  };

  const height = detent ? `${DETENT_VH[detent]}dvh` : undefined;

  return createPortal(
    // React bubbles events through portals along the COMPONENT tree, so a
    // sheet opened from inside a clickable card would also click the card.
    <div
      className="fixed inset-0 flex items-end justify-center"
      style={{ zIndex: 'var(--z-sheet)' }}
      onClick={(e) => e.stopPropagation()}
    >
      <div
        aria-hidden
        className="ft-fade-in absolute inset-0"
        style={{ background: 'var(--sheet-scrim)', backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)' }}
        onClick={() => closeRef.current()}
      />
      <div
        ref={panelRef}
        data-sheet-panel
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-label={title ? undefined : ariaLabel}
        tabIndex={-1}
        style={{
          transform: drag ? `translateY(${drag}px)` : undefined,
          height,
          transition: dragStart.current == null ? 'height 240ms var(--ease-out-soft), transform 200ms var(--ease-out-soft)' : 'none',
        }}
        className={cn(
          'ft-sheet-in glass-sheet relative flex max-h-[94dvh] w-full max-w-lg flex-col rounded-t-[28px] rounded-b-none border-b-0 outline-none',
          className,
        )}
      >
        <button
          type="button"
          data-sheet-handle
          aria-label={detents && detent !== detents[detents.length - 1] ? 'Drag to resize, or tap to expand' : 'Drag down to close'}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          className="mx-auto mt-2.5 mb-1 flex h-5 w-16 shrink-0 touch-none items-center justify-center"
        >
          <span className="h-1.5 w-10 rounded-full bg-gray-400/50" />
        </button>
        {(title || description || onBack) && (
          <div className="flex shrink-0 items-start gap-2 px-5 pb-2 pt-1">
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
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4">{children}</div>
        {footer && (
          <div className="shrink-0 border-t border-black/5 px-5 pt-3 pb-[calc(16px+env(safe-area-inset-bottom,0px))] dark:border-white/10">
            {footer}
          </div>
        )}
        {!footer && <div className="shrink-0 pb-[calc(8px+env(safe-area-inset-bottom,0px))]" />}
      </div>
    </div>,
    document.body,
  );
}
