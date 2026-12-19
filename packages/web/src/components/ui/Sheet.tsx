'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';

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
}

/**
 * The one modal surface in the app: a glass sheet that rises from the bottom.
 *
 * Replaces centred modals and native confirm(). Bottom sheets keep the
 * content behind them in view (and reachable by thumb), and one pattern
 * everywhere means one set of behaviours to get right:
 *
 * - Escape closes (the old duration dialog ignored it);
 * - tapping the dimmed backdrop closes;
 * - dragging the handle down past 80px closes;
 * - focus moves into the sheet on open and back to the opener on close;
 * - the page behind does not scroll.
 *
 * Rendered through a portal so a sheet opened from inside a transformed or
 * overflow-clipped card is not clipped by it.
 */
export function Sheet({ open, onClose, title, description, children, footer, className, ariaLabel }: SheetProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<Element | null>(null);
  const [drag, setDrag] = useState(0);
  const dragStart = useRef<number | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open) return;
    openerRef.current = document.activeElement;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    // Focus the first focusable control, else the panel itself.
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
      const opener = openerRef.current as HTMLElement | null;
      opener?.focus?.({ preventScroll: true });
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open) setDrag(0);
  }, [open]);

  if (!open || !mounted) return null;

  const onPointerDown = (e: React.PointerEvent) => {
    dragStart.current = e.clientY;
    (e.target as Element).setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (dragStart.current == null) return;
    setDrag(Math.max(0, e.clientY - dragStart.current));
  };
  const onPointerUp = () => {
    if (dragStart.current == null) return;
    dragStart.current = null;
    if (drag > 80) onClose();
    else setDrag(0);
  };

  return createPortal(
    // React bubbles events through portals along the COMPONENT tree, so a
    // sheet opened from inside a clickable card would also click the card.
    <div className="fixed inset-0 z-[300] flex items-end justify-center" onClick={(e) => e.stopPropagation()}>
      <div aria-hidden className="ft-fade-in absolute inset-0 bg-black/40" onClick={onClose} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-label={title ? undefined : ariaLabel}
        tabIndex={-1}
        style={{ transform: drag ? `translateY(${drag}px)` : undefined }}
        className={cn(
          'ft-sheet-in glass relative flex max-h-[88vh] w-full max-w-lg flex-col rounded-t-[28px] rounded-b-none border-b-0 outline-none',
          'lg:mb-6 lg:rounded-[28px] lg:border-b',
          className,
        )}
      >
        <button
          type="button"
          data-sheet-handle
          aria-label="Drag down to close"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          className="mx-auto mt-2.5 mb-1 flex h-5 w-16 touch-none items-center justify-center"
        >
          <span className="h-1.5 w-10 rounded-full bg-gray-400/50" />
        </button>
        {(title || description) && (
          <div className="px-5 pb-2 pt-1">
            {title && (
              <h2 id={titleId} className="text-xl font-bold tracking-tight">
                {title}
              </h2>
            )}
            {description && <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{description}</p>}
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4">{children}</div>
        {footer && <div className="border-t border-white/10 px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">{footer}</div>}
        {!footer && <div className="pb-[env(safe-area-inset-bottom)]" />}
      </div>
    </div>,
    document.body,
  );
}
