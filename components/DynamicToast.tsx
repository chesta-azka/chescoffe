'use client';

import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useSafeReducedMotion } from '@/hooks/useSafeReducedMotion';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useUI } from '@/context/UIContext';
import {
  POP_LAYOUT_EXIT,
  REDUCED_EXIT,
  RESPONSIVE_SPRING,
} from '@/lib/motion';

export function DynamicToast() {
  const prefersReducedMotion = useSafeReducedMotion();
  const { toast, dismissToast } = useUI();

  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className="fixed inset-x-0 top-3 z-[60] pointer-events-none flex justify-center px-4"
    >
      <AnimatePresence mode="popLayout">
        {toast && (
          <motion.div
            key={toast.id}
            layout={!prefersReducedMotion}
            initial={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, y: -14, scale: 0.95 }
            }
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? REDUCED_EXIT : POP_LAYOUT_EXIT}
            transition={RESPONSIVE_SPRING}
            className={`pointer-events-auto max-w-sm w-auto rounded-full px-4 py-2.5 flex items-center gap-2.5 text-xs font-medium ${
              toast.variant === 'error'
                ? 'bg-[#881337]/92 backdrop-blur-xl border border-white/25 text-white shadow-[0_14px_34px_rgba(136,19,55,0.32),inset_0_1px_1px_rgba(255,255,255,0.28)]'
                : 'glass-forest text-white'
            }`}
          >
            {toast.variant === 'error' ? (
              <AlertCircle
                className="w-4 h-4 text-rose-200 shrink-0"
                strokeWidth={2}
              />
            ) : toast.variant === 'info' ? (
              <Info
                className="w-4 h-4 text-emerald-200 shrink-0"
                strokeWidth={2}
              />
            ) : (
              <CheckCircle2
                className="w-4 h-4 text-emerald-300 shrink-0"
                strokeWidth={2}
              />
            )}
            <span className="leading-snug">{toast.message}</span>
            <button
              type="button"
              onClick={dismissToast}
              aria-label="Tutup notifikasi"
              className="w-5 h-5 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            >
              <X className="w-3 h-3" strokeWidth={2} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
