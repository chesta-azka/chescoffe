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
import { AnimatePresence, motion } from 'framer-motion';
import { useCart } from '@/context/CartContext';
import { useUI } from '@/context/UIContext';
import { formatRupiah } from '@/lib/cart-utils';
import {
  isActiveOrderStatus,
  loadOrderHistoryFromStorage,
} from '@/lib/order-history';
import { BUTTON_TAP_SPRING, CHESCOFFE_EASE } from '@/lib/motion';

const HIDDEN_PREFIXES = ['/admin', '/kurir', '/login', '/track', '/checkout'];

export function MobileBottomBar() {
  const pathname = usePathname() || '/';
  const { itemCount, subtotal, isHydrated } = useCart();
  const { openCart } = useUI();
  const [activeOrdersCount, setActiveOrdersCount] = useState(0);

  const isHidden = HIDDEN_PREFIXES.some((prefix) =>
    pathname.startsWith(prefix)
  );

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
      window.removeEventListener('chescoffe:order-history-updated', handleStorage);
    };
  }, [isHidden, pathname, syncOrdersCount]);

  if (isHidden) {
    return null;
  }

  const isHomeActive = pathname === '/';
  const isMenuActive = pathname.startsWith('/menu');
  const isOrdersActive = pathname.startsWith('/orders');
  const isProfileActive = pathname.startsWith('/profile');
  const showFloatingCartPill = isHydrated && itemCount >= 1;

  return (
    <div className="md:hidden fixed inset-x-0 bottom-0 z-30 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pointer-events-none flex flex-col items-center gap-2.5">
      {/* Dynamic Floating Cart Pill (appears ONLY when cart has >= 1 item) */}
      <AnimatePresence>
        {showFloatingCartPill && (
          <motion.button
            key="floating-cart-pill"
            type="button"
            onClick={openCart}
            data-testid="floating-cart-pill"
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.96 }}
            transition={{ duration: 0.24, ease: CHESCOFFE_EASE }}
            whileTap={{ scale: 0.96, transition: BUTTON_TAP_SPRING }}
            aria-label={`Lihat keranjang: ${itemCount} item, total ${formatRupiah(subtotal)}`}
            className="pointer-events-auto w-full max-w-md h-12 px-4 rounded-full bg-[#003D29] hover:bg-[#002B1D] text-white shadow-[0_12px_30px_rgba(0,61,41,0.32)] border border-white/15 flex items-center justify-between gap-3 cursor-pointer"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-7 h-7 rounded-full bg-white/15 flex items-center justify-center shrink-0">
                <ShoppingBag className="w-3.5 h-3.5 text-white" strokeWidth={2} />
              </span>
              <span className="font-mono tabular-nums text-xs font-semibold truncate">
                {itemCount} item · {formatRupiah(subtotal)}
              </span>
            </div>

            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#E6F2EE] shrink-0">
              <span>Lihat Keranjang</span>
              <ArrowRight className="w-3.5 h-3.5" strokeWidth={2} />
            </span>
          </motion.button>
        )}
      </AnimatePresence>

      {/* 4-Tab Apple Glass Floating Pill Bottom Bar */}
      <nav
        aria-label="Navigasi bawah mobile"
        data-testid="mobile-bottom-bar"
        className="pointer-events-auto w-full max-w-md mx-auto bg-white/75 backdrop-blur-md backdrop-saturate-150 border border-white/60 shadow-[0_8px_30px_rgba(0,61,41,0.14)] rounded-full px-2 py-1.5 grid grid-cols-4 gap-1"
      >
        <Link
          href="/"
          aria-current={isHomeActive ? 'page' : undefined}
          className={`min-h-[44px] rounded-full flex flex-col items-center justify-center gap-0.5 text-[11px] transition-colors ${
            isHomeActive
              ? 'bg-[#003D29] text-white font-semibold shadow-xs'
              : 'text-[#4B5563] hover:text-[#0A1410] font-medium'
          }`}
        >
          <Home className="w-4 h-4" strokeWidth={isHomeActive ? 2 : 1.75} />
          <span>Beranda</span>
        </Link>

        <Link
          href="/menu"
          aria-current={isMenuActive ? 'page' : undefined}
          className={`min-h-[44px] rounded-full flex flex-col items-center justify-center gap-0.5 text-[11px] transition-colors ${
            isMenuActive
              ? 'bg-[#003D29] text-white font-semibold shadow-xs'
              : 'text-[#4B5563] hover:text-[#0A1410] font-medium'
          }`}
        >
          <Coffee className="w-4 h-4" strokeWidth={isMenuActive ? 2 : 1.75} />
          <span>Menu</span>
        </Link>

        <Link
          href="/orders"
          aria-current={isOrdersActive ? 'page' : undefined}
          className={`relative min-h-[44px] rounded-full flex flex-col items-center justify-center gap-0.5 text-[11px] transition-colors ${
            isOrdersActive
              ? 'bg-[#003D29] text-white font-semibold shadow-xs'
              : 'text-[#4B5563] hover:text-[#0A1410] font-medium'
          }`}
        >
          <div className="relative">
            <ReceiptText
              className="w-4 h-4"
              strokeWidth={isOrdersActive ? 2 : 1.75}
            />
            {activeOrdersCount > 0 && (
              <span
                className={`absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full text-[10px] font-mono tabular-nums font-semibold flex items-center justify-center leading-none ${
                  isOrdersActive
                    ? 'bg-[#E6F2EE] text-[#003D29]'
                    : 'bg-[#003D29] text-white'
                }`}
              >
                {activeOrdersCount > 9 ? '9+' : activeOrdersCount}
              </span>
            )}
          </div>
          <span>Pesanan</span>
        </Link>

        <Link
          href="/profile"
          aria-current={isProfileActive ? 'page' : undefined}
          className={`min-h-[44px] rounded-full flex flex-col items-center justify-center gap-0.5 text-[11px] transition-colors ${
            isProfileActive
              ? 'bg-[#003D29] text-white font-semibold shadow-xs'
              : 'text-[#4B5563] hover:text-[#0A1410] font-medium'
          }`}
        >
          <User className="w-4 h-4" strokeWidth={isProfileActive ? 2 : 1.75} />
          <span>Profil</span>
        </Link>
      </nav>
    </div>
  );
}
