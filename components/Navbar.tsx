'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ChevronDown,
  Coffee,
  LogIn,
  LogOut,
  Menu,
  PackageSearch,
  ShieldCheck,
  ShoppingBag,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useCart } from '@/context/CartContext';
import { useUI } from '@/context/UIContext';
import { LOYALTY_STARTER_STAMPS, LOYALTY_TARGET_STAMPS } from '@/lib/loyalty';
import {
  BACKDROP_TRANSITION,
  CART_BADGE_POP_TRANSITION,
  CHESCOFFE_EASE,
  CONTEXTUAL_POPOVER_VARIANTS,
} from '@/lib/motion';
import { MotionButton, MotionLink } from '@/components/ui/MotionButton';

interface NavbarProps {
  isOpen: boolean;
  openHour: string;
  closeHour: string;
}

export function Navbar({ isOpen, openHour, closeHour }: NavbarProps) {
  const pathname = usePathname();
  const { user, userProfile, authReady, isAdmin, signOut } = useAuth();
  const { itemCount, isHydrated } = useCart();
  const { openCart, openTrackModal } = useUI();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!mobileMenuOpen && !profileMenuOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
        setProfileMenuOpen(false);
      }
    };
    const handlePointerDown = (event: MouseEvent) => {
      if (
        profileMenuOpen &&
        profileMenuRef.current &&
        !profileMenuRef.current.contains(event.target as Node)
      ) {
        setProfileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('mousedown', handlePointerDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('mousedown', handlePointerDown);
    };
  }, [mobileMenuOpen, profileMenuOpen]);

  const firstName =
    userProfile?.displayName?.split(' ')[0] ??
    user?.displayName?.split(' ')[0] ??
    user?.email?.split('@')[0] ??
    'Member';

  const currentStamps = userProfile?.stamps ?? LOYALTY_STARTER_STAMPS;

  const navLinkClass = (active: boolean) =>
    `text-sm font-medium whitespace-nowrap transition-colors ${
      active
        ? 'text-[#006041] font-semibold'
        : 'text-[#4B5563] hover:text-[#006041]'
    }`;

  return (
    <>
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-[#E5E7EB]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <Link
              href="/"
              className="text-base sm:text-[17px] font-bold tracking-[0.14em] text-[#006041] uppercase whitespace-nowrap"
            >
              CHESCOFFE
            </Link>

            <span
              aria-hidden="true"
              className="hidden sm:inline-block h-4 w-px bg-[#E5E7EB]"
            />

            <div
              className="flex items-center gap-1.5 text-xs whitespace-nowrap"
              title={`Jam operasional ${openHour}–${closeHour}`}
            >
              <span
                className={`font-semibold ${
                  isOpen ? 'text-[#006041]' : 'text-[#B91C1C]'
                }`}
              >
                {isOpen ? 'Buka' : 'Tutup'}
              </span>
              <span className="hidden lg:inline font-mono tabular-nums text-[11px] text-[#4B5563]">
                · {openHour}–{closeHour}
              </span>
            </div>
          </div>

          <nav
            aria-label="Navigasi utama"
            className="hidden md:flex items-center gap-7"
          >
            <Link href="/" className={navLinkClass(pathname === '/')}>
              Beranda
            </Link>
            <Link href="/menu" className={navLinkClass(pathname === '/menu')}>
              Menu
            </Link>
            <button
              type="button"
              onClick={openTrackModal}
              className="text-sm font-medium text-[#4B5563] hover:text-[#006041] whitespace-nowrap transition-colors cursor-pointer"
            >
              Lacak Pesanan
            </button>
            {isAdmin && (
              <Link
                href="/admin"
                className={navLinkClass(pathname?.startsWith('/admin') ?? false)}
              >
                Admin
              </Link>
            )}
          </nav>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <MotionButton
              type="button"
              onClick={openCart}
              aria-label={`Buka keranjang${isHydrated && itemCount > 0 ? ` (${itemCount} item)` : ''}`}
              className="relative h-10 px-3.5 rounded-xl bg-white border border-[#E5E7EB] text-[#111827] hover:border-[#006041]/50 transition-colors inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <ShoppingBag
                className="w-4 h-4 text-[#006041]"
                strokeWidth={1.5}
              />
              <span className="hidden sm:inline text-xs font-semibold">
                Keranjang
              </span>
              {isHydrated && itemCount > 0 && (
                <motion.span
                  key={itemCount}
                  initial={{ scale: 1.25 }}
                  animate={{ scale: 1 }}
                  transition={CART_BADGE_POP_TRANSITION}
                  className="min-w-[20px] h-5 px-1.5 rounded-md bg-[#006041] text-white font-mono tabular-nums text-[11px] font-semibold inline-flex items-center justify-center"
                >
                  {itemCount}
                </motion.span>
              )}
            </MotionButton>

            <div className="hidden md:flex items-center">
              {!authReady ? (
                <div
                  aria-hidden="true"
                  className="h-10 w-32 rounded-xl chescoffe-shimmer"
                />
              ) : user ? (
                <div ref={profileMenuRef} className="relative">
                  <MotionButton
                    type="button"
                    onClick={() => setProfileMenuOpen((prev) => !prev)}
                    aria-expanded={profileMenuOpen}
                    aria-haspopup="menu"
                    className="h-10 px-3 rounded-xl bg-[#E6F2EE] text-[#006041] flex items-center gap-2 hover:bg-[#D5EAE2] transition-colors cursor-pointer"
                    title="Menu Akun & Stempel Loyalitas"
                  >
                    {user.photoURL ? (
                      <Image
                        src={user.photoURL}
                        alt={firstName}
                        width={20}
                        height={20}
                        referrerPolicy="no-referrer"
                        className="w-5 h-5 rounded-full object-cover"
                      />
                    ) : (
                      <User className="w-4 h-4" strokeWidth={1.5} />
                    )}
                    <span className="text-xs font-semibold max-w-[84px] truncate">
                      {firstName}
                    </span>
                    <span className="font-mono tabular-nums text-[11px] font-semibold px-1.5 py-0.5 rounded-md bg-white text-[#006041]">
                      {Math.min(currentStamps, LOYALTY_TARGET_STAMPS)}/10
                    </span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform duration-200 ${
                        profileMenuOpen ? 'rotate-180' : ''
                      }`}
                      strokeWidth={1.5}
                    />
                  </MotionButton>

                  <AnimatePresence>
                    {profileMenuOpen && (
                      <motion.div
                        role="menu"
                        aria-label="Menu akun member"
                        variants={CONTEXTUAL_POPOVER_VARIANTS}
                        initial="hidden"
                        animate="visible"
                        exit="exit"
                        style={{ transformOrigin: 'top right' }}
                        className="absolute right-0 mt-2 w-60 rounded-2xl bg-white border border-[#E5E7EB] shadow-[0_12px_32px_rgba(17,24,39,0.12)] p-2 z-50"
                      >
                        <div className="px-3 py-2 border-b border-[#E5E7EB]">
                          <p className="text-xs font-semibold text-[#111827] truncate">
                            {userProfile?.displayName ||
                              user.displayName ||
                              firstName}
                          </p>
                          <p className="text-[11px] text-[#4B5563] truncate">
                            {user.email}
                          </p>
                        </div>
                        <div className="py-1.5 space-y-0.5">
                          <Link
                            href="/#loyalty-card"
                            role="menuitem"
                            onClick={() => setProfileMenuOpen(false)}
                            className="flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold text-[#111827] hover:bg-[#E6F2EE] hover:text-[#006041] transition-colors"
                          >
                            <span className="flex items-center gap-2">
                              <Coffee className="w-3.5 h-3.5" strokeWidth={1.5} />
                              Kartu Stempel
                            </span>
                            <span className="font-mono tabular-nums text-[11px] text-[#006041]">
                              {Math.min(currentStamps, LOYALTY_TARGET_STAMPS)}/10
                            </span>
                          </Link>
                          {isAdmin && (
                            <Link
                              href="/admin"
                              role="menuitem"
                              onClick={() => setProfileMenuOpen(false)}
                              className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-[#006041] hover:bg-[#E6F2EE] transition-colors"
                            >
                              <ShieldCheck className="w-3.5 h-3.5" strokeWidth={1.5} />
                              <span>Dashboard Admin</span>
                            </Link>
                          )}
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setProfileMenuOpen(false);
                              void signOut();
                            }}
                            className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-[#B91C1C] hover:bg-[#FEF2F2] transition-colors cursor-pointer"
                          >
                            <LogOut className="w-3.5 h-3.5" strokeWidth={1.5} />
                            <span>Keluar Akun</span>
                          </button>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              ) : (
                <MotionLink
                  href="/login"
                  className="h-10 px-4 rounded-xl bg-[#006041] text-white text-xs font-semibold hover:bg-[#004B32] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <LogIn className="w-3.5 h-3.5" strokeWidth={1.5} />
                  <span>Masuk / Daftar</span>
                </MotionLink>
              )}
            </div>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={
                mobileMenuOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'
              }
              aria-expanded={mobileMenuOpen}
              className="md:hidden w-10 h-10 rounded-xl bg-white border border-[#E5E7EB] text-[#111827] flex items-center justify-center cursor-pointer"
            >
              {mobileMenuOpen ? (
                <X className="w-4 h-4" strokeWidth={1.5} />
              ) : (
                <Menu className="w-4 h-4" strokeWidth={1.5} />
              )}
            </button>
          </div>
        </div>
      </header>

      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="md:hidden fixed inset-0 z-50">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={BACKDROP_TRANSITION}
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 bg-[#111827]/40"
            />

            <motion.nav
              aria-label="Menu navigasi mobile"
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ duration: 0.24, ease: CHESCOFFE_EASE }}
              className="fixed top-0 right-0 bottom-0 w-[290px] max-w-[85vw] bg-[#F9FAF8] border-l border-[#E5E7EB] flex flex-col justify-between p-5"
            >
              <div>
                <div className="flex items-center justify-between pb-4 border-b border-[#E5E7EB]">
                  <span className="text-sm font-bold tracking-[0.14em] text-[#006041] uppercase">
                    CHESCOFFE
                  </span>
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    aria-label="Tutup menu navigasi"
                    className="w-9 h-9 rounded-xl bg-white border border-[#E5E7EB] text-[#4B5563] hover:text-[#111827] flex items-center justify-center"
                  >
                    <X className="w-4 h-4" strokeWidth={1.5} />
                  </button>
                </div>

                <div className="mt-4 flex flex-col gap-1.5">
                  <Link
                    href="/"
                    onClick={() => setMobileMenuOpen(false)}
                    className={`px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
                      pathname === '/'
                        ? 'bg-[#006041] text-white'
                        : 'text-[#111827] hover:bg-white'
                    }`}
                  >
                    Beranda
                  </Link>
                  <Link
                    href="/menu"
                    onClick={() => setMobileMenuOpen(false)}
                    className={`px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
                      pathname === '/menu'
                        ? 'bg-[#006041] text-white'
                        : 'text-[#111827] hover:bg-white'
                    }`}
                  >
                    Menu Lengkap
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      openTrackModal();
                    }}
                    className="px-3.5 py-2.5 rounded-xl text-sm font-semibold text-[#111827] hover:bg-white text-left flex items-center gap-2.5 transition-colors"
                  >
                    <PackageSearch
                      className="w-4 h-4 text-[#006041]"
                      strokeWidth={1.5}
                    />
                    <span>Lacak Pesanan</span>
                  </button>
                  {isAdmin && (
                    <Link
                      href="/admin"
                      onClick={() => setMobileMenuOpen(false)}
                      className={`px-3.5 py-2.5 rounded-xl text-sm font-semibold flex items-center gap-2.5 transition-colors ${
                        pathname?.startsWith('/admin')
                          ? 'bg-[#006041] text-white'
                          : 'text-[#006041] bg-[#E6F2EE]'
                      }`}
                    >
                      <ShieldCheck className="w-4 h-4" strokeWidth={1.5} />
                      <span>Dashboard Admin</span>
                    </Link>
                  )}
                </div>
              </div>

              <div className="pt-4 border-t border-[#E5E7EB]">
                {user ? (
                  <div className="space-y-3">
                    <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-white border border-[#E5E7EB]">
                      {user.photoURL ? (
                        <Image
                          src={user.photoURL}
                          alt={firstName}
                          width={34}
                          height={34}
                          referrerPolicy="no-referrer"
                          className="w-8 h-8 rounded-full object-cover"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded-full bg-[#E6F2EE] text-[#006041] flex items-center justify-center">
                          <User className="w-4 h-4" strokeWidth={1.5} />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-[#111827] truncate">
                          {userProfile?.displayName ??
                            user.displayName ??
                            firstName}
                        </p>
                        <p className="text-[11px] text-[#006041] font-semibold flex items-center gap-1">
                          <Coffee className="w-3 h-3" strokeWidth={1.5} />
                          <span className="font-mono tabular-nums">
                            {Math.min(currentStamps, LOYALTY_TARGET_STAMPS)}/10
                          </span>
                          <span>Stempel · Diskon 10%</span>
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        signOut();
                      }}
                      className="w-full h-11 rounded-xl bg-white border border-[#E5E7EB] text-xs font-semibold text-[#111827] hover:border-[#006041]/40 flex items-center justify-center gap-2"
                    >
                      <LogOut className="w-3.5 h-3.5" strokeWidth={1.5} />
                      Keluar Akun
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <p className="text-xs text-[#4B5563] leading-relaxed">
                      Daftar atau masuk untuk klaim 2 Stempel Gratis + hemat 10% di setiap pesanan.
                    </p>
                    <Link
                      href="/login"
                      onClick={() => setMobileMenuOpen(false)}
                      className="w-full h-11 rounded-xl bg-[#006041] text-white text-xs font-semibold hover:bg-[#004B32] flex items-center justify-center gap-2"
                    >
                      <LogIn className="w-3.5 h-3.5" strokeWidth={1.5} />
                      <span>Masuk / Daftar</span>
                    </Link>
                  </div>
                )}
              </div>
            </motion.nav>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
