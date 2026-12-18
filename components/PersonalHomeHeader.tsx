'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Coffee,
  PackageSearch,
  ShieldCheck,
  ShoppingBag,
  Star,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useUser } from '@/context/UserContext';
import { useCart } from '@/context/CartContext';
import { useUI } from '@/context/UIContext';
import {
  buildDiceBearAvatarUrl,
  generateForestGreenSvgAvatar,
} from '@/lib/avatar';
import { optimizeCloudinaryUrl } from '@/lib/imageToWebp';

interface PersonalHomeHeaderProps {
  isOpen: boolean;
  openHour: string;
  closeHour: string;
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

export function PersonalHomeHeader({
  isOpen,
  openHour,
  closeHour,
}: PersonalHomeHeaderProps) {
  const pathname = usePathname();
  const { isAdmin } = useAuth();
  const { user, profile: userProfile, stamps } = useUser();
  const { itemCount, isHydrated } = useCart();
  const { openCart, openTrackModal } = useUI();

  // Read local device hour ONLY inside useEffect to prevent SSR/CSR hydration mismatch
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

  const navLinks = [
    { href: '/', label: 'Beranda' },
    { href: '/menu', label: 'Menu' },
    { href: '/orders', label: 'Pesanan' },
  ];

  return (
    <header
      className="sticky top-0 z-40 bg-white/75 backdrop-blur-md backdrop-saturate-150 border-b border-white/60 shadow-[0_1px_0_rgba(10,20,16,0.05)]"
      data-testid="personal-home-header"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 sm:h-[68px] flex items-center justify-between gap-3">
        {/* Left: Personal Greeting + Real-time Store Status */}
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href="/"
            aria-label="Chescoffe Beranda"
            className="hidden sm:flex w-9 h-9 rounded-xl bg-[#003D29] text-white items-center justify-center shrink-0 shadow-[0_4px_12px_rgba(0,61,41,0.2)]"
          >
            <Coffee className="w-4 h-4" strokeWidth={1.75} />
          </Link>

          <div className="min-w-0">
            <p
              className="text-sm sm:text-[15px] font-semibold tracking-[-0.02em] text-[#0A1410] truncate"
              data-testid="personal-greeting"
            >
              {greetingText}
            </p>
            <div className="flex items-center gap-1.5 mt-0.5">
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  isOpen ? 'bg-emerald-600' : 'bg-[#B91C1C]'
                }`}
              />
              <span
                className={`text-[11px] font-medium truncate ${
                  isOpen ? 'text-[#003D29]' : 'text-[#B91C1C]'
                }`}
                title={`Jam operasional ${openHour}–${closeHour} WIB`}
              >
                {isOpen
                  ? 'Kedai Buka · Est. 15–25 mnt'
                  : `Kedai Sedang Tutup · Buka ${openHour}`}
              </span>
            </div>
          </div>
        </div>

        {/* Center: Clean Desktop Navigation */}
        <nav
          aria-label="Navigasi utama"
          className="hidden md:flex items-center gap-1"
        >
          {navLinks.map((item) => {
            const isActive =
              item.href === '/'
                ? pathname === '/'
                : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`px-3.5 py-2 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-[#E6F2EE] text-[#003D29] font-semibold'
                    : 'text-[#4B5563] hover:text-[#003D29] hover:bg-[#F5F7F6]'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
          <button
            type="button"
            onClick={openTrackModal}
            className="px-3.5 py-2 rounded-xl text-sm font-medium text-[#4B5563] hover:text-[#003D29] hover:bg-[#F5F7F6] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <PackageSearch className="w-4 h-4" strokeWidth={1.6} />
            <span>Lacak</span>
          </button>
          {isAdmin && (
            <Link
              href="/admin"
              className="px-3 py-2 rounded-xl text-sm font-semibold text-[#003D29] hover:bg-[#E6F2EE] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <ShieldCheck className="w-4 h-4" strokeWidth={1.75} />
              <span>Admin</span>
            </Link>
          )}
        </nav>

        {/* Right: Desktop Cart + Mini Stamp Pill + Round Profile Avatar */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={openCart}
            aria-label="Buka keranjang belanja"
            className="hidden md:inline-flex relative h-9 px-3.5 rounded-full bg-[#003D29] hover:bg-[#002B1D] text-white text-xs font-semibold items-center gap-1.5 transition-colors cursor-pointer shadow-[0_4px_12px_rgba(0,61,41,0.18)]"
          >
            <ShoppingBag className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Keranjang</span>
            {isHydrated && itemCount > 0 && (
              <span className="ml-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-white text-[#003D29] font-mono tabular-nums text-[10px] font-bold flex items-center justify-center">
                {itemCount > 99 ? '99+' : itemCount}
              </span>
            )}
          </button>

          <Link
            href={stampHref}
            aria-label={`Stempel loyalty ${stampsCount} dari 10`}
            className="h-9 px-2.5 sm:px-3 rounded-full bg-[#E6F2EE] border border-[#003D29]/15 text-[#003D29] inline-flex items-center gap-1 hover:bg-[#d7ebe4] transition-colors whitespace-nowrap"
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
            className="w-9 h-9 rounded-full overflow-hidden border-2 border-white ring-1 ring-[#003D29]/20 bg-[#E6F2EE] shrink-0 hover:ring-[#003D29]/50 transition-all"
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
      </div>
    </header>
  );
}
