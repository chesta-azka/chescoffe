'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Coffee,
  Gift,
  Loader2,
  LogIn,
  Phone,
  Trophy,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useUser } from '@/context/UserContext';
import { useUI } from '@/context/UIContext';
import {
  computeLoyaltyProgress,
  LOYALTY_STARTER_STAMPS,
  LOYALTY_TARGET_STAMPS,
} from '@/lib/loyalty';
import {
  loadGuestProfileFromStorage,
  saveGuestProfileToStorage,
} from '@/lib/guest-profile';
import { isValidIndonesianWhatsApp } from '@/lib/shipping';
import { CHESCOFFE_EASE } from '@/lib/motion';
import { MotionButton, MotionLink } from '@/components/ui/MotionButton';
import { LoyaltyCardSkeleton } from '@/components/ui/SkeletonShimmer';

interface LoyaltyCardProps {
  compact?: boolean;
}

export function LoyaltyCard({ compact = false }: LoyaltyCardProps) {
  const { getIdToken } = useAuth();
  const {
    user,
    profile: userProfile,
    stamps: liveStamps,
    freeDrinksAvailable: liveFreeDrinks,
    welcomeClaimed,
    phone: livePhone,
    loading,
    isEmailVerified,
    applyProfilePatch,
  } = useUser();
  const { showToast } = useUI();

  const [phoneOverride, setPhoneOverride] = useState<string | null>(null);
  const [storedPhone, setStoredPhone] = useState('');
  const [isClaiming, setIsClaiming] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [claimSuccess, setClaimSuccess] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const stored = loadGuestProfileFromStorage();
      if (stored?.phone?.trim()) {
        setStoredPhone(stored.phone.trim());
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const claimPhone =
    phoneOverride !== null ? phoneOverride : livePhone || storedPhone;

  const stamps = user ? liveStamps : LOYALTY_STARTER_STAMPS;
  const freeDrinksAvailable = user ? liveFreeDrinks : 0;
  const welcomeBonusClaimed = user ? welcomeClaimed : true;

  // Disappears immediately as soon as welcomeClaimed becomes true
  const showWelcomeClaimForm = Boolean(
    user && isEmailVerified && !loading && !welcomeClaimed
  );

  const progress = useMemo(
    () =>
      computeLoyaltyProgress(
        stamps,
        freeDrinksAvailable,
        user ? isEmailVerified : true,
        welcomeBonusClaimed
      ),
    [stamps, freeDrinksAvailable, user, isEmailVerified, welcomeBonusClaimed]
  );

  const memberName =
    userProfile?.displayName ||
    user?.displayName ||
    user?.email?.split('@')[0] ||
    'Member Chescoffe';

  const handleClaimWelcomeBonus = async (e: React.FormEvent) => {
    e.preventDefault();
    setClaimError(null);
    setClaimSuccess(null);

    const trimmedPhone = claimPhone.trim();
    if (!isValidIndonesianWhatsApp(trimmedPhone)) {
      setClaimError(
        'Nomor WhatsApp harus diawali 08... atau 628... (10–14 digit).'
      );
      return;
    }

    setIsClaiming(true);
    try {
      const idToken = await getIdToken();
      if (!idToken) {
        setClaimError(
          'Sesi login belum siap. Silakan muat ulang atau masuk kembali.'
        );
        return;
      }

      const res = await fetch('/api/loyalty/claim-welcome', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ phone: trimmedPhone }),
      });

      const payload = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        stamps?: number;
        phone?: string;
        error?: string;
      };

      if (!res.ok) {
        setClaimError(
          payload.error ||
            'Klaim bonus tidak dapat diproses saat ini. Coba lagi sebentar.'
        );
        return;
      }

      const nextPhone = payload.phone || trimmedPhone;
      const nextStamps =
        typeof payload.stamps === 'number' && Number.isFinite(payload.stamps)
          ? Math.max(LOYALTY_STARTER_STAMPS, Math.floor(payload.stamps))
          : Math.max(LOYALTY_STARTER_STAMPS, liveStamps);

      // Instant real-time sync across Home Header, Home LoyaltyCard, and /profile
      applyProfilePatch({
        stamps: nextStamps,
        welcomeBonusClaimed: true,
        phone: nextPhone,
      });

      const existingGuest = loadGuestProfileFromStorage();
      saveGuestProfileToStorage({
        name: existingGuest?.name || userProfile?.displayName || '',
        phone: nextPhone,
        address: existingGuest?.address || userProfile?.address || '',
        landmark: existingGuest?.landmark || userProfile?.landmark || '',
        lat: existingGuest?.lat ?? null,
        lng: existingGuest?.lng ?? null,
      });

      setClaimSuccess('2 Stempel Awal Gratis berhasil diklaim ke akunmu!');
      showToast('2 Stempel Awal Gratis berhasil diklaim!', 'success');
    } catch {
      setClaimError('Jaringan terputus. Cek koneksi internet Anda lalu coba lagi.');
    } finally {
      setIsClaiming(false);
    }
  };

  if (loading) {
    return <LoyaltyCardSkeleton />;
  }

  return (
    <section
      aria-label="Kartu Stempel Loyalitas Chescoffe"
      className="bg-white border border-black/5 rounded-2xl overflow-hidden shadow-[0_4px_20px_rgba(0,61,41,0.05)]"
    >
      {/* Deep Forest Green Header Band */}
      <div className="bg-[#003D29] text-white px-5 sm:px-6 py-4 sm:py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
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
            <span className="h-8 px-3 rounded-xl bg-white text-[#003D29] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap">
              <Gift className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span className="font-mono tabular-nums">
                {progress.freeDrinksAvailable}
              </span>{' '}
              <span>Kopi Gratis</span>
            </span>
          )}
          <div className="h-9 px-3.5 rounded-xl bg-[#002B1D] text-white inline-flex items-center gap-1.5 whitespace-nowrap">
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
            <p className="text-sm font-semibold text-[#0A1410]">
              {loading
                ? 'Memuat progres stempel loyalitas...'
                : progress.progressText}
            </p>
            <span className="text-xs font-medium text-[#003D29] bg-[#E6F2EE] px-2.5 py-1 rounded-lg self-start sm:self-auto whitespace-nowrap">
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
              className="h-full rounded-full bg-[#003D29]"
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
                  className="aspect-square sm:aspect-[5/4] rounded-xl bg-[#003D29] text-white p-2 flex flex-col items-center justify-center gap-1 text-center"
                >
                  <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-white/15 flex items-center justify-center">
                    <Check
                      className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-white"
                      strokeWidth={2}
                    />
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
                      ? 'bg-[#003D29] border-[#003D29] text-white'
                      : 'bg-[#E6F2EE] border-[#003D29]/25 text-[#003D29]'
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
                  className="aspect-square sm:aspect-[5/4] rounded-xl bg-[#003D29] text-white p-2 flex flex-col items-center justify-center gap-1 text-center"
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
                className="aspect-square sm:aspect-[5/4] rounded-xl bg-[#F5F7F6] border border-dashed border-[#D1D5DB] text-[#4B5563] p-2 flex flex-col items-center justify-center gap-1 text-center"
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

        {/* Logged-out CTA vs Unverified Email vs WhatsApp Welcome Bonus Claim vs Active Member Footer */}
        {!user ? (
          <div className="pt-4 border-t border-black/5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-[#0A1410]">
                Masuk / Daftar untuk klaim 2 Stempel Gratis sekarang!
              </p>
              <p className="text-xs text-[#4B5563]">
                Plus potongan member otomatis 10% di setiap transaksi kopi.
              </p>
            </div>
            <MotionLink
              href="/login?tab=register"
              className="h-11 px-5 rounded-xl bg-[#003D29] text-white text-xs sm:text-sm font-semibold hover:bg-[#002B1D] transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
            >
              <LogIn className="w-4 h-4" strokeWidth={1.5} />
              <span>Klaim 2 Stempel Gratis</span>
            </MotionLink>
          </div>
        ) : !isEmailVerified ? (
          <div className="pt-4 border-t border-black/5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-[#B45309]">
                Email belum terverifikasi
              </p>
              <p className="text-xs text-[#4B5563]">
                Buka tautan verifikasi di email{' '}
                <span className="font-medium text-[#0A1410]">{user.email}</span>{' '}
                untuk membuka 2 Stempel Gratis &amp; diskon 10%.
              </p>
            </div>
            <MotionLink
              href="/login"
              className="h-10 px-4 rounded-xl bg-[#003D29] text-white text-xs font-semibold hover:bg-[#002B1D] transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <span>Verifikasi Email Sekarang</span>
              <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.5} />
            </MotionLink>
          </div>
        ) : showWelcomeClaimForm ? (
          <form
            onSubmit={handleClaimWelcomeBonus}
            className="pt-4 border-t border-black/5 space-y-3"
          >
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-[#0A1410]">
                Klaim 2 Stempel Awal Gratis via WhatsApp
              </p>
              <p className="text-xs text-[#4B5563]">
                Masukkan nomor WhatsApp aktif Anda (1 nomor WA hanya untuk 1
                kali klaim bonus member baru).
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Phone
                  className="w-4 h-4 text-[#4B5563] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  strokeWidth={1.5}
                />
                <input
                  type="tel"
                  inputMode="numeric"
                  aria-label="Nomor WhatsApp untuk klaim bonus stempel"
                  value={claimPhone}
                  onChange={(e) => {
                    setPhoneOverride(e.target.value);
                    if (claimError) setClaimError(null);
                  }}
                  placeholder="08xxxxxxxxxx"
                  maxLength={20}
                  className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-[#F5F7F6] border border-black/10 text-sm font-mono tabular-nums text-[#0A1410] placeholder:font-sans placeholder:text-[#9CA3AF] focus:bg-white focus:outline-none focus:border-[#003D29] transition-colors"
                />
              </div>

              <MotionButton
                type="submit"
                disabled={isClaiming}
                className="h-11 px-5 rounded-xl bg-[#003D29] text-white text-xs sm:text-sm font-semibold hover:bg-[#002B1D] disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isClaiming ? (
                  <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.5} />
                ) : (
                  <Gift className="w-4 h-4" strokeWidth={1.5} />
                )}
                <span>
                  {isClaiming ? 'Memproses...' : 'Klaim 2 Stempel Gratis'}
                </span>
              </MotionButton>
            </div>

            {claimError && (
              <div
                role="alert"
                className="rounded-xl bg-[#FEF2F2] border border-[#B91C1C]/25 px-3 py-2 flex items-start gap-2 text-xs text-[#B91C1C]"
              >
                <AlertCircle
                  className="w-4 h-4 shrink-0 mt-0.5"
                  strokeWidth={1.5}
                />
                <span>{claimError}</span>
              </div>
            )}

            {claimSuccess && (
              <div className="rounded-xl bg-[#E6F2EE] px-3 py-2 flex items-center gap-2 text-xs font-medium text-[#003D29]">
                <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={1.5} />
                <span>{claimSuccess}</span>
              </div>
            )}
          </form>
        ) : (
          <div className="pt-4 border-t border-black/5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-[#4B5563]">
              Setiap pesanan kopi yang selesai otomatis menambah stempel di akun{' '}
              <span className="font-medium text-[#0A1410]">
                {userProfile?.email || user.email}
              </span>
              .
            </p>
            <MotionLink
              href="/menu"
              className="h-10 px-4 rounded-xl bg-[#E6F2EE] text-[#003D29] text-xs font-semibold hover:bg-[#D5EAE2] transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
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
