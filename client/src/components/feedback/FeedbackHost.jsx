import React, { useEffect, useRef, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { CheckCircle2, AlertCircle, AlertTriangle, Info, X } from 'lucide-react';
import { subscribe, getSnapshot, dismissToast, resolveConfirm } from './feedback';

const TOAST_STYLES = {
  success: { icon: CheckCircle2, ring: 'border-moss/40', iconColor: 'text-moss', bar: 'bg-moss' },
  error: { icon: AlertCircle, ring: 'border-signal/45', iconColor: 'text-signal', bar: 'bg-signal' },
  warning: { icon: AlertTriangle, ring: 'border-ochre/45', iconColor: 'text-ochre', bar: 'bg-ochre' },
  info: { icon: Info, ring: 'border-cobalt/40', iconColor: 'text-cobalt', bar: 'bg-cobalt' }
};

function Toast({ toast }) {
  const style = TOAST_STYLES[toast.type] || TOAST_STYLES.info;
  const Icon = style.icon;

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: -14, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -10, scale: 0.97, transition: { duration: 0.14 } }}
      transition={{ type: 'spring', damping: 28, stiffness: 400 }}
      role={toast.type === 'error' ? 'alert' : 'status'}
      className={`pointer-events-auto relative overflow-hidden w-full atelier-elevated rounded-2xl border ${style.ring} pl-4 pr-2 py-3 flex items-start gap-3`}
    >
      <Icon className={`w-5 h-5 mt-0.5 flex-shrink-0 ${style.iconColor}`} aria-hidden="true" />
      <div className="flex-1 min-w-0">
        {toast.title && <p className="text-sm font-bold text-ink leading-snug">{toast.title}</p>}
        <p className={`text-[13px] leading-snug ${toast.title ? 'text-ink-secondary mt-0.5' : 'text-ink font-semibold'}`}>
          {toast.message}
        </p>
      </div>
      {toast.action && (
        <button
          type="button"
          onClick={() => {
            toast.action.onClick?.();
            dismissToast(toast.id);
          }}
          className="flex-shrink-0 self-center min-h-[36px] px-3 py-1 rounded-xl bg-recessed hover:bg-plate text-xs font-bold text-ink border border-line-strong touch-press"
        >
          {toast.action.label}
        </button>
      )}
      <button
        type="button"
        onClick={() => dismissToast(toast.id)}
        className="flex-shrink-0 w-9 h-9 -my-1 rounded-xl text-ink-muted hover:text-ink hover:bg-recessed flex items-center justify-center touch-press"
        aria-label="Cerrar notificación"
      >
        <X className="w-4 h-4" />
      </button>
      {toast.duration > 0 && (
        <span
          className={`absolute bottom-0 left-0 h-[2.5px] ${style.bar} opacity-75 toast-progress`}
          style={{ animationDuration: `${toast.duration}ms` }}
          aria-hidden="true"
        />
      )}
    </motion.div>
  );
}

function ConfirmDialog({ confirm }) {
  const confirmBtnRef = useRef(null);

  useEffect(() => {
    if (!confirm) return undefined;
    const previouslyFocused = document.activeElement;
    const t = setTimeout(() => confirmBtnRef.current?.focus(), 30);
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        resolveConfirm(false);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      clearTimeout(t);
      window.removeEventListener('keydown', onKey, true);
      if (previouslyFocused && typeof previouslyFocused.focus === 'function') previouslyFocused.focus();
    };
  }, [confirm]);

  return (
    <AnimatePresence>
      {confirm && (
        <div className="fixed inset-0 z-[300] flex items-end sm:items-center justify-center p-3 sm:p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="absolute inset-0 bg-black/55 backdrop-blur-sm"
            onClick={() => resolveConfirm(false)}
          />
          <motion.div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-dialog-title"
            aria-describedby="confirm-dialog-message"
            initial={{ opacity: 0, y: 20, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.97 }}
            transition={{ type: 'spring', damping: 28, stiffness: 380 }}
            className="relative w-full max-w-sm atelier-elevated rounded-[24px] p-6 mb-[env(safe-area-inset-bottom)]"
          >
            <div
              className={`w-11 h-11 rounded-2xl flex items-center justify-center mb-4 border ${
                confirm.danger
                  ? 'bg-signal-soft text-signal border-signal/35'
                  : 'bg-cobalt-soft text-cobalt border-cobalt/35'
              }`}
            >
              {confirm.danger ? <AlertTriangle className="w-5 h-5" /> : <Info className="w-5 h-5" />}
            </div>
            <h2 id="confirm-dialog-title" className="font-editorial text-2xl text-ink leading-tight">
              {confirm.title}
            </h2>
            {confirm.message && (
              <p id="confirm-dialog-message" className="text-sm text-ink-secondary mt-2 leading-relaxed whitespace-pre-line">
                {confirm.message}
              </p>
            )}
            <div className="mt-6 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => resolveConfirm(false)}
                className="min-h-touch px-4 rounded-xl bg-recessed hover:bg-plate border border-line-strong text-ink font-semibold text-sm touch-press"
              >
                {confirm.cancelText}
              </button>
              <button
                ref={confirmBtnRef}
                type="button"
                onClick={() => resolveConfirm(true)}
                className={`min-h-touch px-4 rounded-xl font-bold text-sm touch-press ${
                  confirm.danger
                    ? 'bg-signal text-[#FAF8F3] hover:opacity-90'
                    : 'bg-ink text-plate hover:opacity-90'
                }`}
              >
                {confirm.confirmText}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

export default function FeedbackHost() {
  const { toasts, confirm } = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  return createPortal(
    <>
      <div
        className="fixed inset-x-0 z-[250] flex flex-col items-center gap-2 px-3 pointer-events-none"
        style={{ top: 'calc(env(safe-area-inset-top) + 0.75rem)' }}
        aria-live="polite"
      >
        <div className="w-full max-w-md flex flex-col gap-2">
          <AnimatePresence initial={false}>
            {toasts.map((t) => (
              <Toast key={t.id} toast={t} />
            ))}
          </AnimatePresence>
        </div>
      </div>
      <ConfirmDialog confirm={confirm} />
    </>,
    document.body
  );
}
