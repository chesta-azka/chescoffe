'use client';

import React from 'react';
import { motion } from 'framer-motion';
import { CheckCircle2, Truck } from 'lucide-react';
import {
  calculateFreeShippingProgress,
  FREE_SHIPPING_THRESHOLD,
} from '@/lib/addons';
import { formatRupiah } from '@/lib/cart-utils';

interface FreeShippingProgressBarProps {
  subtotal: number;
  threshold?: number;
  className?: string;
}

export function FreeShippingProgressBar({
  subtotal,
  threshold = FREE_SHIPPING_THRESHOLD,
  className = '',
}: FreeShippingProgressBarProps) {
  const progress = calculateFreeShippingProgress(subtotal, threshold);

  return (
    <div
      data-testid="free-shipping-progress-bar"
      data-unlocked={progress.unlocked ? 'true' : 'false'}
      className={`rounded-[20px] p-3.5 transition-colors ${
        progress.unlocked
          ? 'bg-emerald-50/90 backdrop-blur-md border border-emerald-500/30 shadow-[0_8px_22px_rgba(5,150,105,0.12)]'
          : 'glass-light'
      } ${className}`}
    >
      <div className="flex items-start gap-2.5">
        <div
          className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
            progress.unlocked
              ? 'bg-emerald-600 text-white shadow-[0_4px_12px_rgba(5,150,105,0.3)]'
              : 'bg-[#E6F2EE] text-[#003D29]'
          }`}
        >
          {progress.unlocked ? (
            <CheckCircle2 className="w-4 h-4" strokeWidth={2.2} />
          ) : (
            <Truck className="w-4 h-4" strokeWidth={1.85} />
          )}
        </div>

        <div className="flex-1 min-w-0">
          {progress.unlocked ? (
            <p className="text-xs font-semibold text-emerald-900 leading-snug">
              Selamat! Kamu dapat{' '}
              <span className="font-bold text-emerald-700">GRATIS ONGKIR</span>{' '}
              (0–4 km) 🎉
            </p>
          ) : (
            <p className="text-xs text-[#0A1410] leading-snug">
              Tambah{' '}
              <span className="font-mono tabular-nums font-bold text-[#003D29]">
                {formatRupiah(progress.remaining)} lagi
              </span>{' '}
              untuk dapat{' '}
              <span className="font-bold text-[#003D29]">GRATIS ONGKIR</span>{' '}
              (0–4 km)!
            </p>
          )}

          <div className="mt-2 flex items-center gap-2">
            <div
              role="progressbar"
              aria-label="Progress gratis ongkir"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progress.percent}
              className={`flex-1 h-2 rounded-full overflow-hidden ${
                progress.unlocked ? 'bg-emerald-200/80' : 'bg-[#003D29]/12'
              }`}
            >
              <motion.div
                initial={false}
                animate={{ width: `${progress.percent}%` }}
                transition={{
                  type: 'spring',
                  stiffness: 260,
                  damping: 26,
                  mass: 0.7,
                }}
                className={`h-full rounded-full ${
                  progress.unlocked
                    ? 'bg-gradient-to-r from-emerald-500 to-emerald-600'
                    : 'bg-gradient-to-r from-[#003D29] to-[#059669]'
                }`}
              />
            </div>

            <span
              className={`font-mono tabular-nums text-[10px] font-bold shrink-0 ${
                progress.unlocked ? 'text-emerald-700' : 'text-[#003D29]'
              }`}
            >
              {progress.percent}%
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
