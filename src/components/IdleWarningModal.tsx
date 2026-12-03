import React, { useEffect, useRef } from 'react';
import { Clock, LogOut, RefreshCw } from 'lucide-react';

interface IdleWarningModalProps {
  open: boolean;
  countdownSeconds: number;
  extending?: boolean;
  onContinue: () => void;
  onLogout: () => void;
}

export const IdleWarningModal: React.FC<IdleWarningModalProps> = ({
  open,
  countdownSeconds,
  extending = false,
  onContinue,
  onLogout,
}) => {
  const modalRef = useRef<HTMLDivElement>(null);
  const continueBtnRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const focusTimer = window.setTimeout(() => {
      continueBtnRef.current?.focus();
    }, 0);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !modalRef.current) return;
      const focusable = Array.from(
        modalRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (e.shiftKey) {
        if (document.activeElement === first || !modalRef.current.contains(document.activeElement)) {
          e.preventDefault();
          last.focus();
        }
      } else {
        if (document.activeElement === last || !modalRef.current.contains(document.activeElement)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', handleKeyDown, true);
      if (previousFocusRef.current && typeof previousFocusRef.current.focus === 'function') {
        previousFocusRef.current.focus();
      }
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="idle-warning-title"
      aria-describedby="idle-warning-description"
      data-testid="idle-warning-modal"
    >
      <div
        ref={modalRef}
        className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-5 sm:p-6 space-y-5"
      >
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <Clock className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <h2
              id="idle-warning-title"
              className="text-base sm:text-lg font-bold text-slate-900 dark:text-white"
            >
              Sessão prestes a expirar
            </h2>
            <p
              id="idle-warning-description"
              className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1 leading-relaxed"
            >
              Você está inativo há algum tempo. Por segurança, sua sessão será encerrada automaticamente em{' '}
              <strong
                data-testid="idle-countdown"
                className="font-mono font-bold text-amber-700 dark:text-amber-300 tabular-nums"
              >
                {countdownSeconds}s
              </strong>
              .
            </p>
          </div>
        </div>

        <div className="flex flex-col-reverse sm:flex-row gap-2.5 pt-1">
          <button
            type="button"
            onClick={onLogout}
            disabled={extending}
            data-testid="idle-logout-button"
            className="w-full sm:flex-1 min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>Sair agora</span>
          </button>
          <button
            ref={continueBtnRef}
            type="button"
            onClick={onContinue}
            disabled={extending}
            data-testid="idle-continue-button"
            className="w-full sm:flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${extending ? 'animate-spin' : ''}`} />
            <span>Continuar conectado</span>
          </button>
        </div>
      </div>
    </div>
  );
};
