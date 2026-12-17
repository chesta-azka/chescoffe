'use client';

import React, { useEffect, useState } from 'react';
import Image from 'next/image';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CheckCircle2,
  Coffee,
  LogIn,
  Minus,
  Percent,
  Plus,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { useAuth } from '@/context/AuthContext';
import { useCart } from '@/context/CartContext';
import { db } from '@/lib/firebase/client';
import { handleFirestoreError, OperationType } from '@/lib/firebase/errors';
import { formatRupiah, generateOrderCode } from '@/lib/cart-utils';
import { BACKDROP_TRANSITION, MOBILE_SHEET_VARIANTS } from '@/lib/motion';
import { MotionButton } from '@/components/ui/MotionButton';
import type { StoreSettings } from '@/types';

interface CartCheckoutSheetProps {
  isOpen: boolean;
  onClose: () => void;
  storeSettings: StoreSettings;
}

interface CompletedOrderReceipt {
  orderCode: string;
  customerName: string;
  fulfillmentType: 'pickup' | 'delivery';
  itemCount: number;
  subtotal: number;
  discountAmount: number;
  grandTotal: number;
  isMember: boolean;
  savedToCloud: boolean;
}

export function CartCheckoutSheet({
  isOpen,
  onClose,
  storeSettings,
}: CartCheckoutSheetProps) {
  const { user, isMember, isSigningIn, signInWithGoogle } = useAuth();
  const {
    items,
    itemCount,
    subtotal,
    discountRate,
    discountAmount,
    finalTotal,
    updateQuantity,
    removeItem,
    clearCart,
  } = useCart();

  const [fulfillmentType, setFulfillmentType] = useState<'pickup' | 'delivery'>(
    'pickup'
  );
  const [customerName, setCustomerName] = useState('');
  const [hasEditedName, setHasEditedName] = useState(false);
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<CompletedOrderReceipt | null>(null);

  const effectiveCustomerName = hasEditedName
    ? customerName
    : (user?.displayName ?? customerName);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const deliveryFee =
    fulfillmentType === 'delivery' ? storeSettings.delivery_base_fee : 0;
  const grandTotal = finalTotal + deliveryFee;
  const potentialMemberSavings = Math.round(subtotal * 0.1);

  const handleClose = () => {
    setFormError(null);
    setReceipt(null);
    onClose();
  };

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (items.length === 0) {
      setFormError('Keranjang masih kosong.');
      return;
    }

    const trimmedName = effectiveCustomerName.trim();
    const trimmedPhone = customerPhone.trim();
    const trimmedAddress = deliveryAddress.trim();

    if (trimmedName.length < 2) {
      setFormError('Mohon isi nama pemesan minimal 2 karakter.');
      return;
    }

    if (trimmedPhone.length < 8) {
      setFormError('Mohon isi nomor WhatsApp yang valid.');
      return;
    }

    if (fulfillmentType === 'delivery' && trimmedAddress.length < 6) {
      setFormError('Mohon isi alamat pengantaran dengan lengkap.');
      return;
    }

    setIsSubmitting(true);
    const orderCode = generateOrderCode();

    try {
      let savedToCloud = false;

      if (db && user && user.emailVerified) {
        try {
          await addDoc(collection(db, 'orders'), {
            order_code: orderCode,
            customer_uid: user.uid,
            customer_name: trimmedName.slice(0, 100),
            customer_phone: trimmedPhone.slice(0, 24),
            is_member: true,
            fulfillment_type: fulfillmentType,
            delivery_address:
              fulfillmentType === 'delivery'
                ? trimmedAddress.slice(0, 240)
                : '',
            item_count: itemCount,
            subtotal,
            member_discount_rate: discountRate,
            member_discount_amount: discountAmount,
            delivery_fee: deliveryFee,
            grand_total: grandTotal,
            status: 'pending_payment',
            payment_method: 'qris',
            items_summary: items.slice(0, 20).map((item) => ({
              product_id: item.product_id,
              product_name: item.product_name.slice(0, 100),
              temperature: item.temperature,
              sugar_level: item.sugar_level,
              quantity: item.quantity,
              unit_price: item.unit_price,
              line_total: item.line_total,
              note: item.note.slice(0, 140),
            })),
            created_at: serverTimestamp(),
            updated_at: serverTimestamp(),
          });
          savedToCloud = true;
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, 'orders');
        }
      }

      setReceipt({
        orderCode,
        customerName: trimmedName,
        fulfillmentType,
        itemCount,
        subtotal,
        discountAmount,
        grandTotal,
        isMember,
        savedToCloud,
      });
      clearCart();
    } catch {
      setFormError('Pesanan tidak dapat diproses saat ini. Coba lagi sebentar.');
    } finally {
      setIsSubmitting(false);
    }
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
            onClick={handleClose}
            className="fixed inset-0 bg-[#111827]/45"
          />

          <motion.div
            variants={MOBILE_SHEET_VARIANTS}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="relative z-10 w-full max-w-[480px] max-h-[92vh] origin-bottom bg-[#F9FAF8] border-t border-x border-[#E5E7EB] rounded-t-3xl flex flex-col overflow-hidden"
          >
            <div className="flex justify-center pt-2.5 pb-1 shrink-0">
              <div className="w-10 h-1 rounded-full bg-[#D4D4CE]" />
            </div>

            <div className="px-5 pt-2 pb-3.5 border-b border-[#E5E5E0] flex items-center justify-between gap-3 shrink-0">
              <div>
                <h2
                  id="checkout-sheet-title"
                  className="text-base font-semibold tracking-[-0.02em] text-[#18181B]"
                >
                  {receipt ? 'Pesanan Diterima' : 'Ringkasan Pesanan'}
                </h2>
                {!receipt && (
                  <p className="text-xs text-[#71717A] mt-0.5">
                    {isMember
                      ? 'Diskon member 10% aktif otomatis'
                      : 'Checkout sebagai Guest atau masuk untuk diskon 10%'}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={handleClose}
                aria-label="Tutup keranjang"
                className="w-9 h-9 rounded-lg bg-white border border-[#E5E5E0] text-[#71717A] hover:text-[#18181B] flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" strokeWidth={1.5} />
              </button>
            </div>

            {receipt ? (
              <div className="p-6 text-center space-y-4 overflow-y-auto">
                <div className="w-12 h-12 rounded-2xl bg-white border border-[#E5E5E0] flex items-center justify-center mx-auto text-[#15803D]">
                  <CheckCircle2 className="w-6 h-6" strokeWidth={1.5} />
                </div>
                <div>
                  <p className="text-xs text-[#71717A]">Kode Pesanan</p>
                  <p className="mt-1 font-mono tabular-nums text-2xl font-semibold tracking-tight text-[#18181B]">
                    {receipt.orderCode}
                  </p>
                </div>

                <div className="bg-white border border-[#E5E5E0] rounded-2xl p-4 text-left space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-[#71717A]">Pemesan</span>
                    <span className="font-medium text-[#18181B]">
                      {receipt.customerName}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#71717A]">Metode</span>
                    <span className="font-medium text-[#18181B]">
                      {receipt.fulfillmentType === 'pickup'
                        ? 'Ambil di Toko'
                        : 'Antar Lokal'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#71717A]">Jumlah</span>
                    <span className="font-mono tabular-nums font-medium text-[#18181B]">
                      {receipt.itemCount} Item
                    </span>
                  </div>
                  {receipt.discountAmount > 0 && (
                    <div className="flex justify-between text-[#B45309]">
                      <span>Diskon Member 10%</span>
                      <span className="font-mono tabular-nums font-medium">
                        -{formatRupiah(receipt.discountAmount)}
                      </span>
                    </div>
                  )}
                  <div className="pt-2 border-t border-[#E5E5E0] flex justify-between text-sm font-semibold text-[#18181B]">
                    <span>Total</span>
                    <span className="font-mono tabular-nums">
                      {formatRupiah(receipt.grandTotal)}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleClose}
                  className="w-full h-12 rounded-xl bg-[#18181B] text-white text-sm font-medium hover:bg-[#27272A] transition-colors"
                >
                  Kembali ke Menu
                </button>
              </div>
            ) : items.length === 0 ? (
              <div className="p-8 text-center">
                <div className="w-11 h-11 rounded-2xl bg-white border border-[#E5E5E0] flex items-center justify-center mx-auto text-[#71717A]">
                  <ShoppingBag className="w-5 h-5" strokeWidth={1.5} />
                </div>
                <p className="mt-3 text-sm font-medium text-[#18181B]">
                  Keranjang masih kosong
                </p>
                <p className="mt-1 text-xs text-[#71717A]">
                  Pilih minuman favorit Anda dari menu Chescoffe.
                </p>
                <button
                  type="button"
                  onClick={handleClose}
                  className="mt-5 h-10 px-5 rounded-xl bg-[#18181B] text-white text-xs font-medium hover:bg-[#27272A] transition-colors"
                >
                  Lihat Menu
                </button>
              </div>
            ) : (
              <form
                onSubmit={handlePlaceOrder}
                className="flex-1 overflow-y-auto px-5 py-4 space-y-5"
              >
                <div className="space-y-2.5">
                  {items.map((item) => {
                    const addonLabels = item.selected_addons.map((a) => a.label);
                    const specs = [
                      item.temperature,
                      item.sugar_level,
                      ...addonLabels,
                    ].join(' · ');

                    return (
                      <div
                        key={item.cart_item_id}
                        className="bg-white border border-[#E5E5E0] rounded-2xl p-3 flex gap-3"
                      >
                        <div className="relative w-14 h-14 rounded-xl overflow-hidden bg-[#F4F3EF] shrink-0">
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
                            <div className="w-full h-full flex items-center justify-center text-[#71717A]">
                              <Coffee className="w-4 h-4" strokeWidth={1.5} />
                            </div>
                          )}
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-[13px] font-semibold text-[#18181B] truncate">
                              {item.product_name}
                            </p>
                            <button
                              type="button"
                              onClick={() => removeItem(item.cart_item_id)}
                              aria-label={`Hapus ${item.product_name}`}
                              className="text-[#71717A] hover:text-[#B91C1C] transition-colors p-0.5 shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                            </button>
                          </div>

                          <p className="text-[11px] text-[#71717A] mt-0.5">
                            {specs}
                          </p>
                          {item.note && (
                            <p className="text-[11px] text-[#71717A] italic mt-0.5 truncate">
                              Catatan: {item.note}
                            </p>
                          )}

                          <div className="mt-2.5 flex items-center justify-between gap-2">
                            <span className="font-mono tabular-nums text-xs font-semibold text-[#18181B]">
                              {formatRupiah(item.line_total)}
                            </span>

                            <div className="flex items-center h-8 rounded-lg border border-[#E5E5E0] bg-[#FAF9F6]">
                              <button
                                type="button"
                                onClick={() =>
                                  updateQuantity(
                                    item.cart_item_id,
                                    item.quantity - 1
                                  )
                                }
                                aria-label={`Kurangi ${item.product_name}`}
                                className="w-7 h-full flex items-center justify-center text-[#18181B]"
                              >
                                <Minus className="w-3 h-3" strokeWidth={1.5} />
                              </button>
                              <span className="w-6 text-center font-mono tabular-nums text-xs font-medium text-[#18181B]">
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
                                className="w-7 h-full flex items-center justify-center text-[#18181B]"
                              >
                                <Plus className="w-3 h-3" strokeWidth={1.5} />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {!isMember && potentialMemberSavings > 0 && (
                  <div className="bg-white border border-[#E5E5E0] rounded-2xl p-3.5 flex items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <Percent
                        className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5"
                        strokeWidth={1.5}
                      />
                      <p className="text-xs leading-relaxed text-[#18181B]">
                        Masuk Google untuk hemat{' '}
                        <span className="font-mono tabular-nums font-semibold text-[#B45309] whitespace-nowrap">
                          {formatRupiah(potentialMemberSavings)}
                        </span>{' '}
                        pada pesanan ini.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={signInWithGoogle}
                      disabled={isSigningIn}
                      className="h-9 px-3 rounded-lg bg-[#FAF9F6] border border-[#E5E5E0] text-xs font-medium text-[#18181B] hover:border-[#18181B]/40 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <LogIn className="w-3.5 h-3.5" strokeWidth={1.5} />
                      Masuk
                    </button>
                  </div>
                )}

                <div>
                  <p className="text-[13px] font-semibold tracking-[-0.01em] text-[#18181B] mb-2">
                    Pengambilan
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setFulfillmentType('pickup')}
                      aria-pressed={fulfillmentType === 'pickup'}
                      className={`h-10 rounded-xl text-xs font-medium border transition-colors ${
                        fulfillmentType === 'pickup'
                          ? 'bg-[#18181B] text-white border-[#18181B]'
                          : 'bg-white text-[#18181B] border-[#E5E5E0]'
                      }`}
                    >
                      Ambil di Toko
                    </button>
                    <button
                      type="button"
                      onClick={() => setFulfillmentType('delivery')}
                      aria-pressed={fulfillmentType === 'delivery'}
                      className={`h-10 rounded-xl text-xs font-medium border transition-colors ${
                        fulfillmentType === 'delivery'
                          ? 'bg-[#18181B] text-white border-[#18181B]'
                          : 'bg-white text-[#18181B] border-[#E5E5E0]'
                      }`}
                    >
                      Antar Lokal
                    </button>
                  </div>
                </div>

                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor="checkout-name"
                      className="block text-xs font-medium text-[#18181B] mb-1.5"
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
                      className="w-full h-11 px-3.5 rounded-xl bg-white border border-[#E5E5E0] text-sm text-[#18181B] placeholder:text-[#A1A1AA] focus:outline-none focus:border-[#18181B]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="checkout-phone"
                      className="block text-xs font-medium text-[#18181B] mb-1.5"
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
                      className="w-full h-11 px-3.5 rounded-xl bg-white border border-[#E5E5E0] text-sm font-mono tabular-nums text-[#18181B] placeholder:font-sans placeholder:text-[#A1A1AA] focus:outline-none focus:border-[#18181B]"
                    />
                  </div>
                  {fulfillmentType === 'delivery' && (
                    <div>
                      <label
                        htmlFor="checkout-address"
                        className="block text-xs font-medium text-[#18181B] mb-1.5"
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
                        className="w-full h-11 px-3.5 rounded-xl bg-white border border-[#E5E5E0] text-sm text-[#18181B] placeholder:text-[#A1A1AA] focus:outline-none focus:border-[#18181B]"
                      />
                    </div>
                  )}
                </div>

                <div className="bg-white border border-[#E5E5E0] rounded-2xl p-4 space-y-2 text-xs">
                  <div className="flex justify-between text-[#71717A]">
                    <span>Subtotal ({itemCount} item)</span>
                    <span className="font-mono tabular-nums text-[#18181B]">
                      {formatRupiah(subtotal)}
                    </span>
                  </div>
                  {isMember && discountAmount > 0 && (
                    <div className="flex justify-between text-[#B45309]">
                      <span>Diskon Member 10%</span>
                      <span className="font-mono tabular-nums font-medium">
                        -{formatRupiah(discountAmount)}
                      </span>
                    </div>
                  )}
                  {deliveryFee > 0 && (
                    <div className="flex justify-between text-[#71717A]">
                      <span>Ongkos Kirim Dasar</span>
                      <span className="font-mono tabular-nums text-[#18181B]">
                        {formatRupiah(deliveryFee)}
                      </span>
                    </div>
                  )}
                  <div className="pt-2.5 border-t border-[#E5E5E0] flex justify-between items-baseline text-sm font-semibold text-[#18181B]">
                    <span>Total Pembayaran</span>
                    <span className="font-mono tabular-nums text-base">
                      {formatRupiah(grandTotal)}
                    </span>
                  </div>
                </div>

                {formError && (
                  <p
                    role="alert"
                    className="text-xs font-medium text-[#B91C1C]"
                  >
                    {formError}
                  </p>
                )}

                <MotionButton
                  type="submit"
                  disabled={isSubmitting || !storeSettings.is_open}
                  className="w-full h-12 rounded-xl bg-[#006041] text-white text-sm font-semibold hover:bg-[#004B32] transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {isSubmitting
                    ? 'Memproses Pesanan...'
                    : `Konfirmasi Pesanan · ${formatRupiah(grandTotal)}`}
                </MotionButton>
              </form>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
