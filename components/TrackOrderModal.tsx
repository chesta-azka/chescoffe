'use client';

import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, PackageSearch, X } from 'lucide-react';
import { useUI } from '@/context/UIContext';
import { normalizeAndValidateOrderCode } from '@/lib/catalog-utils';
import {
  BACKDROP_TRANSITION,
  CONTEXTUAL_POPOVER_VARIANTS,
} from '@/lib/motion';
import { MotionButton } from '@/components/ui/MotionButton';

export function TrackOrderModal() {
  const { isTrackModalOpen, closeTrackModal } = useUI();
  const isClient = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );

  useEffect(() => {
    if (!isTrackModalOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeTrackModal();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isTrackModalOpen, closeTrackModal]);

  if (!isClient) return null;

  return createPortal(
    <AnimatePresence>
      {isTrackModalOpen && <TrackOrderModalContent onClose={closeTrackModal} />}
    </AnimatePresence>,
    document.body
  );
}

function TrackOrderModalContent({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [orderCode, setOrderCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const validation = normalizeAndValidateOrderCode(orderCode);
    if (!validation.valid) {
      setError(validation.error);
      return;
    }

    setError(null);
    onClose();
    router.push(`/track/${encodeURIComponent(validation.normalizedCode)}`);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="track-order-modal-title"
      className="fixed inset-0 z-[60] flex items-center justify-center p-4"
    >
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={BACKDROP_TRANSITION}
        onClick={onClose}
        className="fixed inset-0 z-[55] bg-[#0A1410]/45 backdrop-blur-md"
      />

      <motion.div
        variants={CONTEXTUAL_POPOVER_VARIANTS}
        initial="hidden"
        animate="visible"
        exit="exit"
        style={{ transformOrigin: 'center' }}
        className="relative z-[60] w-full max-w-[440px] bg-[#F5F7F6] border border-[#E5E7EB] rounded-2xl overflow-hidden shadow-[0_12px_32px_rgba(0,61,41,0.16)]"
      >
        <div className="px-6 pt-5 pb-4 bg-white border-b border-[#E5E7EB] flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#E6F2EE] flex items-center justify-center shrink-0 mt-0.5">
              <PackageSearch
                className="w-4 h-4 text-[#003D29]"
                strokeWidth={1.5}
              />
            </div>
            <div>
              <h2
                id="track-order-modal-title"
                className="text-base font-semibold tracking-[-0.02em] text-[#0A1410]"
              >
                Lacak Pesanan
              </h2>
              <p className="mt-0.5 text-xs text-[#4B5563] leading-relaxed">
                Pantau status racikan dan live GPS kurir tanpa perlu login.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal lacak pesanan"
            className="w-8 h-8 rounded-lg bg-[#F5F7F6] border border-[#E5E7EB] text-[#4B5563] hover:text-[#0A1410] flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={1.5} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label
              htmlFor="track-order-code-input"
              className="block text-xs font-semibold text-[#0A1410] mb-2"
            >
              Kode Pesanan
            </label>
            <input
              id="track-order-code-input"
              type="text"
              value={orderCode}
              onChange={(e) => {
                setOrderCode(e.target.value.toUpperCase());
                if (error) setError(null);
              }}
              placeholder="Contoh: CHES-8492A"
              autoComplete="off"
              autoFocus
              className="w-full h-12 px-4 rounded-xl bg-white border border-[#E5E7EB] font-mono tabular-nums text-sm tracking-wider uppercase text-[#0A1410] placeholder:text-[#9CA3AF] placeholder:normal-case placeholder:tracking-normal focus:outline-none focus:border-[#003D29] focus:ring-2 focus:ring-[#003D29]/15 transition-colors"
            />
            {error && (
              <p role="alert" className="mt-2 text-xs text-[#B91C1C]">
                {error}
              </p>
            )}
          </div>

          <MotionButton
            type="submit"
            className="w-full h-11 px-4 rounded-xl bg-[#003D29] text-white text-sm font-semibold hover:bg-[#002B1D] transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <span>Lihat Status Pesanan</span>
            <ArrowRight className="w-4 h-4" strokeWidth={1.5} />
          </MotionButton>
        </form>
      </motion.div>
    </div>
  );
}
