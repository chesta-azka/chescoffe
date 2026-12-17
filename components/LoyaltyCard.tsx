'use client';

import React, { useMemo } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Check,
  Coffee,
  Gift,
  LogIn,
  Trophy,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import {
  computeLoyaltyProgress,
  LOYALTY_STARTER_STAMPS,
  LOYALTY_TARGET_STAMPS,
} from '@/lib/loyalty';
import { CHESCOFFE_EASE } from '@/lib/motion';
import { MotionLink } from '@/components/ui/MotionButton';
import { LoyaltyCardSkeleton } from '@/components/ui/SkeletonShimmer';

interface LoyaltyCardProps {
  compact?: boolean;
}

export function LoyaltyCard({ compact = false }: LoyaltyCardProps) {
  const { user, userProfile, authReady, profileLoading } = useAuth();

  const stamps = user ? (userProfile?.stamps ?? LOYALTY_STARTER_STAMPS) : LOYALTY_STARTER_STAMPS;
  const freeDrinksAvailable = user ? (userProfile?.freeDrinksAvailable ?? 0) : 0;

  const progress = useMemo(
    () => computeLoyaltyProgress(stamps, freeDrinksAvailable),
    [stamps, freeDrinksAvailable]
  );

  const memberName =
    userProfile?.displayName ||
    user?.displayName ||
    user?.email?.split('@')[0] ||
    'Member Chescoffe';

  if (!authReady || profileLoading) {
    return <LoyaltyCardSkeleton />;
  }

  return (
    <section
      aria-label="Kartu Stempel Loyalitas Chescoffe"
      className="bg-white border border-[#E5E7EB] rounded-2xl overflow-hidden shadow-[0_2px_8px_rgba(17,24,39,0.04)]"
    >
      {/* Forest Green Header Band */}
      <div className="bg-[#006041] text-white px-5 sm:px-6 py-4 sm:py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-medium text-[#E6F2EE]">
            <Coffee className="w-4 h-4 shrink-0" strokeWidth={1.5} />
            <span>Chescoffe Rewards · Kartu 10 Stempel</span>
          </div>
          <h2 className="mt-1 text-lg sm:text-xl font-semibold tracking-[-0.02em] text-white truncate">
            {user ? `Halo, ${memberName}` : 'Kumpulkan 10 Stempel, Gratis 1 Kopi'}
          </h2>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {progress.freeDrinksAvailable > 0 && (
            <span className="h-8 px-3 rounded-xl bg-white text-[#006041] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap">
              <Gift className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span className="font-mono tabular-nums">
                {progress.freeDrinksAvailable}
              </span>{' '}
              <span>Kopi Gratis</span>
            </span>
          )}
          <div className="h-9 px-3.5 rounded-xl bg-[#004B32] text-white inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="font-mono tabular-nums text-sm font-semibold">
              {progress.currentStamps}/{LOYALTY_TARGET_STAMPS}
            </span>
            <span className="text-xs text-[#E6F2EE]">Stempel</span>
          </div>
        </div>
      </div>

      {/* Main Stamp Grid & Progress */}
      <div className={compact ? 'p-4 sm:p-5 space-y-4' : 'p-5 sm:p-6 space-y-5'}>
        {/* Progress headline & bar */}
        <div className="space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
            <p className="text-sm font-semibold text-[#111827]">
              {!authReady || profileLoading
                ? 'Memuat progres stempel loyalitas...'
                : progress.progressText}
            </p>
            <span className="text-xs font-medium text-[#006041] bg-[#E6F2EE] px-2.5 py-1 rounded-lg self-start sm:self-auto whitespace-nowrap">
              Bonus 2 Stempel Awal FREE
            </span>
          </div>

          <div
            role="progressbar"
            aria-label="Progres stempel loyalitas"
            aria-valuenow={progress.currentStamps}
            aria-valuemin={0}
            aria-valuemax={LOYALTY_TARGET_STAMPS}
            className="w-full h-2 rounded-full bg-[#E6F2EE] overflow-hidden"
          >
            <motion.div
              className="h-full rounded-full bg-[#006041]"
              initial={{ width: 0 }}
              animate={{ width: `${progress.progressPercent}%` }}
              transition={{ duration: 0.3, ease: CHESCOFFE_EASE }}
            />
          </div>
        </div>

        {/* 2 rows x 5 columns Stamp Grid */}
        <div
          data-testid="loyalty-stamp-grid"
          className="grid grid-cols-5 gap-2 sm:gap-3"
        >
          {progress.slots.map((slot) => {
            if (slot.isFreeBonus) {
              return (
                <div
                  key={slot.slotNumber}
                  aria-label={`Stempel ${slot.slotNumber}: Bonus gratis terisi`}
                  className="aspect-square sm:aspect-[5/4] rounded-xl bg-[#006041] text-white p-2 flex flex-col items-center justify-center gap-1 text-center"
                >
                  <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-white/15 flex items-center justify-center">
                    <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-white" strokeWidth={2} />
                  </div>
                  <span className="font-mono tabular-nums text-[10px] sm:text-[11px] font-semibold tracking-wider uppercase text-[#E6F2EE]">
                    FREE
                  </span>
                </div>
              );
            }

            if (slot.isRewardSlot) {
              return (
                <div
                  key={slot.slotNumber}
                  aria-label={`Stempel 10: Hadiah 1 Kopi Gratis ${slot.isFilled ? 'tercapai' : 'belum tercapai'}`}
                  className={`aspect-square sm:aspect-[5/4] rounded-xl p-2 flex flex-col items-center justify-center gap-1 text-center border transition-colors ${
                    slot.isFilled
                      ? 'bg-[#006041] border-[#006041] text-white'
                      : 'bg-[#E6F2EE] border-[#006041]/30 text-[#006041]'
                  }`}
                >
                  <Trophy
                    className="w-4 h-4 sm:w-5 sm:h-5"
                    strokeWidth={1.5}
                  />
                  <span className="text-[10px] sm:text-[11px] font-semibold leading-tight">
                    1 Gratis
                  </span>
                </div>
              );
            }

            if (slot.isFilled) {
              return (
                <div
                  key={slot.slotNumber}
                  aria-label={`Stempel ${slot.slotNumber}: Terisi`}
                  className="aspect-square sm:aspect-[5/4] rounded-xl bg-[#006041] text-white p-2 flex flex-col items-center justify-center gap-1 text-center"
                >
                  <Coffee className="w-4 h-4 sm:w-5 sm:h-5" strokeWidth={1.5} />
                  <span className="font-mono tabular-nums text-[10px] sm:text-[11px] font-medium text-[#E6F2EE]">
                    #{String(slot.slotNumber).padStart(2, '0')}
                  </span>
                </div>
              );
            }

            return (
              <div
                key={slot.slotNumber}
                aria-label={`Stempel ${slot.slotNumber}: Belum terisi`}
                className="aspect-square sm:aspect-[5/4] rounded-xl bg-[#F9FAF8] border border-dashed border-[#D1D5DB] text-[#4B5563] p-2 flex flex-col items-center justify-center gap-1 text-center"
              >
                <Coffee
                  className="w-4 h-4 text-[#9CA3AF]"
                  strokeWidth={1.5}
                />
                <span className="font-mono tabular-nums text-[10px] sm:text-[11px] font-medium text-[#4B5563]">
                  {String(slot.slotNumber).padStart(2, '0')}
                </span>
              </div>
            );
          })}
        </div>

        {/* Logged-out CTA vs Logged-in Benefit Footer */}
        {!user ? (
          <div className="pt-4 border-t border-[#E5E7EB] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-[#111827]">
                Masuk / Daftar untuk klaim 2 Stempel Gratis sekarang!
              </p>
              <p className="text-xs text-[#4B5563]">
                Plus potongan member otomatis 10% di setiap transaksi kopi.
              </p>
            </div>
            <MotionLink
              href="/login?tab=register"
              className="h-11 px-5 rounded-xl bg-[#006041] text-white text-xs sm:text-sm font-semibold hover:bg-[#004B32] transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
            >
              <LogIn className="w-4 h-4" strokeWidth={1.5} />
              <span>Klaim 2 Stempel Gratis</span>
            </MotionLink>
          </div>
        ) : (
          <div className="pt-4 border-t border-[#E5E7EB] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-[#4B5563]">
              Setiap pesanan kopi yang selesai otomatis menambah stempel di akun{' '}
              <span className="font-medium text-[#111827]">
                {userProfile?.email || user.email}
              </span>
              .
            </p>
            <MotionLink
              href="/menu"
              className="h-10 px-4 rounded-xl bg-[#E6F2EE] text-[#006041] text-xs font-semibold hover:bg-[#D5EAE2] transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <span>Pesan Kopi Sekarang</span>
              <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.5} />
            </MotionLink>
          </div>
        )}
      </div>
    </section>
  );
}
