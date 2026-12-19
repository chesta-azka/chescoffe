'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ShieldCheck, Star } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useUser } from '@/context/UserContext';
import { useUserPresence } from '@/hooks/useUserPresence';
import { useStoreStatus } from '@/hooks/useStoreStatus';
import {
  buildDiceBearAvatarUrl,
  generateForestGreenSvgAvatar,
} from '@/lib/avatar';
import { optimizeCloudinaryUrl } from '@/lib/imageToWebp';
import { CartDrawer } from '@/components/CartDrawer';
import { TrackOrderModal } from '@/components/TrackOrderModal';

export interface BuyerAppShellProps {
  mode: 'home' | 'subpage';
  title?: string;
  subtitle?: string;
  backHref?: string;
  rightAction?: React.ReactNode;
  isOpen?: boolean;
  openHour?: string;
  closeHour?: string;
  /** Optional wider container on desktop for multi-column pages like Checkout / Tracking */
  desktopWidth?: 'app' | 'wide';
  /** Extra bottom padding when page has its own sticky submit bar (e.g. Checkout) */
  bottomPaddingClass?: string;
  children: React.ReactNode;
}

function getDynamicGreeting(hour: number, firstName: string | null): string {
  if (!firstName) {
    return 'Halo, Coffee Lovers!';
  }
  if (hour >= 5 && hour <= 10) {
    return `Selamat Pagi, ${firstName}`;
  }
  if (hour >= 11 && hour <= 17) {
    return `Halo, ${firstName}`;
  }
  return `Masih Melek, ${firstName}?`;
}

