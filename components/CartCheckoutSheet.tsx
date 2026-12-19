'use client';

import React, { useEffect, useState } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import { useSafeReducedMotion } from '@/hooks/useSafeReducedMotion';
import {
  ArrowRight,
  Coffee,
  LogIn,
  Minus,
  Percent,
  Plus,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useCart } from '@/context/CartContext';
import { formatRupiah } from '@/lib/cart-utils';
import {
  loadGuestProfileFromStorage,
  saveGuestProfileToStorage,
} from '@/lib/guest-profile';
import {
  BACKDROP_TRANSITION,
  MOBILE_SHEET_VARIANTS,
  POP_LAYOUT_EXIT,
  REDUCED_EXIT,
  REDUCED_SHEET_VARIANTS,
  RESPONSIVE_SPRING,
} from '@/lib/motion';
import { MotionButton } from '@/components/ui/MotionButton';
import { RollingNumber } from '@/components/ui/RollingNumber';
import type { StoreSettings } from '@/types';

interface CartCheckoutSheetProps {
  isOpen: boolean;
  onClose: () => void;
  storeSettings: StoreSettings;
}

export function CartCheckoutSheet({
  isOpen,
  onClose,
  storeSettings,
}: CartCheckoutSheetProps) {
  const router = useRouter();
  const prefersReducedMotion = useSafeReducedMotion();
  const { user, isMember, isSigningIn, signInWithGoogle } = useAuth();
  const {
    items,
    itemCount,
    subtotal,
    discountAmount,
    finalTotal,
    updateQuantity,
    removeItem,
  } = useCart();

  const [customerName, setCustomerName] = useState('');
  const [hasEditedName, setHasEditedName] = useState(false);
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');

  const effectiveCustomerName = hasEditedName
    ? customerName
    : (user?.displayName ?? customerName);

  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setTimeout(() => {
      const saved = loadGuestProfileFromStorage();
      if (saved) {
        if (saved.name && !hasEditedName && !customerName) {
          setCustomerName(saved.name);
          setHasEditedName(true);
        }
        if (saved.phone && !customerPhone) {
          setCustomerPhone(saved.phone);
        }
        if (saved.address && !deliveryAddress) {
          setDeliveryAddress(saved.address);
        }
      }
    }, 0);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose, hasEditedName, customerName, customerPhone, deliveryAddress]);

  const potentialMemberSavings = Math.round(subtotal * 0.1);

  const handleProceedToCheckout = (e: React.FormEvent) => {
    e.preventDefault();
    if (items.length === 0) return;

    const existing = loadGuestProfileFromStorage();
    const trimmedName = effectiveCustomerName.trim();
    const trimmedPhone = customerPhone.trim();
    const trimmedAddress = deliveryAddress.trim();

    if (trimmedName || trimmedPhone || trimmedAddress) {
      saveGuestProfileToStorage({
        name: trimmedName || existing?.name || '',
        phone: trimmedPhone || existing?.phone || '',
        address: trimmedAddress || existing?.address || '',
        landmark: existing?.landmark || '',
        lat: existing?.lat ?? null,
        lng: existing?.lng ?? null,
      });
    }

    onClose();
    router.push('/checkout');
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="checkout-sheet-title"
          className="fixed inset-0 z-50 flex items-end justify-center"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={BACKDROP_TRANSITION}
            onClick={onClose}
            className="fixed inset-0 bg-[#0A1410]/45 backdrop-blur-md"
          />

          <motion.div
            variants={
              prefersReducedMotion
                ? REDUCED_SHEET_VARIANTS
                : MOBILE_SHEET_VARIANTS
            }
            initial="hidden"
            animate="visible"
            exit="exit"
            className="relative z-10 w-full max-w-[480px] max-h-[92vh] origin-bottom bg-[#F5F7F6] border-t border-x border-black/5 rounded-t-[28px] flex flex-col overflow-hidden"
          >
            <div className="flex justify-center pt-2.5 pb-1 shrink-0">
              <div className="w-10 h-1 rounded-full bg-[#D1D5DB]" />
            </div>

            <div className="px-5 pt-2 pb-3.5 border-b border-black/5 flex items-center justify-between gap-3 shrink-0">
              <div>
                <h2
                  id="checkout-sheet-title"
                  className="text-base font-semibold tracking-[-0.02em] text-[#0A1410]"
                >
                  Ringkasan Pesanan
                </h2>
                <p className="text-xs text-[#4B5563] mt-0.5">
                  {isMember
                    ? 'Diskon member 10% aktif otomatis'
                    : 'Checkout sebagai Guest atau masuk untuk diskon 10%'}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup keranjang"
                className="w-9 h-9 rounded-xl bg-white border border-black/10 text-[#4B5563] hover:text-[#0A1410] flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.5} />
              </button>
            </div>

            {items.length === 0 ? (
              <div className="p-8 text-center">
                <div className="w-11 h-11 rounded-2xl bg-white border border-black/5 flex items-center justify-center mx-auto text-[#4B5563]">
                  <ShoppingBag className="w-5 h-5" strokeWidth={1.5} />
                </div>
                <p className="mt-3 text-sm font-medium text-[#0A1410]">
                  Keranjang masih kosong
                </p>
                <p className="mt-1 text-xs text-[#4B5563]">
                  Pilih minuman favorit Anda dari menu Chescoffe.
                </p>
                <button
                  type="button"
                  onClick={onClose}
                  className="mt-5 h-10 px-5 rounded-xl bg-[#003D29] text-white text-xs font-medium hover:bg-[#002B1D] transition-colors cursor-pointer"
                >
                  Lihat Menu
                </button>
              </div>
            ) : (
              <form
                onSubmit={handleProceedToCheckout}
                className="flex-1 overflow-y-auto px-5 py-4 space-y-5 pb-safe"
              >
                <div className="space-y-3">
                  <AnimatePresence mode="popLayout">
                    {items.map((item) => {
                      const addonLabels = item.selected_addons.map(
                        (a) => a.label
                      );
                      const specs = [
                        item.temperature,
                        item.sugar_level,
                        item.ice_level,
                        ...addonLabels,
                      ]
                        .filter(Boolean)
                        .join(' · ');

                      return (
                        <motion.div
                          key={item.cart_item_id}
                          layout={!prefersReducedMotion}
                          exit={
                            prefersReducedMotion
                              ? REDUCED_EXIT
                              : POP_LAYOUT_EXIT
                          }
                          transition={RESPONSIVE_SPRING}
                          className="bg-white border border-black/5 rounded-2xl p-4 flex gap-3"
                        >
                          <div className="relative w-14 h-14 rounded-xl overflow-hidden bg-[#F5F7F6] shrink-0">
                            {item.product_image ? (
                              <Image
                                src={item.product_image}
                                alt={item.product_name}
                                fill
                                sizes="56px"
                                referrerPolicy="no-referrer"
                                className="object-cover"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-[#4B5563]">
                                <Coffee className="w-4 h-4" strokeWidth={1.75} />
                              </div>
                            )}
                          </div>

                          <div className="flex-1 min-w-0">
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-[13px] font-bold tracking-tight text-[#0A1410] truncate">
                                {item.product_name}
                              </p>
                              <button
                                type="button"
                                onClick={() => removeItem(item.cart_item_id)}
                                aria-label={`Hapus ${item.product_name}`}
                                className="text-[#4B5563] hover:text-[#B91C1C] transition-colors p-0.5 shrink-0 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" strokeWidth={2} />
                              </button>
                            </div>

                            <p className="text-xs font-medium tracking-wide text-neutral-500 mt-0.5">
                              {specs}
                            </p>
                            {item.note && (
                              <p className="text-[11px] text-[#4B5563] italic mt-0.5 truncate">
                                Catatan: {item.note}
                              </p>
                            )}

                            <div className="mt-2.5 flex items-center justify-between gap-2">
                              <span className="font-mono tabular-nums text-xs font-bold text-[#0A1410]">
                                {formatRupiah(item.line_total)}
                              </span>

                              <div className="flex items-center h-8 rounded-full border border-black/10 bg-[#F5F7F6] px-0.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateQuantity(
                                      item.cart_item_id,
                                      item.quantity - 1
                                    )
                                  }
                                  aria-label={`Kurangi ${item.product_name}`}
                                  className="w-7 h-7 flex items-center justify-center text-[#0A1410] cursor-pointer"
                                >
                                  <Minus className="w-3 h-3" strokeWidth={2} />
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
                                  aria-label={`Tambah ${item.product_name}`}
                                  className="w-7 h-7 flex items-center justify-center text-[#0A1410] cursor-pointer"
                                >
                                  <Plus className="w-3 h-3" strokeWidth={2} />
                                </button>
                              </div>
                            </div>
                          </div>
                        </motion.div>
                      );
                    })}
                  </AnimatePresence>
                </div>

                {!isMember && potentialMemberSavings > 0 && (
                  <div className="bg-white border border-black/5 rounded-2xl p-3.5 flex items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <Percent
                        className="w-4 h-4 text-[#003D29] shrink-0 mt-0.5"
                        strokeWidth={1.5}
                      />
                      <p className="text-xs leading-relaxed text-[#0A1410]">
                        Masuk Google untuk hemat{' '}
                        <span className="font-mono tabular-nums font-semibold text-[#003D29] whitespace-nowrap">
                          {formatRupiah(potentialMemberSavings)}
                        </span>{' '}
                        pada pesanan ini.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={signInWithGoogle}
                      disabled={isSigningIn}
                      className="h-9 px-3 rounded-lg bg-[#E6F2EE] text-xs font-semibold text-[#003D29] hover:bg-[#D5EAE2] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <LogIn className="w-3.5 h-3.5" strokeWidth={1.5} />
                      Masuk
                    </button>
                  </div>
                )}

                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor="checkout-name"
                      className="block text-xs font-medium text-[#0A1410] mb-1.5"
                    >
                      Nama Pemesan
                    </label>
                    <input
                      id="checkout-name"
                      type="text"
                      value={effectiveCustomerName}
                      onChange={(e) => {
                        setCustomerName(e.target.value);
                        setHasEditedName(true);
                      }}
                      placeholder="Nama Anda"
                      maxLength={100}
                      className="w-full h-11 px-3.5 rounded-xl bg-white border border-black/10 text-sm text-[#0A1410] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#003D29]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="checkout-phone"
                      className="block text-xs font-medium text-[#0A1410] mb-1.5"
                    >
                      Nomor WhatsApp
                    </label>
                    <input
                      id="checkout-phone"
                      type="tel"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="08xxxxxxxxxx"
                      maxLength={24}
                      className="w-full h-11 px-3.5 rounded-xl bg-white border border-black/10 text-sm font-mono tabular-nums text-[#0A1410] placeholder:font-sans placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#003D29]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="checkout-address"
                      className="block text-xs font-medium text-[#0A1410] mb-1.5"
                    >
                      Alamat Pengantaran
                    </label>
                    <input
                      id="checkout-address"
                      type="text"
                      value={deliveryAddress}
                      onChange={(e) => setDeliveryAddress(e.target.value)}
                      placeholder="Jalan, nomor rumah, patokan"
                      maxLength={240}
                      className="w-full h-11 px-3.5 rounded-xl bg-white border border-black/10 text-sm text-[#0A1410] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#003D29]"
                    />
                  </div>
                </div>

                <div className="bg-white border border-black/5 rounded-2xl p-4 space-y-2 text-xs">
                  <div className="flex justify-between text-[#4B5563]">
                    <span>Subtotal ({itemCount} item)</span>
                    <span className="font-mono tabular-nums text-[#0A1410]">
                      <RollingNumber value={subtotal} prefix="Rp " />
                    </span>
                  </div>
                  {isMember && discountAmount > 0 && (
                    <div className="flex justify-between text-[#003D29]">
                      <span>Diskon Member 10%</span>
                      <span className="font-mono tabular-nums font-medium">
                        -<RollingNumber value={discountAmount} prefix="Rp " />
                      </span>
                    </div>
                  )}
                  <div className="pt-2.5 border-t border-black/5 flex justify-between items-baseline text-sm font-bold text-[#0A1410]">
                    <span>Estimasi Total</span>
                    <span className="font-mono tabular-nums text-base text-[#003D29]">
                      <RollingNumber value={finalTotal} prefix="Rp " />
                    </span>
                  </div>
                </div>

                <MotionButton
                  type="submit"
                  disabled={!storeSettings.is_open}
                  className="w-full h-12 rounded-xl bg-[#003D29] text-white text-sm font-semibold hover:bg-[#002B1D] transition-colors disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>Lanjut ke Checkout</span>
                  <ArrowRight className="w-4 h-4" strokeWidth={1.5} />
                </MotionButton>
              </form>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
