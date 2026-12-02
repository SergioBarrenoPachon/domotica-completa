import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

let openModalCount = 0;

function lockBody() {
  openModalCount += 1;
  if (openModalCount === 1) {
    document.body.style.overflow = 'hidden';
    document.body.classList.add('modal-open');
  }
}

function unlockBody() {
  openModalCount = Math.max(0, openModalCount - 1);
  if (openModalCount === 0) {
    document.body.style.overflow = '';
    document.body.classList.remove('modal-open');
  }
}

export default function Modal({ isOpen, onClose, title, subtitle, children, maxWidth = 'max-w-lg' }) {
  const [mounted, setMounted] = useState(false);
  const titleId = useId();
  const panelRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!isOpen) return undefined;
    lockBody();
    const previouslyFocused = document.activeElement;

    const focusTimer = setTimeout(() => {
      const panel = panelRef.current;
      if (!panel) return;
      const isTouch = window.matchMedia('(pointer: coarse)').matches;
      const firstField = !isTouch && panel.querySelector('input:not([type=hidden]):not([disabled]), select, textarea');
      (firstField || panel).focus({ preventScroll: true });
    }, 60);

    const onKeyDown = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const dialogs = document.querySelectorAll('[data-app-modal="true"]');
      if (dialogs.length && dialogs[dialogs.length - 1] !== panelRef.current) return;
      e.preventDefault();
      onCloseRef.current?.();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
      unlockBody();
      if (previouslyFocused && typeof previouslyFocused.focus === 'function') {
        previouslyFocused.focus({ preventScroll: true });
      }
    };
  }, [isOpen]);

  if (!mounted) return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/55 backdrop-blur-sm z-[100]"
            aria-hidden="true"
          />

          {/* Atelier Sheet / Modal Plate */}
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
            data-app-modal="true"
            initial={{ opacity: 0, y: 28, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.98 }}
            transition={{ type: 'spring', damping: 30, stiffness: 380 }}
            className={`relative w-full ${maxWidth} atelier-elevated rounded-t-[28px] sm:rounded-[24px] p-5 sm:p-6 z-[101] max-h-[92dvh] flex flex-col pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pb-6 outline-none`}
          >
            {/* Grab bar en móvil */}
            <div className="w-11 h-1 bg-line-strong rounded-full mx-auto mb-3 sm:hidden flex-shrink-0" aria-hidden="true" />

            {/* Cabecera */}
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-line flex-shrink-0">
              <div className="min-w-0">
                <h3 id={titleId} className="font-editorial text-2xl sm:text-[28px] leading-tight text-ink">
                  {title}
                </h3>
                {subtitle && (
                  <p className="text-xs sm:text-sm text-ink-muted mt-1">
                    {subtitle}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="min-w-[44px] min-h-[44px] rounded-xl bg-recessed hover:bg-plate border border-line text-ink-secondary hover:text-ink flex items-center justify-center transition-colors touch-press flex-shrink-0"
                aria-label="Cerrar"
                title="Cerrar (Esc)"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Cuerpo adaptado al tema */}
            <div className="atelier-adapt overflow-y-auto overscroll-contain flex-1 py-4 pr-1 space-y-4 no-scrollbar pb-5">
              {children}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
}
