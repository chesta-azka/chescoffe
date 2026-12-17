'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Banknote,
  Check,
  CheckCircle2,
  Clock,
  Coffee,
  Copy,
  Download,
  ExternalLink,
  Gift,
  Loader2,
  Lock,
  LogIn,
  Minus,
  Percent,
  Plus,
  QrCode,
  ShieldCheck,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useCart } from '@/context/CartContext';
import { useStoreCatalog } from '@/hooks/useStoreCatalog';
import { formatItemOptionsSummary, formatRupiah } from '@/lib/cart-utils';
import { formatDistanceKm, isValidIndonesianWhatsApp } from '@/lib/shipping';
import {
  calculateFreeDrinkDiscount,
  evaluateCodEligibility,
} from '@/lib/guest-profile';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { CartDrawer } from '@/components/CartDrawer';
import { TrackOrderModal } from '@/components/TrackOrderModal';
import { MotionButton, MotionLink } from '@/components/ui/MotionButton';
import { SkeletonBlock } from '@/components/ui/SkeletonShimmer';
import {
  AddressPicker,
  INITIAL_DELIVERY_COORDS,
  type AddressPickerErrors,
  type AddressPickerState,
} from '@/components/AddressPicker';

interface CheckoutApiResponse {
  order_code: string;
  status: string;
  payment_method: 'qris' | 'cod';
  is_member: boolean;
  user_id: string | null;
  used_free_drink?: boolean;
  persisted_to_firestore: boolean;
  pricing: {
    item_count: number;
    subtotal: number;
    member_discount_rate: number;
    member_discount_amount: number;
    free_drink_discount_amount?: number;
    delivery_fee: number;
    grand_total: number;
  };
  shipping: {
    distance_km: number;
    billable_km: number;
    zone_label: string;
    route_source: 'osrm' | 'haversine_fallback';
  };
  payment: {
    provider: 'rbpay';
    mode: 'live' | 'sandbox';
    reference: string;
    payment_url: string | null;
    qris_string: string | null;
    qris_image_url: string | null;
    total_amount?: number;
    unique_code?: number;
    fee_amount?: number;
    expired_at: string;
    raw_status?: string;
  } | null;
}

