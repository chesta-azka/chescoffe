'use client';

import React, { useEffect, useRef, useState } from 'react';
import { animate } from 'framer-motion';
import { useSafeReducedMotion } from '@/hooks/useSafeReducedMotion';
import { CHESCOFFE_EASE } from '@/lib/motion';
import { formatRollingDisplay } from '@/lib/rolling-number';

export { formatRollingDisplay };

export interface RollingNumberProps {
  value: number;
  prefix?: string;
  suffix?: string;
  decimals?: number;
  locale?: string;
  formatter?: (value: number) => string;
  className?: string;
}

export function RollingNumber({
  value,
  prefix = '',
  suffix = '',
  decimals = 0,
  locale = 'id-ID',
  formatter,
  className = '',
}: RollingNumberProps) {
  const prefersReducedMotion = useSafeReducedMotion();
  const safeTarget = Number.isFinite(value) ? value : 0;
  const [displayValue, setDisplayValue] = useState<number>(safeTarget);
  const prevValueRef = useRef<number>(safeTarget);

  useEffect(() => {
    if (prefersReducedMotion) {
      prevValueRef.current = safeTarget;
      const timer = window.setTimeout(() => setDisplayValue(safeTarget), 0);
      return () => window.clearTimeout(timer);
    }

    const from = prevValueRef.current;
    if (from === safeTarget) return;

    const controls = animate(from, safeTarget, {
      duration: 0.36,
      ease: CHESCOFFE_EASE,
      onUpdate(latest) {
        setDisplayValue(latest);
      },
      onComplete() {
        prevValueRef.current = safeTarget;
        setDisplayValue(safeTarget);
      },
    });

    return () => {
      prevValueRef.current = safeTarget;
      controls.stop();
    };
  }, [safeTarget, prefersReducedMotion]);

  const renderedValue = prefersReducedMotion ? safeTarget : displayValue;
  const formattedText = formatRollingDisplay(renderedValue, {
    prefix,
    suffix,
    decimals,
    locale,
    formatter,
  });

  return (
    <span className={`tabular-nums inline-block ${className}`}>
      {formattedText}
    </span>
  );
}
