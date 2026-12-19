'use client';

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { Sheet } from '@/components/ui/Sheet';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/utils';

/**
 * Toasts and confirmations — the replacements for alert() and confirm().
 *
 * Native dialogs block the whole page, look nothing like the app, and inside
 * the iOS shell they come up as a system alert over a WKWebView. The redesign
 * rule is: nothing blocks a set. Feedback is a toast (with Undo where the
 * action can be undone); a destructive confirm is a sheet that names what
 * will be lost.
 */

export interface ToastOptions {
  message: string;
  tone?: 'success' | 'error' | 'info';
  /** e.g. { label: 'Undo', onClick } — shown as a button on the toast. */
  /** `quiet`: a text link rather than a filled button — for opt-outs like
   *  "Don't remind me", which must not look like the thing to press. */
  action?: { label: string; onClick: () => void; quiet?: boolean };
  /** ms; default 4000, 6000 when there is an action to reach. */
  duration?: number;
}

export interface ConfirmOptions {
  title: string;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Red confirm button, for deletes. */
  destructive?: boolean;
}

export interface UndoableOptions {
  /** e.g. "Workout deleted". */
  message: string;
  /** Runs when the Undo window closes without Undo — the real delete. */
  onCommit: () => unknown;
  /** Runs on Undo — put the optimistically hidden thing back. */
  onUndo?: () => void;
  /** ms; default 6000. */
  duration?: number;
}

interface FeedbackValue {
  toast: (opts: ToastOptions | string) => void;
  /**
   * THE delete pattern (Round 2, B.3): no confirm, the thing disappears at
   * once (the caller hides it), and an Undo toast holds the real request for
   * 6 s. Workouts, sets, exercises and measurements all go through this, so
   * every delete in the app behaves the same way.
   */
  undoable: (opts: UndoableOptions) => void;
  /** Resolves true on confirm, false on cancel/dismiss. */
  confirm: (opts: ConfirmOptions) => Promise<boolean>;
}

const FeedbackContext = createContext<FeedbackValue | null>(null);

export function useFeedback(): FeedbackValue {
  const ctx = useContext(FeedbackContext);
  if (!ctx) throw new Error('useFeedback must be used inside FeedbackProvider');
  return ctx;
}

interface LiveToast extends ToastOptions {
  id: number;
}

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<LiveToast[]>([]);
  const nextId = useRef(1);
  const [pending, setPending] = useState<(ConfirmOptions & { resolve: (v: boolean) => void }) | null>(null);

  const dismiss = useCallback((id: number) => {
    setToasts((t) => t.filter((x) => x.id !== id));
  }, []);

  const toast = useCallback<FeedbackValue['toast']>((input) => {
    const opts: ToastOptions = typeof input === 'string' ? { message: input } : input;
    const id = nextId.current++;
    // One at a time reads better on a phone than a stack.
    setToasts([{ ...opts, id }]);
    const ms = opts.duration ?? (opts.action ? 6000 : 4000);
    setTimeout(() => dismiss(id), ms);
  }, [dismiss]);

  const undoable = useCallback<FeedbackValue['undoable']>(
    ({ message, onCommit, onUndo, duration = 6000 }) => {
      let undone = false;
      const timer = setTimeout(() => {
        if (!undone) void onCommit();
      }, duration);
      toast({
        message,
        duration,
        action: {
          label: 'Undo',
          onClick: () => {
            undone = true;
            clearTimeout(timer);
            onUndo?.();
          },
        },
      });
    },
    [toast],
  );

  const confirm = useCallback<FeedbackValue['confirm']>((opts) => {
    return new Promise<boolean>((resolve) => setPending({ ...opts, resolve }));
  }, []);

  const settle = (value: boolean) => {
    pending?.resolve(value);
    setPending(null);
  };

  return (
    <FeedbackContext.Provider value={{ toast, confirm, undoable }}>
      {children}

      <Sheet
        open={pending != null}
        onClose={() => settle(false)}
        title={pending?.title}
        description={pending?.description}
      >
        <div className="flex flex-col gap-2 pt-2">
          <Button
            variant={pending?.destructive ? 'danger' : 'primary'}
            size="lg"
            onClick={() => settle(true)}
          >
            {pending?.confirmLabel ?? 'Confirm'}
          </Button>
          <Button variant="ghost" size="lg" onClick={() => settle(false)}>
            {pending?.cancelLabel ?? 'Cancel'}
          </Button>
        </div>
      </Sheet>

      {/* Above the tab bar, and above the rest bar when one is showing. */}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 flex flex-col items-center gap-2 px-4"
        style={{ bottom: 'var(--toast-bottom)', transform: 'translateZ(0)', zIndex: 'var(--z-toast)' }}
      >
        {toasts.map((t) => {
          const Icon = t.tone === 'error' ? AlertCircle : t.tone === 'success' ? CheckCircle2 : Info;
          return (
            <div
              key={t.id}
              role={t.tone === 'error' ? 'alert' : 'status'}
              className="ft-toast-in glass-chrome pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-full py-2 pl-4 pr-2 text-sm"
            >
              <Icon
                className={cn(
                  'h-4 w-4 shrink-0',
                  t.tone === 'error' ? 'text-alert' : t.tone === 'success' ? 'text-done' : 'text-indigo-400',
                )}
              />
              <span className="min-w-0 flex-1 font-medium">{t.message}</span>
              {t.action && (
                <button
                  type="button"
                  onClick={() => {
                    t.action!.onClick();
                    dismiss(t.id);
                  }}
                  className={
                    t.action.quiet
                      ? 'shrink-0 px-1 text-xs font-medium text-gray-500 underline-offset-2 hover:underline dark:text-gray-400'
                      : 'shrink-0 rounded-full bg-indigo-500 px-3 py-1 text-xs font-bold text-white'
                  }
                >
                  {t.action.label}
                </button>
              )}
              <button
                type="button"
                aria-label="Dismiss"
                onClick={() => dismiss(t.id)}
                className="shrink-0 rounded-full p-1.5 text-gray-400 hover:text-gray-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </FeedbackContext.Provider>
  );
}