export function CheckoutClient() {
  const router = useRouter();
  const { storeSettings } = useStoreCatalog();
  const { user, isMember, userProfile, getIdToken } = useAuth();
  const {
    items,
    itemCount,
    subtotal,
    discountAmount,
    finalTotal,
    isHydrated,
    updateQuantity,
    removeItem,
    clearCart,
  } = useCart();

  const [addressState, setAddressState] = useState<AddressPickerState>({
    name: '',
    phone: '',
    address: '',
    landmark: '',
    coords: INITIAL_DELIVERY_COORDS,
    route: null,
    shipping: null,
    isCalculating: true,
  });

  const [formErrors, setFormErrors] = useState<
    AddressPickerErrors & { general?: string }
  >({});

  const [paymentMethod, setPaymentMethod] = useState<'qris' | 'cod'>('qris');
  const [useFreeDrink, setUseFreeDrink] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [checkoutResult, setCheckoutResult] =
    useState<CheckoutApiResponse | null>(null);
  const [copiedField, setCopiedField] = useState<
    'order' | 'amount' | 'qris' | null
  >(null);
  const [pollingStatusText, setPollingStatusText] = useState(
    'Mengecek status pembayaran otomatis setiap 4 detik...'
  );
  const [paymentConfirmed, setPaymentConfirmed] = useState(false);

  const handleAddressChange = useCallback((next: AddressPickerState) => {
    setAddressState(next);
  }, []);

  const handleClearFieldError = useCallback(
    (field: keyof AddressPickerErrors) => {
      setFormErrors((prev) =>
        prev[field] ? { ...prev, [field]: undefined } : prev
      );
    },
    []
  );

  const freeDrinksAvailable = userProfile?.freeDrinksAvailable ?? 0;
  const freeDrinkDiscount = calculateFreeDrinkDiscount(
    items,
    freeDrinksAvailable,
    Boolean(user && useFreeDrink)
  );

  const shippingInRange = Boolean(addressState.shipping?.inRange);
  const shippingFee = shippingInRange
    ? (addressState.shipping?.shippingFee ?? 0)
    : 0;

  const grandTotal = Math.max(0, finalTotal - freeDrinkDiscount) + shippingFee;
  const potentialMemberSavings = Math.round(subtotal * 0.1);

  const codEligibility = evaluateCodEligibility(Boolean(user), grandTotal);

  // If user selected COD and then cart exceeds Rp 100.000 or logs out, snap back to QRIS
  const effectivePaymentMethod: 'qris' | 'cod' =
    paymentMethod === 'cod' && codEligibility.eligible ? 'cod' : 'qris';

  const canPay =
    items.length > 0 &&
    !isSubmitting &&
    !addressState.isCalculating &&
    shippingInRange;

  // Auto-poll RBPay / Firestore every 4 seconds after QRIS invoice is shown
  useEffect(() => {
    if (
      !checkoutResult ||
      checkoutResult.payment_method !== 'qris' ||
      paymentConfirmed
    ) {
      return;
    }

    let cancelled = false;
    const orderCode = checkoutResult.order_code;
    const refId = checkoutResult.payment?.reference ?? '';

    const pollStatus = async () => {
      try {
        const res = await fetch(
          `/api/checkout/status?order_code=${encodeURIComponent(orderCode)}&ref=${encodeURIComponent(refId)}`,
          { cache: 'no-store' }
        );
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          paid?: boolean;
          payment_status?: string;
        };
        if (data.paid && !cancelled) {
          setPaymentConfirmed(true);
          setPollingStatusText(
            'Pembayaran berhasil diverifikasi! Mengalihkan ke halaman lacak pesanan...'
          );
          window.setTimeout(() => {
            router.push(`/track/${encodeURIComponent(orderCode)}`);
          }, 900);
        }
      } catch {
        // Silent retry on next 4s interval
      }
    };

    const intervalId = window.setInterval(() => {
      void pollStatus();
    }, 4000);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [checkoutResult, paymentConfirmed, router]);

  const handleCopyText = async (
    value: string,
    field: 'order' | 'amount' | 'qris'
  ) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 2200);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleDownloadQris = () => {
    const src = checkoutResult?.payment?.qris_image_url;
    if (!src || !checkoutResult) return;
    const link = document.createElement('a');
    link.href = src;
    link.download = `QRIS-Chescoffe-${checkoutResult.order_code}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors: AddressPickerErrors & { general?: string } = {};

    const trimmedName = addressState.name.trim();
    const trimmedPhone = addressState.phone.trim();
    const trimmedAddress = addressState.address.trim();
    const trimmedLandmark = addressState.landmark.trim();

    if (trimmedName.length < 2) {
      nextErrors.name = 'Nama penerima wajib diisi minimal 2 karakter.';
    }
    if (!isValidIndonesianWhatsApp(trimmedPhone)) {
      nextErrors.phone =
        'Nomor WhatsApp harus diawali 08... atau 628... (10–14 digit).';
    }
    if (trimmedAddress.length < 5) {
      nextErrors.address = 'Alamat lengkap wajib diisi minimal 5 karakter.';
    }
    if (trimmedLandmark.length < 3) {
      nextErrors.landmark =
        'Patokan / warna pagar wajib diisi agar kurir mudah menemukan rumah.';
    }
    if (!addressState.shipping || !addressState.shipping.inRange) {
      nextErrors.general =
        addressState.shipping?.outOfRangeMessage ||
        'Titik pengantaran berada di luar jangkauan pengiriman (maksimal 15 km).';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFormErrors(nextErrors);
      return;
    }

    setFormErrors({});
    setIsSubmitting(true);

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };

      if (user) {
        const idToken = await getIdToken();
        if (idToken) {
          headers.Authorization = `Bearer ${idToken}`;
        }
      }

      const response = await fetch('/api/checkout', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          payment_method: effectivePaymentMethod,
          use_free_drink: Boolean(user && useFreeDrink && freeDrinksAvailable > 0),
          items: items.map((item) => ({
            product_id: item.product_id,
            temperature: item.temperature,
            sugar_level: item.sugar_level,
            addon_ids: item.selected_addons.map((addon) => addon.id),
            quantity: item.quantity,
            note: item.note,
          })),
          customer: {
            name: trimmedName,
            phone: trimmedPhone,
            address_detail: trimmedAddress,
            landmark: trimmedLandmark,
          },
          location: {
            lat: addressState.coords.lat,
            lng: addressState.coords.lng,
          },
        }),
      });

      const data = (await response.json()) as CheckoutApiResponse & {
        error?: string;
      };

      if (!response.ok) {
        setFormErrors({
          general:
            data.error ||
            'Checkout gagal diproses. Mohon periksa kembali data pesanan Anda.',
        });
        return;
      }

      clearCart();

      if (data.payment_method === 'cod') {
        router.push(`/track/${encodeURIComponent(data.order_code)}`);
        return;
      }

      setCheckoutResult(data);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      setFormErrors({
        general:
          'Koneksi ke server terputus. Silakan periksa internet Anda dan coba lagi.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const exactPayAmount =
    checkoutResult?.payment?.total_amount &&
    checkoutResult.payment.total_amount > 0
      ? checkoutResult.payment.total_amount
      : (checkoutResult?.pricing.grand_total ?? 0);

  return (
    <div className="min-h-screen flex flex-col bg-[#F9FAF8] text-[#111827]">
      <Navbar
        isOpen={storeSettings.is_open}
        openHour={storeSettings.open_hour}
        closeHour={storeSettings.close_hour}
      />

      {checkoutResult && checkoutResult.payment ? (
        <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
          <div className="mb-6">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#006041]">
              Tagihan QRIS Siap Dibayar
            </p>
            <h1 className="mt-1.5 text-2xl sm:text-3xl font-semibold tracking-[-0.025em] text-[#111827]">
              Scan atau Download QRIS RBPay
            </h1>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
            {/* Left: QRIS Image + 2 Primary Action Buttons (Download QRIS & Salin Nominal Persis) */}
            <section className="md:col-span-7 bg-white border border-[#E5E7EB] rounded-2xl p-6 space-y-5 shadow-xs">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E5E7EB]">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-[#E6F2EE] text-[#006041] flex items-center justify-center">
                    <QrCode className="w-4 h-4" strokeWidth={1.5} />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-[#111827]">
                      QRIS Otomatis (RBPay)
                    </h2>
                    <p className="font-mono tabular-nums text-[11px] text-[#4B5563]">
                      Ref: {checkoutResult.payment.reference}
                    </p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-[#E6F2EE] text-[#006041]">
                  {paymentConfirmed ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                      <span>LUNAS</span>
                    </>
                  ) : (
                    <>
                      <Clock className="w-3.5 h-3.5" strokeWidth={1.5} />
                      <span>MENUNGGU</span>
                    </>
                  )}
                </span>
              </div>

              {/* Direct QRIS PNG Image */}
              <div className="flex flex-col items-center gap-3 p-5 bg-[#F9FAF8] border border-[#E5E7EB] rounded-2xl">
                {checkoutResult.payment.qris_image_url ? (
                  <Image
                    src={checkoutResult.payment.qris_image_url}
                    alt={`QRIS Pembayaran Chescoffe ${checkoutResult.order_code}`}
                    width={256}
                    height={256}
                    unoptimized={checkoutResult.payment.qris_image_url.startsWith('data:')}
                    referrerPolicy="no-referrer"
                    data-testid="qris-image"
                    className="w-60 h-60 object-contain bg-white p-3 rounded-xl border border-[#E5E7EB] shadow-xs"
                  />
                ) : (
                  <div className="w-60 h-60 rounded-xl bg-white border border-[#E5E7EB] flex items-center justify-center text-xs text-[#4B5563]">
                    Gambar QRIS sedang dimuat...
                  </div>
                )}

                <div className="text-center space-y-1">
                  <p className="text-xs text-[#4B5563]">Nominal Transfer Persis</p>
                  <p
                    data-testid="qris-exact-amount"
                    className="font-mono tabular-nums text-2xl font-bold text-[#111827]"
                  >
                    {formatRupiah(exactPayAmount)}
                  </p>
                </div>
              </div>

              {/* Highlighted Exact 3-Digit Verification Warning */}
              <div className="p-3.5 rounded-xl bg-[#E6F2EE] border border-[#006041]/25 flex items-start gap-2.5 text-xs text-[#004B32]">
                <AlertCircle
                  className="w-4 h-4 text-[#006041] shrink-0 mt-0.5"
                  strokeWidth={1.5}
                />
                <p className="leading-relaxed font-medium">
                  Bayar persis sampai 3 digit terakhir agar terverifikasi otomatis
                  {typeof checkoutResult.payment.unique_code === 'number' &&
                  checkoutResult.payment.unique_code > 0
                    ? ` (termasuk kode unik +${checkoutResult.payment.unique_code})`
                    : ''}
                  .
                </p>
              </div>

              {/* 2 Main Action Buttons: Download QRIS & Salin Nominal Persis */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <MotionButton
                  type="button"
                  onClick={handleDownloadQris}
                  disabled={!checkoutResult.payment.qris_image_url}
                  className="h-12 px-4 rounded-xl bg-[#006041] text-white text-sm font-semibold hover:bg-[#004B32] transition-colors flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  <Download className="w-4 h-4" strokeWidth={1.5} />
                  <span>Download QRIS</span>
                </MotionButton>

                <MotionButton
                  type="button"
                  onClick={() => handleCopyText(String(exactPayAmount), 'amount')}
                  className="h-12 px-4 rounded-xl bg-white border border-[#006041] text-[#006041] text-sm font-semibold hover:bg-[#E6F2EE] transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  {copiedField === 'amount' ? (
                    <>
                      <Check className="w-4 h-4" strokeWidth={1.75} />
                      <span>Nominal Tersalin</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" strokeWidth={1.5} />
                      <span>Salin Nominal Persis</span>
                    </>
                  )}
                </MotionButton>
              </div>

              {checkoutResult.payment.payment_url && (
                <a
                  href={checkoutResult.payment.payment_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full h-11 rounded-xl bg-[#F9FAF8] border border-[#E5E7EB] text-xs font-medium text-[#111827] hover:border-[#006041]/40 transition-colors flex items-center justify-center gap-2"
                >
                  <span>Buka Halaman Pembayaran RBPay</span>
                  <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.5} />
                </a>
              )}

              {/* Live 4-second Auto-Polling Status */}
              <div className="pt-3 border-t border-[#E5E7EB] flex items-center gap-2.5 text-xs text-[#4B5563]">
                {paymentConfirmed ? (
                  <CheckCircle2
                    className="w-4 h-4 text-[#006041] shrink-0"
                    strokeWidth={1.5}
                  />
                ) : (
                  <Loader2
                    className="w-4 h-4 text-[#006041] animate-spin shrink-0"
                    strokeWidth={1.5}
                  />
                )}
                <span>{pollingStatusText}</span>
              </div>
            </section>

            {/* Right: Order Code & Price Summary */}
            <section className="md:col-span-5 bg-white border border-[#E5E7EB] rounded-2xl p-6 space-y-5 shadow-xs">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs text-[#4B5563]">Kode Pesanan</p>
                  <h2 className="mt-1 font-mono tabular-nums text-xl font-semibold tracking-tight text-[#111827]">
                    {checkoutResult.order_code}
                  </h2>
                </div>

                <MotionButton
                  type="button"
                  onClick={() =>
                    handleCopyText(checkoutResult.order_code, 'order')
                  }
                  className="h-9 px-3 rounded-xl bg-[#F9FAF8] border border-[#E5E7EB] text-xs font-medium text-[#111827] hover:border-[#006041]/40 transition-colors inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  {copiedField === 'order' ? (
                    <>
                      <Check
                        className="w-3.5 h-3.5 text-[#006041]"
                        strokeWidth={1.5}
                      />
                      <span>Disalin</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />
                      <span>Salin Kode</span>
                    </>
                  )}
                </MotionButton>
              </div>

              <div className="pt-4 border-t border-[#E5E7EB] space-y-2.5 text-xs">
                <div className="flex justify-between text-[#4B5563]">
                  <span>Subtotal ({checkoutResult.pricing.item_count} item)</span>
                  <span className="font-mono tabular-nums text-[#111827]">
                    {formatRupiah(checkoutResult.pricing.subtotal)}
                  </span>
                </div>

                {checkoutResult.pricing.member_discount_amount > 0 && (
                  <div className="flex justify-between text-[#006041]">
                    <span>Diskon Member 10%</span>
                    <span className="font-mono tabular-nums font-medium">
                      -{formatRupiah(checkoutResult.pricing.member_discount_amount)}
                    </span>
                  </div>
                )}

                {(checkoutResult.pricing.free_drink_discount_amount ?? 0) > 0 && (
                  <div className="flex justify-between text-[#006041]">
                    <span>Voucher Kopi Gratis</span>
                    <span className="font-mono tabular-nums font-medium">
                      -
                      {formatRupiah(
                        checkoutResult.pricing.free_drink_discount_amount ?? 0
                      )}
                    </span>
                  </div>
                )}

                <div className="flex justify-between text-[#4B5563]">
                  <span>
                    Ongkos Kirim (
                    {formatDistanceKm(checkoutResult.shipping.distance_km)})
                  </span>
                  <span className="font-mono tabular-nums text-[#111827]">
                    {formatRupiah(checkoutResult.pricing.delivery_fee)}
                  </span>
                </div>

                <div className="pt-3 border-t border-[#E5E7EB] flex justify-between items-baseline text-sm font-semibold text-[#111827]">
                  <span>Total Pesanan</span>
                  <span className="font-mono tabular-nums text-base">
                    {formatRupiah(checkoutResult.pricing.grand_total)}
                  </span>
                </div>
              </div>

              <div className="pt-2 space-y-2.5">
                <MotionLink
                  href={`/track/${encodeURIComponent(checkoutResult.order_code)}`}
                  className="w-full h-11 rounded-xl bg-[#006041] text-white text-sm font-semibold hover:bg-[#004B32] transition-colors flex items-center justify-center gap-2"
                >
                  <span>Pantau Status Pesanan</span>
                  <ArrowRight className="w-4 h-4" strokeWidth={1.5} />
                </MotionLink>

                <Link
                  href="/menu"
                  className="w-full h-11 rounded-xl bg-[#F9FAF8] border border-[#E5E7EB] text-xs font-medium text-[#111827] hover:border-[#006041]/40 transition-colors flex items-center justify-center"
                >
                  Kembali ke Katalog Menu
                </Link>
              </div>
            </section>
          </div>
        </main>
      ) : !isHydrated ? (
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-7 space-y-6">
              <SkeletonBlock className="h-64 rounded-2xl border border-[#E5E7EB]" />
              <SkeletonBlock className="h-80 rounded-2xl border border-[#E5E7EB]" />
            </div>
            <div className="lg:col-span-5">
              <SkeletonBlock className="h-96 rounded-2xl border border-[#E5E7EB]" />
            </div>
          </div>
        </main>
      ) : items.length === 0 ? (
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-16 flex items-center justify-center">
          <div className="w-full max-w-md bg-white border border-[#E5E7EB] rounded-2xl p-8 text-center shadow-xs">
            <div className="w-12 h-12 rounded-2xl bg-[#E6F2EE] text-[#006041] flex items-center justify-center mx-auto">
              <ShoppingBag className="w-5 h-5" strokeWidth={1.5} />
            </div>
            <h1 className="mt-4 text-lg font-semibold tracking-[-0.02em] text-[#111827]">
              Keranjang masih kosong
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-[#4B5563]">
              Tambahkan kopi atau minuman pilihanmu terlebih dahulu sebelum
              melanjutkan ke halaman checkout.
            </p>
            <MotionLink
              href="/menu"
              className="mt-6 inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl bg-[#006041] text-white text-sm font-semibold hover:bg-[#004B32] transition-colors"
            >
              <span>Jelajahi Menu Chescoffe</span>
              <ArrowRight className="w-4 h-4" strokeWidth={1.5} />
            </MotionLink>
          </div>
        </main>
      ) : (
        <form
          onSubmit={handleSubmit}
          noValidate
          className="flex-1 flex flex-col"
        >
          <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-8 sm:pt-10 pb-28 lg:pb-12">
            {/* Breadcrumb & Page Heading */}
            <div className="mb-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <Link
                  href="/menu"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4B5563] hover:text-[#006041] transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.5} />
                  <span>Kembali ke Menu</span>
                </Link>
                <h1 className="mt-2 text-2xl sm:text-3xl font-semibold tracking-[-0.025em] text-[#111827]">
                  Checkout Pesanan
                </h1>
              </div>

              <div className="flex items-center gap-2 text-xs text-[#4B5563]">
                <ShieldCheck
                  className="w-4 h-4 text-[#006041] shrink-0"
                  strokeWidth={1.5}
                />
                <span>Harga &amp; ongkir terverifikasi otomatis di server</span>
              </div>
            </div>

            {/* Responsive 12-Column Checkout Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* LEFT COLUMN (7 cols): AddressPicker + Payment Method Selector */}
              <div className="lg:col-span-7 space-y-6">
                <AddressPicker
                  defaultName={user?.displayName ?? ''}
                  errors={formErrors}
                  onClearError={handleClearFieldError}
                  onChange={handleAddressChange}
                />

                {/* Section 3: Metode Pembayaran (QRIS Otomatis vs COD Login-Only Anti-Fiktif) */}
                <section
                  aria-labelledby="section-payment-method"
                  className="bg-white border border-[#E5E7EB] rounded-2xl p-5 sm:p-6 space-y-4 shadow-xs"
                >
                  <div className="pb-3 border-b border-[#E5E7EB]">
                    <h2
                      id="section-payment-method"
                      className="text-base font-semibold tracking-[-0.02em] text-[#111827]"
                    >
                      3. Metode Pembayaran
                    </h2>
                    <p className="mt-0.5 text-xs text-[#4B5563]">
                      Pilih pembayaran QRIS instan atau bayar tunai di tempat (khusus
                      member login).
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {/* Option 1: QRIS Otomatis (RBPay) */}
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('qris')}
                      data-testid="payment-option-qris"
                      className={`text-left p-4 rounded-2xl border transition-all cursor-pointer ${
                        effectivePaymentMethod === 'qris'
                          ? 'border-[#006041] bg-[#E6F2EE]/55 ring-1 ring-[#006041]'
                          : 'border-[#E5E7EB] bg-white hover:border-[#006041]/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="w-9 h-9 rounded-xl bg-[#006041] text-white flex items-center justify-center">
                          <QrCode className="w-4 h-4" strokeWidth={1.5} />
                        </div>
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-lg bg-[#E6F2EE] text-[#006041]">
                          Otomatis
                        </span>
                      </div>
                      <p className="mt-3 text-sm font-semibold text-[#111827]">
                        QRIS Otomatis (RBPay)
                      </p>
                      <p className="mt-1 text-xs text-[#4B5563] leading-relaxed">
                        Scan atau download gambar QRIS untuk DANA, GoPay, OVO,
                        ShopeePay &amp; m-Banking.
                      </p>
                    </button>

                    {/* Option 2: COD (Bayar di Tempat — Anti-Fiktif) */}
                    <div
                      className={`p-4 rounded-2xl border transition-all ${
                        !codEligibility.eligible
                          ? 'border-[#E5E7EB] bg-[#F9FAF8] opacity-85'
                          : effectivePaymentMethod === 'cod'
                            ? 'border-[#006041] bg-[#E6F2EE]/55 ring-1 ring-[#006041]'
                            : 'border-[#E5E7EB] bg-white hover:border-[#006041]/40'
                      }`}
                    >
                      <button
                        type="button"
                        disabled={!codEligibility.eligible}
                        onClick={() => setPaymentMethod('cod')}
                        data-testid="payment-option-cod"
                        className="w-full text-left disabled:cursor-not-allowed cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div
                            className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                              codEligibility.eligible
                                ? 'bg-[#006041] text-white'
                                : 'bg-[#E5E7EB] text-[#4B5563]'
                            }`}
                          >
                            {codEligibility.eligible ? (
                              <Banknote className="w-4 h-4" strokeWidth={1.5} />
                            ) : (
                              <Lock className="w-4 h-4" strokeWidth={1.5} />
                            )}
                          </div>
                          <span className="text-[11px] font-medium px-2 py-0.5 rounded-lg bg-white border border-[#E5E7EB] text-[#4B5563]">
                            Maks. Rp 100.000
                          </span>
                        </div>
                        <p className="mt-3 text-sm font-semibold text-[#111827]">
                          COD (Bayar di Tempat)
                        </p>
                        <p
                          className={`mt-1 text-xs leading-relaxed ${
                            codEligibility.eligible
                              ? 'text-[#4B5563]'
                              : 'text-[#B45309] font-medium'
                          }`}
                        >
                          {codEligibility.message}
                        </p>
                      </button>

                      {codEligibility.reason === 'login_required' && (
                        <Link
                          href="/login?next=/checkout"
                          className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#006041] hover:text-[#004B32] underline underline-offset-4"
                        >
                          <LogIn className="w-3.5 h-3.5" strokeWidth={1.5} />
                          <span>Masuk / Daftar Sekarang</span>
                        </Link>
                      )}
                    </div>
                  </div>
                </section>
              </div>

              {/* RIGHT COLUMN (5 cols, sticky top-24): Ringkasan Pesanan & Submit */}
              <aside className="lg:col-span-5 lg:sticky lg:top-24 space-y-4">
                <section
                  aria-labelledby="section-order-summary"
                  className="bg-white border border-[#E5E7EB] rounded-2xl overflow-hidden shadow-xs"
                >
                  <div className="px-5 sm:px-6 py-4 border-b border-[#E5E7EB] flex items-center justify-between gap-2">
                    <div className="flex items-baseline gap-2">
                      <h2
                        id="section-order-summary"
                        className="text-base font-semibold tracking-[-0.02em] text-[#111827]"
                      >
                        Ringkasan Pesanan
                      </h2>
                      <span className="font-mono tabular-nums text-xs text-[#4B5563]">
                        ({itemCount})
                      </span>
                    </div>

                    <Link
                      href="/menu"
                      className="text-xs font-medium text-[#006041] hover:text-[#004B32] transition-colors whitespace-nowrap"
                    >
                      + Tambah Menu
                    </Link>
                  </div>

                  {/* Itemized Cart List */}
                  <div className="divide-y divide-[#E5E7EB] max-h-[320px] overflow-y-auto">
                    {items.map((item) => (
                      <div
                        key={item.cart_item_id}
                        className="px-5 sm:px-6 py-3.5 flex gap-3"
                      >
                        <div className="relative w-14 h-14 rounded-xl overflow-hidden bg-[#F9FAF8] border border-[#E5E7EB]/60 shrink-0">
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
                              <Coffee className="w-4 h-4" strokeWidth={1.5} />
                            </div>
                          )}
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-[13px] font-semibold text-[#111827] truncate">
                              {item.product_name}
                            </p>
                            <button
                              type="button"
                              onClick={() => removeItem(item.cart_item_id)}
                              aria-label={`Hapus ${item.product_name}`}
                              className="text-[#4B5563] hover:text-[#B91C1C] transition-colors p-0.5 shrink-0 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                            </button>
                          </div>

                          <p className="text-[11px] text-[#4B5563] mt-0.5">
                            {formatItemOptionsSummary(item)}
                          </p>
                          {item.note && (
                            <p className="text-[11px] text-[#4B5563] italic mt-0.5 truncate">
                              Catatan: {item.note}
                            </p>
                          )}

                          <div className="mt-2.5 flex items-center justify-between gap-2">
                            <span className="font-mono tabular-nums text-xs font-semibold text-[#111827] whitespace-nowrap">
                              {formatRupiah(item.line_total)}
                            </span>

                            <div className="flex items-center h-8 rounded-lg border border-[#E5E7EB] bg-[#F9FAF8]">
                              <button
                                type="button"
                                onClick={() =>
                                  updateQuantity(
                                    item.cart_item_id,
                                    item.quantity - 1
                                  )
                                }
                                aria-label={`Kurangi ${item.product_name}`}
                                className="w-7 h-full flex items-center justify-center text-[#111827] hover:bg-white rounded-l-lg transition-colors cursor-pointer"
                              >
                                <Minus className="w-3 h-3" strokeWidth={1.5} />
                              </button>
                              <span className="w-6 text-center font-mono tabular-nums text-xs font-medium text-[#111827]">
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
                                className="w-7 h-full flex items-center justify-center text-[#111827] hover:bg-white rounded-r-lg transition-colors cursor-pointer"
                              >
                                <Plus className="w-3 h-3" strokeWidth={1.5} />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Logged-In Free Drink Voucher Redemption Toggle */}
                  {user && freeDrinksAvailable > 0 && (
                    <div className="px-5 sm:px-6 py-3.5 bg-[#E6F2EE] border-t border-[#006041]/20 flex items-center justify-between gap-3">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <Gift
                          className="w-4 h-4 text-[#006041] shrink-0 mt-0.5"
                          strokeWidth={1.5}
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#004B32]">
                            Gunakan 1 Voucher Kopi Gratis
                          </p>
                          <p className="text-[11px] text-[#006041]">
                            Tersedia {freeDrinksAvailable} voucher dari kartu stempelmu
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={useFreeDrink}
                        onClick={() => setUseFreeDrink((v) => !v)}
                        className={`relative w-11 h-6 rounded-full transition-colors shrink-0 cursor-pointer ${
                          useFreeDrink ? 'bg-[#006041]' : 'bg-[#D1D5DB]'
                        }`}
                      >
                        <span
                          className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                            useFreeDrink ? 'translate-x-5.5' : 'translate-x-0.5'
                          }`}
                        />
                      </button>
                    </div>
                  )}

                  {/* Guest Member 10% + Free Stamps Hint */}
                  {!isMember && potentialMemberSavings > 0 && (
                    <div className="px-5 sm:px-6 py-3.5 bg-[#E6F2EE]/60 border-t border-[#E5E7EB] flex items-center justify-between gap-3">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <Percent
                          className="w-4 h-4 text-[#006041] shrink-0 mt-0.5"
                          strokeWidth={1.5}
                        />
                        <p className="text-xs leading-relaxed text-[#111827]">
                          Login untuk hemat{' '}
                          <span className="font-mono tabular-nums font-semibold text-[#006041] whitespace-nowrap">
                            {formatRupiah(potentialMemberSavings)}
                          </span>{' '}
                          (10%) + aktifkan COD &amp; stempel.
                        </p>
                      </div>
                      <Link
                        href="/login?next=/checkout"
                        className="h-8 px-3 rounded-xl bg-white border border-[#006041]/30 text-xs font-semibold text-[#006041] hover:bg-[#E6F2EE] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <LogIn className="w-3.5 h-3.5" strokeWidth={1.5} />
                        <span>Masuk</span>
                      </Link>
                    </div>
                  )}

                  {/* Pricing Breakdown */}
                  <div className="px-5 sm:px-6 py-5 border-t border-[#E5E7EB] space-y-2.5 text-xs">
                    <div className="flex justify-between text-[#4B5563]">
                      <span>Subtotal ({itemCount} item)</span>
                      <span className="font-mono tabular-nums text-[#111827] whitespace-nowrap">
                        {formatRupiah(subtotal)}
                      </span>
                    </div>

                    {isMember && discountAmount > 0 && (
                      <div className="flex justify-between text-[#006041]">
                        <span>Diskon Member 10%</span>
                        <span className="font-mono tabular-nums font-medium whitespace-nowrap">
                          -{formatRupiah(discountAmount)}
                        </span>
                      </div>
                    )}

                    {freeDrinkDiscount > 0 && (
                      <div className="flex justify-between text-[#006041]">
                        <span>Voucher 1 Kopi Gratis</span>
                        <span className="font-mono tabular-nums font-medium whitespace-nowrap">
                          -{formatRupiah(freeDrinkDiscount)}
                        </span>
                      </div>
                    )}

                    <div className="flex justify-between text-[#4B5563]">
                      <span>
                        Ongkos Kirim{' '}
                        {addressState.shipping ? (
                          <span className="font-mono tabular-nums">
                            ({formatDistanceKm(addressState.shipping.distanceKm)})
                          </span>
                        ) : null}
                      </span>
                      {addressState.isCalculating ? (
                        <span className="text-[#4B5563]">Menghitung...</span>
                      ) : shippingInRange ? (
                        <span className="font-mono tabular-nums text-[#111827] whitespace-nowrap">
                          {formatRupiah(shippingFee)}
                        </span>
                      ) : (
                        <span className="font-medium text-[#B91C1C]">
                          Di Luar Jangkauan
                        </span>
                      )}
                    </div>

                    <div className="pt-3.5 border-t border-[#E5E7EB] flex justify-between items-baseline">
                      <span className="text-sm font-semibold text-[#111827]">
                        Total Bayar
                      </span>
                      <span
                        data-testid="checkout-grand-total"
                        className="font-mono tabular-nums text-lg font-bold text-[#111827] whitespace-nowrap"
                      >
                        {formatRupiah(grandTotal)}
                      </span>
                    </div>

                    {formErrors.general && (
                      <div
                        role="alert"
                        className="mt-3 bg-[#F9FAF8] border border-[#B91C1C]/35 rounded-xl p-3 flex items-start gap-2 text-xs text-[#B91C1C]"
                      >
                        <AlertCircle
                          className="w-4 h-4 shrink-0 mt-0.5"
                          strokeWidth={1.5}
                        />
                        <span>{formErrors.general}</span>
                      </div>
                    )}

                    {/* Desktop Primary Submit CTA */}
                    <div className="hidden lg:block pt-3">
                      <MotionButton
                        type="submit"
                        disabled={!canPay}
                        className="w-full h-12 rounded-xl bg-[#006041] text-white text-sm font-semibold hover:bg-[#004B32] transition-colors flex items-center justify-center gap-2 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                      >
                        {isSubmitting ? (
                          <>
                            <Loader2
                              className="w-4 h-4 animate-spin"
                              strokeWidth={1.5}
                            />
                            <span>
                              {effectivePaymentMethod === 'cod'
                                ? 'Membuat Pesanan COD...'
                                : 'Membuat QRIS RBPay...'}
                            </span>
                          </>
                        ) : (
                          <>
                            <span>
                              {effectivePaymentMethod === 'cod'
                                ? 'Buat Pesanan COD'
                                : 'Bayar via QRIS'}
                            </span>
                            <span aria-hidden="true" className="text-white/60">
                              ·
                            </span>
                            <span className="font-mono tabular-nums font-semibold whitespace-nowrap">
                              {formatRupiah(grandTotal)}
                            </span>
                          </>
                        )}
                      </MotionButton>
                      <p className="mt-2.5 text-[11px] text-center text-[#4B5563]">
                        {effectivePaymentMethod === 'cod'
                          ? 'Siapkan uang tunai pas saat kurir Chescoffe tiba'
                          : 'Pembayaran QRIS otomatis diverifikasi oleh gateway RBPay'}
                      </p>
                    </div>
                  </div>
                </section>
              </aside>
            </div>
          </main>

          {/* Mobile Sticky Bottom Pay Bar */}
          <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-sm border-t border-[#E5E7EB] px-4 py-3">
            <div className="max-w-lg mx-auto">
              <MotionButton
                type="submit"
                disableHoverScale
                disabled={!canPay}
                className="w-full h-12 rounded-xl bg-[#006041] text-white text-sm font-semibold hover:bg-[#004B32] transition-colors flex items-center justify-center gap-2 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.5} />
                    <span>
                      {effectivePaymentMethod === 'cod'
                        ? 'Membuat Pesanan COD...'
                        : 'Membuat QRIS RBPay...'}
                    </span>
                  </>
                ) : (
                  <>
                    <span>
                      {effectivePaymentMethod === 'cod'
                        ? 'Buat Pesanan COD'
                        : 'Bayar via QRIS'}
                    </span>
                    <span aria-hidden="true" className="text-white/60">
                      ·
                    </span>
                    <span className="font-mono tabular-nums font-semibold whitespace-nowrap">
                      {formatRupiah(grandTotal)}
                    </span>
                  </>
                )}
              </MotionButton>
            </div>
          </div>
        </form>
      )}

      <div className="hidden lg:block">
        <Footer storeSettings={storeSettings} />
      </div>

      <CartDrawer />
      <TrackOrderModal />
    </div>
  );
}
