'use client';

import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useSafeReducedMotion } from '@/hooks/useSafeReducedMotion';
import { ChevronUp, ShoppingBag } from 'lucide-react';
import { useCart } from '@/context/CartContext';
import { useUI } from '@/context/UIContext';
import { formatRupiah } from '@/lib/cart-utils';
import {
  CART_BADGE_POP_TRANSITION,
  POP_LAYOUT_EXIT,
  REDUCED_EXIT,
  RESPONSIVE_SPRING,
} from '@/lib/motion';
import { MotionButton } from '@/components/ui/MotionButton';
import { RollingNumber } from '@/components/ui/RollingNumber';

export function FloatingCartBar() {
  const prefersReducedMotion = useSafeReducedMotion();
  const {
    itemCount,
    subtotal,
    finalTotal,
    isMemberDiscountActive,
    isHydrated,
  } = useCart();
  const { openCart, isCartOpen } = useUI();

  return (
    <AnimatePresence mode="popLayout">
      {isHydrated && itemCount > 0 && !isCartOpen && (
        <motion.div
          key="floating-cart-bar"
          initial={
            prefersReducedMotion
              ? { opacity: 0 }
              : { opacity: 0, y: 16, scale: 0.96 }
          }
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={prefersReducedMotion ? REDUCED_EXIT : POP_LAYOUT_EXIT}
          transition={RESPONSIVE_SPRING}
          style={{ transformOrigin: 'bottom right' }}
          className="md:hidden fixed bottom-4 inset-x-4 z-30 origin-bottom-right"
        >
          <MotionButton
            type="button"
            disableHoverScale
            onClick={openCart}
            aria-label={`Buka keranjang ${itemCount} item, total ${formatRupiah(finalTotal)}`}
            className="w-full min-h-[56px] px-4 py-3 rounded-2xl bg-[#003D29] text-white hover:bg-[#002B1D] transition-colors flex items-center justify-between gap-3 border border-[#002B1D] shadow-[0_6px_20px_rgba(0,61,41,0.22)] cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                <ShoppingBag className="w-4 h-4 text-white" strokeWidth={1.75} />
              </div>
              <div className="text-left min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] text-[#E6F2EE]">
                  <motion.span
                    key={itemCount}
                    initial={prefersReducedMotion ? false : { scale: 1.2 }}
                    animate={{ scale: 1 }}
                    transition={CART_BADGE_POP_TRANSITION}
                    className="font-mono tabular-nums font-semibold text-white inline-block"
                  >
                    {itemCount} Item
                  </motion.span>
                  {isMemberDiscountActive && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#E6F2EE] font-semibold">
                        Member -10%
                      </span>
                    </>
                  )}
                </div>
                <div className="flex items-baseline gap-2 mt-0.5">
                  <span className="font-mono tabular-nums text-sm font-bold text-white whitespace-nowrap">
                    <RollingNumber value={finalTotal} prefix="Rp " />
                  </span>
                  {isMemberDiscountActive && subtotal > finalTotal && (
                    <span className="font-mono tabular-nums text-[11px] text-[#E6F2EE]/75 line-through whitespace-nowrap">
                      {formatRupiah(subtotal)}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <span className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-tight text-white shrink-0 pl-2">
              Lihat Keranjang
              <ChevronUp className="w-4 h-4" strokeWidth={2} />
            </span>
          </MotionButton>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