export function BuyerAppShell({
  mode,
  title,
  subtitle,
  backHref = '/',
  rightAction,
  isOpen = true,
  openHour = '08:00',
  closeHour = '22:00',
  desktopWidth = 'app',
  bottomPaddingClass = 'pb-36',
  children,
}: BuyerAppShellProps) {
  const router = useRouter();
  const { isAdmin } = useAuth();
  const { user, profile: userProfile, stamps } = useUser();
  const {
    storeMode: liveStoreMode,
    isOpen: liveIsOpen,
    queueDelayMinutes,
    isLoaded: statusLoaded,
  } = useStoreStatus();
  useUserPresence();
  const resolvedIsOpen = statusLoaded ? liveIsOpen : isOpen;
  const resolvedMode = statusLoaded
    ? liveStoreMode
    : resolvedIsOpen
      ? 'OPEN'
      : 'CLOSED';
  const baseMinEta = 15 + queueDelayMinutes;
  const baseMaxEta = 25 + queueDelayMinutes;

  // Read device local hour ONLY inside useEffect to avoid hydration mismatch
  const [localHour, setLocalHour] = useState<number | null>(null);
  const [failedAvatarSrc, setFailedAvatarSrc] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setLocalHour(new Date().getHours());
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const rawName =
    userProfile?.displayName?.trim() ||
    user?.displayName?.trim() ||
    user?.email?.split('@')[0]?.trim() ||
    null;
  const firstName = rawName ? rawName.split(/\s+/)[0].slice(0, 18) : null;

  const greetingText =
    localHour !== null
      ? getDynamicGreeting(localHour, firstName)
      : firstName
        ? `Halo, ${firstName}`
        : 'Halo, Coffee Lovers!';

  const stampsCount = user ? Math.min(10, Math.max(0, stamps)) : 2;
  const stampHref = user ? '/#loyalty-card' : '/login?tab=register';
  const avatarSeed = rawName || user?.email || 'chescoffe-guest';
  const fallbackSvg = generateForestGreenSvgAvatar(avatarSeed);
  const candidateAvatar = userProfile?.photoURL
    ? optimizeCloudinaryUrl(userProfile.photoURL)
    : buildDiceBearAvatarUrl(avatarSeed);
  const resolvedAvatar =
    failedAvatarSrc === candidateAvatar ? fallbackSvg : candidateAvatar;

  const containerMaxWidth =
    desktopWidth === 'wide' ? 'max-w-6xl' : 'max-w-2xl';

  const handleBack = () => {
    if (backHref) {
      router.push(backHref);
      return;
    }
    router.back();
  };

  return (
    <div className="relative min-h-screen bg-[#F5F7F6] text-[#0A1410] overflow-x-clip">
      {/* Static Ambient Glow Layer (Zero animation, 60 FPS GPU-friendly) */}
      <div
        aria-hidden="true"
        className="fixed inset-0 -z-10 pointer-events-none overflow-hidden"
      >
        <div className="absolute -top-28 -left-24 w-80 h-80 rounded-full bg-[#003D29]/14 blur-3xl" />
        <div className="absolute top-1/3 -right-28 w-72 h-72 rounded-full bg-[#10B981]/10 blur-3xl" />
        <div className="absolute -bottom-24 left-1/4 w-80 h-80 rounded-full bg-[#059669]/8 blur-3xl" />
      </div>

      {/* Unified Centered App Frame on Desktop, Full-Bleed Native APK on Mobile */}
      <div
        className={`relative min-h-screen flex flex-col mx-auto w-full ${containerMaxWidth} ${
          desktopWidth === 'app'
            ? 'md:border-x md:border-black/[0.05] md:bg-[#F5F7F6]/65'
            : ''
        }`}
      >
        {/* Unified Sticky Apple Liquid Glass Top Header */}
        <header
          data-testid={
            mode === 'home' ? 'personal-home-header' : 'buyer-subpage-header'
          }
          className="sticky top-0 z-30 h-14 px-4 sm:px-5 glass-light border-t-0 border-x-0 rounded-none flex items-center justify-between gap-3"
        >
          {mode === 'home' ? (
            <>
              {/* Left: Dynamic Personal Greeting + Real-Time Store Status */}
              <div className="min-w-0 flex-1">
                <p
                  data-testid="personal-greeting"
                  className="text-[15px] font-bold tracking-[-0.02em] text-[#0A1410] truncate leading-tight"
                >
                  {greetingText}
                </p>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span className="relative flex h-2 w-2 shrink-0">
                    {resolvedMode === 'OPEN' && (
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                    )}
                    <span
                      className={`relative inline-flex rounded-full h-2 w-2 ${
                        resolvedMode === 'OPEN'
                          ? 'bg-emerald-600'
                          : resolvedMode === 'PICKUP_ONLY'
                            ? 'bg-amber-500'
                            : 'bg-[#B91C1C]'
                      }`}
                    />
                  </span>
                  <span
                    className={`text-[11px] font-medium truncate ${
                      resolvedMode === 'OPEN'
                        ? 'text-[#003D29]'
                        : resolvedMode === 'PICKUP_ONLY'
                          ? 'text-amber-800'
                          : 'text-[#B91C1C]'
                    }`}
                    title={`Jam operasional ${openHour}–${closeHour} WIB`}
                  >
                    {resolvedMode === 'OPEN'
                      ? queueDelayMinutes > 0
                        ? `Kedai Buka · Antrean ramai (${baseMinEta}–${baseMaxEta} mnt)`
                        : `Kedai Buka · Est. ${baseMinEta}–${baseMaxEta} mnt`
                      : resolvedMode === 'PICKUP_ONLY'
                        ? queueDelayMinutes > 0
                          ? `Pick-Up Only · Est. ${10 + queueDelayMinutes}–${15 + queueDelayMinutes} mnt`
                          : 'Pick-Up Only · Khusus Ambil Sendiri'
                        : `Tutup · Buka ${openHour} WIB`}
                  </span>
                </div>
              </div>

              {/* Right: Optional Admin badge + Mini Stamp Pill + Round Profile Avatar */}
              <div className="flex items-center gap-2 shrink-0">
                {isAdmin && (
                  <Link
                    href="/admin"
                    aria-label="Masuk Panel Admin"
                    className="h-9 px-2.5 rounded-full bg-white/85 border border-black/8 text-[#003D29] text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-[#E6F2EE] active:scale-[0.97] transition-transform"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" strokeWidth={1.85} />
                    <span className="hidden sm:inline">Admin</span>
                  </Link>
                )}

                <Link
                  href={stampHref}
                  aria-label={`Stempel loyalty ${stampsCount} dari 10`}
                  className="h-9 px-2.5 rounded-full bg-[#E6F2EE]/90 border border-[#003D29]/15 text-[#003D29] inline-flex items-center gap-1 hover:bg-[#d7ebe4] active:scale-[0.97] transition-all whitespace-nowrap"
                >
                  <span className="font-mono tabular-nums text-xs font-bold">
                    {stampsCount}/10
                  </span>
                  <Star
                    className="w-3.5 h-3.5 fill-[#003D29] text-[#003D29]"
                    strokeWidth={1.5}
                  />
                </Link>

                <Link
                  href="/profile"
                  aria-label="Buka halaman profil"
                  className="w-9 h-9 rounded-full overflow-hidden border-2 border-white ring-1 ring-[#003D29]/20 bg-[#E6F2EE] shrink-0 active:scale-[0.95] transition-transform"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={resolvedAvatar}
                    alt={firstName ? `Avatar ${firstName}` : 'Profil Chescoffe'}
                    decoding="async"
                    onError={() => setFailedAvatarSrc(candidateAvatar)}
                    className="w-full h-full object-cover"
                  />
                </Link>
              </div>
            </>
          ) : (
            <>
              {/* Left: Round Glass Back Button + Concise Subpage Title */}
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <button
                  type="button"
                  onClick={handleBack}
                  aria-label="Kembali"
                  className="w-9 h-9 rounded-full bg-white/85 border border-black/8 text-[#0A1410] hover:bg-white active:scale-[0.95] transition-all flex items-center justify-center shrink-0 shadow-[0_2px_8px_rgba(0,61,41,0.06)] cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" strokeWidth={2} />
                </button>
                <div className="min-w-0">
                  {subtitle && (
                    <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#003D29] truncate leading-none mb-0.5">
                      {subtitle}
                    </p>
                  )}
                  <h1 className="text-[17px] font-bold tracking-[-0.02em] text-[#0A1410] truncate leading-tight">
                    {title || 'Chescoffe'}
                  </h1>
                </div>
              </div>

              {/* Right: Single Contextual Action Slot */}
              {rightAction ? (
                <div className="flex items-center gap-2 shrink-0">
                  {rightAction}
                </div>
              ) : null}
            </>
          )}
        </header>

        {/* Standardized Airy App Body */}
        <main
          className={`relative z-0 flex-1 w-full px-5 pt-5 space-y-6 ${bottomPaddingClass}`}
        >
          {children}
        </main>
      </div>

      <CartDrawer />
      <TrackOrderModal />
    </div>
  );
}
