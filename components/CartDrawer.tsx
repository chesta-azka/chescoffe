'use client';

import React, { useEffect, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import Image from 'next/image';
import { AnimatePresence, motion } from 'framer-motion';
import { useSafeReducedMotion } from '@/hooks/useSafeReducedMotion';
import {
  ArrowRight,
  Clock,
  Coffee,
  LogIn,
  Minus,
  Plus,
  ShoppingBag,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { useCart } from '@/context/CartContext';
import { useAuth } from '@/context/AuthContext';
import { useUI } from '@/context/UIContext';
import { useStoreStatus } from '@/hooks/useStoreStatus';
import { formatItemOptionsSummary, formatRupiah } from '@/lib/cart-utils';
import {
  BACKDROP_TRANSITION,
  POP_LAYOUT_EXIT,
  REDUCED_EXIT,
  RESPONSIVE_SPRING,
} from '@/lib/motion';
import { MotionLink } from '@/components/ui/MotionButton';
import { RollingNumber } from '@/components/ui/RollingNumber';
import { FreeShippingProgressBar } from '@/components/FreeShippingProgressBar';

export function CartDrawer() {
  const prefersReducedMotion = useSafeReducedMotion();
  const { isCartOpen, closeCart } = useUI();
  const {
    items,
    itemCount,
    subtotal,
    discountAmount,
    finalTotal,
    isMemberDiscountActive,
    updateQuantity,
    removeItem,
  } = useCart();
  const { user } = useAuth();
  const { isOpen: isStoreOpen } = useStoreStatus();
  const isClient = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );

  useEffect(() => {
    if (!isCartOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeCart();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isCartOpen, closeCart]);

  if (!isClient) return null;

  return createPortal(
    <AnimatePresence>
      {isCartOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="cart-drawer-title"
          className="fixed inset-0 z-[60] flex items-end md:items-stretch md:justify-end"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={BACKDROP_TRANSITION}
            onClick={closeCart}
            className="fixed inset-0 z-[55] bg-[#0A1410]/45 backdrop-blur-md"
          />

          <motion.aside
            initial={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.96, y: 20 }
            }
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.96, y: 16 }
            }
            transition={
              prefersReducedMotion ? { duration: 0.14 } : RESPONSIVE_SPRING
            }
            className="relative z-10 w-full md:w-[420px] max-h-[88vh] md:max-h-none md:h-full origin-bottom md:origin-top-right bg-[#F5F7F6] border-t md:border-t-0 md:border-l border-[#E5E7EB] rounded-t-[28px] md:rounded-none flex flex-col overflow-hidden"
          >
            <div className="flex md:hidden justify-center pt-2.5 pb-1 shrink-0 bg-white">
              <div className="w-10 h-1 rounded-full bg-[#D1D5DB]" />
            </div>

            <div className="px-5 md:px-6 pt-3 md:pt-5 pb-4 bg-white border-b border-[#E5E7EB] flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5">
                <ShoppingBag
                  className="w-4 h-4 text-[#003D29]"
                  strokeWidth={1.75}
                />
                <h2
                  id="cart-drawer-title"
                  className="text-base tracking-tight font-bold leading-tight text-[#0A1410]"
                >
                  Keranjang
                </h2>
                <span className="font-mono tabular-nums text-xs text-[#4B5563]">
                  ({itemCount})
                </span>
              </div>

              <button
                type="button"
                onClick={closeCart}
                aria-label="Tutup keranjang"
                className="w-9 h-9 rounded-xl bg-[#F5F7F6] border border-[#E5E7EB] text-[#4B5563] hover:text-[#0A1410] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.5} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 md:px-6 py-4">
              {items.length === 0 ? (
                <div className="py-12 text-center">
                  <div className="w-12 h-12 rounded-2xl bg-[#E6F2EE] mx-auto flex items-center justify-center text-[#003D29]">
                    <Coffee className="w-5 h-5" strokeWidth={1.5} />
                  </div>
                  <p className="mt-4 text-sm font-semibold text-[#0A1410]">
                    Keranjang masih kosong
                  </p>
                  <p className="mt-1 text-xs text-[#4B5563] max-w-[240px] mx-auto leading-relaxed">
                    Pilih kopi favoritmu dari katalog Chescoffe dan atur tingkat gula sesuai selera.
                  </p>
                  <MotionLink
                    href="/menu"
                    onClick={closeCart}
                    className="mt-5 inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-[#003D29] text-white text-xs font-semibold hover:bg-[#002B1D] transition-colors"
                  >
                    <span>Lihat Menu</span>
                    <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.5} />
                  </MotionLink>
                </div>
              ) : (
                <div className="space-y-3">
                  <FreeShippingProgressBar subtotal={subtotal} />
                  <AnimatePresence mode="popLayout">
                    {items.map((item) => (
                      <motion.div
                        key={item.cart_item_id}
                        layout={!prefersReducedMotion}
                        initial={
                          prefersReducedMotion
                            ? { opacity: 0 }
                            : { opacity: 0, y: 8 }
                        }
                        animate={{ opacity: 1, y: 0 }}
                        exit={
                          prefersReducedMotion ? REDUCED_EXIT : POP_LAYOUT_EXIT
                        }
                        transition={RESPONSIVE_SPRING}
                        className="p-4 rounded-[22px] bg-white border border-black/5 flex gap-3 shadow-[0_2px_10px_rgba(0,61,41,0.04)]"
                      >
                        <div className="relative w-16 h-16 rounded-xl overflow-hidden bg-[#F5F7F6] border border-[#E5E7EB]/70 shrink-0">
                          {item.product_image ? (
                            <Image
                              src={item.product_image}
                              alt={item.product_name}
                              fill
                              sizes="64px"
                              referrerPolicy="no-referrer"
                              className="object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-[#003D29]/60 bg-[#E6F2EE]">
                              <Coffee className="w-4 h-4" strokeWidth={1.75} />
                            </div>
                          )}
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="text-[13px] tracking-tight font-bold text-[#0A1410] leading-snug truncate">
                              {item.product_name}
                            </h3>
                            <button
                              type="button"
                              onClick={() => removeItem(item.cart_item_id)}
                              aria-label={`Hapus ${item.product_name} dari keranjang`}
                              className="text-[#4B5563] hover:text-[#B91C1C] transition-colors p-0.5 shrink-0 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" strokeWidth={2} />
                            </button>
                          </div>

                          <p className="mt-0.5 text-xs font-medium tracking-wide text-neutral-500 leading-relaxed">
                            {formatItemOptionsSummary(item)}
                          </p>

                          {item.note && (
                            <p className="mt-1 text-[11px] text-[#4B5563] italic truncate">
                              Catatan: {item.note}
                            </p>
                          )}

                          <div className="mt-2.5 flex items-center justify-between gap-2">
                            <span className="font-mono tabular-nums text-xs font-bold text-[#0A1410]">
                              {formatRupiah(item.line_total)}
                            </span>

                            <div className="inline-flex items-center h-8 rounded-full bg-[#F5F7F6] border border-[#E5E7EB] px-0.5">
                              <button
                                type="button"
                                onClick={() =>
                                  updateQuantity(
                                    item.cart_item_id,
                                    item.quantity - 1
                                  )
                                }
                                aria-label={`Kurangi jumlah ${item.product_name}`}
                                className="w-7 h-7 flex items-center justify-center text-[#0A1410] hover:bg-white rounded-full transition-colors cursor-pointer"
                              >
                                <Minus className="w-3.5 h-3.5" strokeWidth={2} />
                              </button>
                              <span className="w-6 text-center font-mono tabular-nums text-xs font-bold text-[#0A1410]">
                                {item.quantity}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  updateQuantity(
                                    item.cart_item_id,
                                    item.quantity + 1
                                  )
                                }
                                aria-label={`Tambah jumlah ${item.product_name}`}
                                className="w-7 h-7 flex items-center justify-center text-[#003D29] hover:bg-white rounded-full transition-colors cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" strokeWidth={2} />
                              </button>
                            </div>
                          </div>
                        </div>
                      </motion.div>
                    ))}
                  </AnimatePresence>

                  {!user && (
                    <div className="p-3.5 rounded-2xl bg-[#E6F2EE] flex items-center justify-between gap-3">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <Tag
                          className="w-4 h-4 text-[#003D29] shrink-0 mt-0.5"
                          strokeWidth={1.5}
                        />
                        <p className="text-xs text-[#002B1D] leading-relaxed">
                          <span className="font-semibold text-[#003D29]">
                            Hemat 10% + 2 Stempel Gratis
                          </span>{' '}
                          dengan masuk akun sebelum checkout.
                        </p>
                      </div>
                      <Link
                        href="/login?next=/checkout"
                        onClick={closeCart}
                        className="h-8 px-3 rounded-xl bg-[#003D29] text-white text-[11px] font-semibold hover:bg-[#002B1D] shrink-0 inline-flex items-center gap-1.5"
                      >
                        <LogIn className="w-3 h-3" strokeWidth={1.5} />
                        <span>Masuk</span>
                      </Link>
                    </div>
                  )}
                </div>
              )}
            </div>

            {items.length > 0 && (
              <div className="px-5 md:px-6 py-4 pb-safe bg-white border-t border-[#E5E7EB] space-y-3 shrink-0">
                <div className="space-y-1.5 text-xs">
                  <div className="flex items-center justify-between text-[#4B5563]">
                    <span>Subtotal ({itemCount} item)</span>
                    <span className="font-mono tabular-nums text-[#0A1410]">
                      <RollingNumber value={subtotal} prefix="Rp " />
                    </span>
                  </div>

                  {isMemberDiscountActive && discountAmount > 0 && (
                    <div className="flex items-center justify-between text-[#003D29] font-medium">
                      <span>Diskon Member (10%)</span>
                      <span className="font-mono tabular-nums font-semibold">
                        -<RollingNumber value={discountAmount} prefix="Rp " />
                      </span>
                    </div>
                  )}

                  <div className="pt-2 border-t border-[#E5E7EB] flex items-center justify-between">
                    <span className="text-sm font-bold text-[#0A1410]">
                      Total Sementara
                    </span>
                    <span className="font-mono tabular-nums text-base font-bold text-[#003D29]">
                      <RollingNumber value={finalTotal} prefix="Rp " />
                    </span>
                  </div>
                </div>

                {isStoreOpen ? (
                  <MotionLink
                    href="/checkout"
                    onClick={closeCart}
                    className="w-full h-12 px-4 rounded-xl bg-[#003D29] text-white text-sm font-semibold hover:bg-[#002B1D] transition-colors flex items-center justify-center gap-2"
                  >
                    <span>Lanjut ke Checkout</span>
                    <ArrowRight className="w-4 h-4" strokeWidth={1.5} />
                  </MotionLink>
                ) : (
                  <button
                    type="button"
                    disabled
                    data-testid="cart-closed-checkout-btn"
                    className="w-full h-12 px-4 rounded-xl bg-[#E5E7EB] text-[#4B5563] text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 cursor-not-allowed opacity-90"
                  >
                    <Clock className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                    <span>Kedai Sedang Tutup · Keranjangmu Tersimpan</span>
                  </button>
                )}
              </div>
            )}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
}
