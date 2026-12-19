'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ArrowRight,
  Coffee,
  Home,
  ReceiptText,
  ShoppingBag,
  User,
} from 'lucide-react';
import { AnimatePresence, LayoutGroup, motion } from 'framer-motion';
import { useSafeReducedMotion } from '@/hooks/useSafeReducedMotion';
import { useCart } from '@/context/CartContext';
import { useUI } from '@/context/UIContext';
import { formatRupiah } from '@/lib/cart-utils';
import {
  isActiveOrderStatus,
  loadOrderHistoryFromStorage,
} from '@/lib/order-history';
import {
  POP_LAYOUT_EXIT,
  REDUCED_EXIT,
  RESPONSIVE_SPRING,
} from '@/lib/motion';
import { RollingNumber } from '@/components/ui/RollingNumber';

const HIDDEN_PREFIXES = [
  '/admin',
  '/kurir',
  '/courier',
  '/login',
  '/checkout',
  '/track',
];

export function MobileBottomBar() {
  const pathname = usePathname() || '/';
  const prefersReducedMotion = useSafeReducedMotion();
  const { itemCount, subtotal, isHydrated } = useCart();
  const { openCart, isCustomizeSheetOpen } = useUI();
  const [activeOrdersCount, setActiveOrdersCount] = useState(0);

  const isHidden =
    HIDDEN_PREFIXES.some((prefix) => pathname.startsWith(prefix)) ||
    isCustomizeSheetOpen;

  const syncOrdersCount = useCallback(() => {
    const history = loadOrderHistoryFromStorage();
    const active = history.filter((item) =>
      isActiveOrderStatus(item.status)
    ).length;
    setActiveOrdersCount(active);
  }, []);

  useEffect(() => {
    if (isHidden) return;
    const timer = window.setTimeout(syncOrdersCount, 0);

    const handleStorage = () => syncOrdersCount();
    window.addEventListener('storage', handleStorage);
    window.addEventListener('chescoffe:order-history-updated', handleStorage);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener(
        'chescoffe:order-history-updated',
        handleStorage
      );
    };
  }, [isHidden, pathname, syncOrdersCount]);

  if (isHidden) {
    return null;
  }

  const tabs = [
    {
      href: '/',
      label: 'Beranda',
      icon: Home,
      isActive: pathname === '/',
      badge: 0,
    },
    {
      href: '/menu',
      label: 'Menu',
      icon: Coffee,
      isActive: pathname.startsWith('/menu'),
      badge: 0,
    },
    {
      href: '/orders',
      label: 'Pesanan',
      icon: ReceiptText,
      isActive: pathname.startsWith('/orders'),
      badge: activeOrdersCount,
    },
    {
      href: '/profile',
      label: 'Profil',
      icon: User,
      isActive: pathname.startsWith('/profile'),
      badge: 0,
    },
  ];

  const showFloatingCartPill = isHydrated && itemCount >= 1;

  return (
    <>
      {/* Dynamic Apple Liquid Glass Forest Cart Pill — sits safely above Bottom Bar at bottom-[84px] */}
      <div className="fixed inset-x-0 bottom-[calc(84px+env(safe-area-inset-bottom))] z-40 px-4 pointer-events-none flex justify-center">
        <AnimatePresence mode="popLayout">
          {showFloatingCartPill && (
            <motion.button
              key="floating-cart-pill"
              type="button"
              onClick={openCart}
              data-testid="floating-cart-pill"
              initial={
                prefersReducedMotion
                  ? { opacity: 0 }
                  : { opacity: 0, y: 16, scale: 0.95 }
              }
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={prefersReducedMotion ? REDUCED_EXIT : POP_LAYOUT_EXIT}
              transition={RESPONSIVE_SPRING}
              whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
              aria-label={`Lihat keranjang: ${itemCount} item, total ${formatRupiah(subtotal)}`}
              className="pointer-events-auto w-full max-w-md h-12 px-4 rounded-full glass-forest text-white flex items-center justify-between gap-3 cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-7 h-7 rounded-full bg-white/15 border border-white/15 flex items-center justify-center shrink-0">
                  <ShoppingBag className="w-3.5 h-3.5 text-white" strokeWidth={2} />
                </span>
                <span className="font-mono tabular-nums text-xs font-semibold truncate inline-flex items-center gap-1.5">
                  <span>{itemCount} Item</span>
                  <span aria-hidden="true">·</span>
                  <RollingNumber value={subtotal} prefix="Rp " />
                </span>
              </div>

              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#E6F2EE] shrink-0">
                <span>Lihat</span>
                <ArrowRight className="w-3.5 h-3.5" strokeWidth={2} />
              </span>
            </motion.button>
          )}
        </AnimatePresence>
      </div>

      {/* 4-Tab Apple Liquid Glass Floating Dock with Animated Active Pill */}
      <div className="fixed inset-x-0 bottom-0 z-40 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pointer-events-none flex justify-center">
        <LayoutGroup id="mobile-bottom-bar">
          <nav
            aria-label="Navigasi utama aplikasi"
            data-testid="mobile-bottom-bar"
            className="pointer-events-auto w-full max-w-md mx-auto glass-light rounded-full p-1.5 grid grid-cols-4 gap-1"
          >
            {tabs.map((tab) => {
              const Icon = tab.icon;
              return (
                <Link
                  key={tab.href}
                  href={tab.href}
                  aria-current={tab.isActive ? 'page' : undefined}
                  className={`relative min-h-[46px] rounded-full flex flex-col items-center justify-center gap-0.5 text-[11px] active:scale-[0.97] transition-transform ${
                    tab.isActive
                      ? 'text-white font-semibold'
                      : 'text-[#4B5563] hover:text-[#0A1410] font-medium'
                  }`}
                >
                  {tab.isActive && (
                    <motion.span
                      layoutId="activePill"
                      transition={
                        prefersReducedMotion
                          ? { duration: 0.12 }
                          : RESPONSIVE_SPRING
                      }
                      className="absolute inset-0 rounded-full bg-[#003D29] shadow-[0_6px_16px_rgba(0,61,41,0.28)]"
                    />
                  )}
                  <span className="relative z-10 flex items-center justify-center">
                    <Icon
                      className="w-[17px] h-[17px]"
                      strokeWidth={tab.isActive ? 2 : 1.75}
                    />
                    {tab.badge > 0 && (
                      <span
                        className={`absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full text-[10px] font-mono tabular-nums font-bold flex items-center justify-center leading-none ${
                          tab.isActive
                            ? 'bg-[#E6F2EE] text-[#003D29]'
                            : 'bg-[#003D29] text-white'
                        }`}
                      >
                        {tab.badge > 9 ? '9+' : tab.badge}
                      </span>
                    )}
                  </span>
                  <span className="relative z-10 leading-none">{tab.label}</span>
                </Link>
              );
            })}
          </nav>
        </LayoutGroup>
      </div>
    </>
  );
}
