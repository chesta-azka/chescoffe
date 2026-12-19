'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  motion,
  useMotionValue,
  useTransform,
} from 'framer-motion';
import { useSafeReducedMotion } from '@/hooks/useSafeReducedMotion';
import { Check, ChevronRight, Loader2 } from 'lucide-react';
import { RESPONSIVE_SPRING } from '@/lib/motion';

export interface SlideToConfirmProps {
  label: string;
  loadingLabel?: string;
  confirmedLabel?: string;
  onConfirm: () => Promise<void> | void;
  disabled?: boolean;
  isLoading?: boolean;
  isConfirmed?: boolean;
  tone?: 'forest' | 'emerald';
  icon?: React.ReactNode;
  testId?: string;
  className?: string;
}

const HANDLE_SIZE = 48;
const TRACK_PADDING = 4;
const CONFIRM_RATIO_THRESHOLD = 0.76;

export function SlideToConfirm({
  label,
  loadingLabel = 'Memproses...',
  confirmedLabel = 'Terkonfirmasi',
  onConfirm,
  disabled = false,
  isLoading = false,
  isConfirmed = false,
  tone = 'forest',
  icon,
  testId,
  className = '',
}: SlideToConfirmProps) {
  const prefersReducedMotion = useSafeReducedMotion();
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [maxDragX, setMaxDragX] = useState(220);
  const [internalConfirmed, setInternalConfirmed] = useState(false);

  const x = useMotionValue(0);
  const textOpacity = useTransform(x, [0, Math.max(40, maxDragX * 0.65)], [1, 0.15]);

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;

    const measure = () => {
      const width = el.clientWidth;
      const available = Math.max(80, width - HANDLE_SIZE - TRACK_PADDING * 2);
      setMaxDragX(available);
    };
    measure();

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!isLoading && !isConfirmed) {
      x.set(0);
      const timer = window.setTimeout(() => setInternalConfirmed(false), 0);
      return () => window.clearTimeout(timer);
    }
  }, [isLoading, isConfirmed, label, x]);

  const effectiveConfirmed = isConfirmed || internalConfirmed;
  const interactionLocked = disabled || isLoading || effectiveConfirmed;

  const triggerConfirm = async () => {
    if (interactionLocked) return;
    setInternalConfirmed(true);
    x.set(maxDragX);
    try {
      await onConfirm();
    } catch {
      setInternalConfirmed(false);
      x.set(0);
    }
  };

  const trackBg =
    effectiveConfirmed
      ? 'bg-emerald-600 text-white border-emerald-500/40'
      : tone === 'emerald'
        ? 'bg-[#047857] text-white border-emerald-400/30'
        : 'bg-[#003D29] text-white border-white/15';

  // Accessible instant press mode for users preferring Reduced Motion
  if (prefersReducedMotion) {
    return (
      <button
        type="button"
        data-testid={testId}
        disabled={interactionLocked}
        onClick={() => void triggerConfirm()}
        className={`w-full h-14 rounded-full border px-5 flex items-center justify-center gap-2.5 text-sm font-bold transition-opacity disabled:opacity-50 cursor-pointer shadow-[0_10px_24px_rgba(0,61,41,0.22)] ${trackBg} ${className}`}
      >
        {isLoading ? (
          <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2} />
        ) : effectiveConfirmed ? (
          <Check className="w-4 h-4" strokeWidth={2.25} />
        ) : (
          icon ?? <ChevronRight className="w-4 h-4" strokeWidth={2} />
        )}
        <span>
          {isLoading ? loadingLabel : effectiveConfirmed ? confirmedLabel : label}
        </span>
      </button>
    );
  }

  return (
    <motion.div
      layout
      ref={trackRef}
      data-testid={testId}
      className={`relative w-full h-14 rounded-full border p-1 flex items-center overflow-hidden select-none shadow-[0_10px_24px_rgba(0,61,41,0.22)] transition-colors ${trackBg} ${
        disabled && !isLoading && !effectiveConfirmed ? 'opacity-50' : ''
      } ${className}`}
    >
      {/* Center instructional label */}
      <motion.div
        style={{ opacity: isLoading || effectiveConfirmed ? 1 : textOpacity }}
        className="pointer-events-none absolute inset-0 flex items-center justify-center px-14"
      >
        <span className="text-xs sm:text-[13px] font-bold tracking-tight text-white truncate">
          {isLoading
            ? loadingLabel
            : effectiveConfirmed
              ? confirmedLabel
              : label}
        </span>
      </motion.div>

      {/* Draggable Circular Thumb Handle */}
      {isLoading || effectiveConfirmed ? (
        <motion.div
          layout
          transition={RESPONSIVE_SPRING}
          className="ml-auto w-12 h-12 rounded-full bg-white text-[#003D29] flex items-center justify-center shadow-md shrink-0 z-10"
        >
          {isLoading ? (
            <Loader2 className="w-5 h-5 animate-spin" strokeWidth={2} />
          ) : (
            <Check className="w-5 h-5 text-emerald-700" strokeWidth={2.25} />
          )}
        </motion.div>
      ) : (
        <motion.button
          type="button"
          aria-label={label}
          disabled={interactionLocked}
          drag={interactionLocked ? false : 'x'}
          dragConstraints={{ left: 0, right: maxDragX }}
          dragElastic={0.04}
          dragMomentum={false}
          style={{ x }}
          whileTap={{ scale: 0.97 }}
          onDragEnd={(_, info) => {
            const threshold = maxDragX * CONFIRM_RATIO_THRESHOLD;
            const currentX = x.get();
            if (currentX >= threshold || info.offset.x >= threshold) {
              void triggerConfirm();
            } else {
              x.set(0);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              void triggerConfirm();
            }
          }}
          transition={RESPONSIVE_SPRING}
          className="relative z-10 w-12 h-12 rounded-full bg-white text-[#003D29] flex items-center justify-center shadow-[0_4px_14px_rgba(0,0,0,0.24)] cursor-grab active:cursor-grabbing touch-none shrink-0"
        >
          {icon ?? <ChevronRight className="w-5 h-5" strokeWidth={2.25} />}
        </motion.button>
      )}
    </motion.div>
  );
}
