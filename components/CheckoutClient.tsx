'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Banknote,
  Bike,
  Check,
  CheckCircle2,
  Clock,
  CloudRain,
  Coffee,
  Copy,
  Download,
  ExternalLink,
  Gift,
  Loader2,
  Lock,
  LogIn,
  MapPin,
  MessageCircle,
  Minus,
  Percent,
  Plus,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Snowflake,
  Sparkles,
  Store,
  Ticket,
  Trash2,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { useAuth } from '@/context/AuthContext';
import { useCart } from '@/context/CartContext';
import { useStoreCatalog } from '@/hooks/useStoreCatalog';
import { useStoreStatus } from '@/hooks/useStoreStatus';
import { formatItemOptionsSummary, formatRupiah } from '@/lib/cart-utils';
import { formatDistanceKm, isValidIndonesianWhatsApp } from '@/lib/shipping';
import {
  COD_MAX_AMOUNT,
  calculateFreeDrinkDiscount,
  evaluateCodEligibility,
  loadGuestProfileFromStorage,
  saveGuestProfileToStorage,
} from '@/lib/guest-profile';
import {
  DEFAULT_PICKUP_GATE,
  evaluateDeliveryRules,
  ZONE_1_FREE_SHIPPING_MIN_SUBTOTAL,
} from '@/lib/deliveryRules';
import {
  calculateAntiBoncosOrderTotals,
  normalizeVoucherCode,
} from '@/lib/vouchers';
import {
  buildGoogleMapsNavigationLink,
  buildWhatsAppSaveTrackingLink,
} from '@/lib/tracking';
import {
  computeSafeEtaRange,
  readFulfillmentPreference,
  saveFulfillmentPreference,
} from '@/lib/eta';
import { POPOVER_TRANSITION } from '@/lib/motion';
import {
  buildOrderItemSummaryText,
  saveLastReorderItems,
  saveOrderHistoryEntry,
} from '@/lib/order-history';
import { useUI } from '@/context/UIContext';
import { EMPTY_ADDRESS_DETAIL } from '@/lib/address';
import { generateAndDownloadQrisCard } from '@/lib/generateQrisCard';
import { BuyerAppShell } from '@/components/BuyerAppShell';
import { FreeShippingProgressBar } from '@/components/FreeShippingProgressBar';
import { Footer } from '@/components/Footer';
import { MotionButton, MotionLink } from '@/components/ui/MotionButton';
import { SkeletonBlock } from '@/components/ui/SkeletonShimmer';
import {
  AddressPicker,
  INITIAL_DELIVERY_COORDS,
  type AddressPickerErrors,
  type AddressPickerState,
} from '@/components/AddressPicker';

interface AppliedVoucherState {
  code: string;
  productDiscount: number;
  shippingDiscount: number;
  totalDiscount: number;
  label: string;
}

interface FirstBuyerPromoState {
  active: boolean;
  discountAmount: number;
  label: string;
}

interface CheckoutApiResponse {
  order_code: string;
  status: string;
  fulfillment_type?: 'delivery' | 'pickup';
  separate_ice?: boolean;
  payment_method: 'qris' | 'cod';
  is_member: boolean;
  user_id: string | null;
  used_free_drink?: boolean;
  voucher_code?: string | null;
  persisted_to_firestore: boolean;
  pricing: {
    item_count: number;
    subtotal: number;
    member_discount_rate: number;
    member_discount_amount: number;
    free_drink_discount_amount?: number;
    voucher_discount_amount?: number;
    first_buyer_promo_amount?: number;
    delivery_fee: number;
    grand_total: number;
  };
  shipping: {
    distance_km: number;
    billable_km: number;
    zone_label: string;
    route_source: 'osrm' | 'haversine_fallback' | string;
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
  const { user, isMember, isEmailVerified, userProfile, getIdToken } =
    useAuth();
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

  const { showToast } = useUI();

  const [addressState, setAddressState] = useState<AddressPickerState>({
    name: '',
    phone: '',
    address: '',
    landmark: '',
    addressDetail: { ...EMPTY_ADDRESS_DETAIL },
    coords: INITIAL_DELIVERY_COORDS,
    route: null,
    shipping: null,
    isCalculating: true,
  });

  const [formErrors, setFormErrors] = useState<
    AddressPickerErrors & { general?: string }
  >({});

  const { storeMode, queueDelayMinutes } = useStoreStatus();
  const isPickupOnly = storeMode === 'PICKUP_ONLY';
  const isStoreClosed = storeMode === 'CLOSED' || !storeSettings.is_open;

  const [fulfillmentType, setFulfillmentType] = useState<'delivery' | 'pickup'>(
    'delivery'
  );

  // Hydrate quick order mode preference chosen from the Home screen
  useEffect(() => {
    const pref = readFulfillmentPreference();
    if (pref) {
      const timer = window.setTimeout(() => {
        setFulfillmentType(pref);
      }, 0);
      return () => window.clearTimeout(timer);
    }
  }, []);

  useEffect(() => {
    if (isPickupOnly && fulfillmentType === 'delivery') {
      const timer = window.setTimeout(() => {
        setFulfillmentType('pickup');
      }, 0);
      return () => window.clearTimeout(timer);
    }
  }, [isPickupOnly, fulfillmentType]);

  useEffect(() => {
    saveFulfillmentPreference(fulfillmentType);
  }, [fulfillmentType]);
  const [separateIceOverride, setSeparateIceOverride] = useState<
    boolean | null
  >(null);
  const [paymentMethod, setPaymentMethod] = useState<'qris' | 'cod'>('qris');
  const [useFreeDrink, setUseFreeDrink] = useState(false);

  const [voucherInput, setVoucherInput] = useState('');
  const [appliedVoucher, setAppliedVoucher] =
    useState<AppliedVoucherState | null>(null);
  const [voucherLoading, setVoucherLoading] = useState(false);
  const [voucherError, setVoucherError] = useState<string | null>(null);

  const [firstBuyerPromo, setFirstBuyerPromo] = useState<FirstBuyerPromoState>({
    active: false,
    discountAmount: 0,
    label: '',
  });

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
  const [isDownloadingQris, setIsDownloadingQris] = useState(false);
  const [codCheckState, setCodCheckState] = useState<{
    blocked: boolean;
    maxAmount: number;
    checking: boolean;
  }>({
    blocked: false,
    maxAmount: COD_MAX_AMOUNT,
    checking: false,
  });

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

  const freeDrinksAvailable = isEmailVerified
    ? (userProfile?.freeDrinksAvailable ?? 0)
    : 0;
  const freeDrinkDiscount = calculateFreeDrinkDiscount(
    items,
    freeDrinksAvailable,
    Boolean(user && isEmailVerified && useFreeDrink)
  );

  const distanceKm =
    addressState.route?.distanceKm ?? addressState.shipping?.distanceKm ?? 0;

  const deliveryEval = useMemo(
    () =>
      evaluateDeliveryRules({
        fulfillmentType,
        distanceKm,
        subtotal,
        items: items.map((item) => ({
          variant_id: item.variant_id,
          category: item.category,
          quantity: item.quantity,
        })),
      }),
    [fulfillmentType, distanceKm, subtotal, items]
  );

  const safeCheckoutEta = computeSafeEtaRange({
    fulfillmentType,
    status: 'MENUNGGU',
    durationSeconds:
      addressState.route?.durationSeconds ??
      (typeof addressState.route?.durationMinutes === 'number'
        ? addressState.route.durationMinutes * 60
        : null),
    distanceKm,
    extraDelayMinutes: queueDelayMinutes,
  });

  const separateIce = deliveryEval.separateIceEligible
    ? (separateIceOverride ?? true)
    : false;

  const shippingInRange =
    fulfillmentType === 'pickup' ? true : deliveryEval.inRange;
  const rawShippingFee = deliveryEval.shippingFee;

  const antiBoncosTotals = useMemo(
    () =>
      calculateAntiBoncosOrderTotals({
        subtotal,
        deliveryFee: rawShippingFee,
        freeShippingThresholdSubsidy:
          deliveryEval.freeShippingThresholdSubsidy,
        memberDiscountAmount: isMember ? discountAmount : 0,
        freeDrinkDiscountAmount: freeDrinkDiscount,
        voucherProductDiscount: appliedVoucher?.productDiscount ?? 0,
        voucherShippingDiscount: appliedVoucher?.shippingDiscount ?? 0,
        firstBuyerDiscountAmount: firstBuyerPromo.active
          ? firstBuyerPromo.discountAmount
          : 0,
      }),
    [
      subtotal,
      rawShippingFee,
      deliveryEval.freeShippingThresholdSubsidy,
      isMember,
      discountAmount,
      freeDrinkDiscount,
      appliedVoucher,
      firstBuyerPromo,
    ]
  );

  const shippingFee = antiBoncosTotals.effectiveDeliveryFee;
  const grandTotal = antiBoncosTotals.grandTotal;
  const potentialMemberSavings = Math.round(subtotal * 0.1);

  const codEligibility = evaluateCodEligibility({
    grandTotal,
    isBlocked: codCheckState.blocked,
    maxAmount: codCheckState.maxAmount,
  });
  const isCodAllowedForFulfillment =
    fulfillmentType === 'delivery' && codEligibility.eligible;

  // Pick-Up is QRIS-only; Delivery COD falls back to QRIS if blocked or over maxAmount
  const effectivePaymentMethod: 'qris' | 'cod' =
    paymentMethod === 'cod' && isCodAllowedForFulfillment ? 'cod' : 'qris';

  const createIdempotencyKey = () => {
    if (
      typeof crypto !== 'undefined' &&
      typeof crypto.randomUUID === 'function'
    ) {
      return `chs-${crypto.randomUUID()}`;
    }
    return `chs-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  };

  const checkoutFingerprint = useMemo(
    () =>
      JSON.stringify({
        items: items.map((item) => ({
          id: item.product_id,
          v: item.variant_id ?? 'cup',
          t: item.temperature,
          s: item.sugar_level,
          a: item.selected_addons.map((addon) => addon.id),
          q: item.quantity,
          n: item.note,
        })),
        fulfillmentType,
        separateIce,
        voucherCode: appliedVoucher?.code ?? null,
        method: effectivePaymentMethod,
        freeDrink: Boolean(
          user && isEmailVerified && useFreeDrink && freeDrinksAvailable > 0
        ),
        lat: fulfillmentType === 'delivery' ? addressState.coords.lat : null,
        lng: fulfillmentType === 'delivery' ? addressState.coords.lng : null,
      }),
    [
      addressState.coords.lat,
      addressState.coords.lng,
      appliedVoucher?.code,
      effectivePaymentMethod,
      freeDrinksAvailable,
      fulfillmentType,
      isEmailVerified,
      items,
      separateIce,
      useFreeDrink,
      user,
    ]
  );

  const idempotencyStateRef = useRef<{ fingerprint: string; key: string } | null>(
    null
  );

  const getOrCreateIdempotencyKey = useCallback(() => {
    if (
      !idempotencyStateRef.current ||
      idempotencyStateRef.current.fingerprint !== checkoutFingerprint
    ) {
      idempotencyStateRef.current = {
        fingerprint: checkoutFingerprint,
        key: createIdempotencyKey(),
      };
    }
    return idempotencyStateRef.current.key;
  }, [checkoutFingerprint]);

  const canPay =
    !isStoreClosed &&
    !(isPickupOnly && fulfillmentType === 'delivery') &&
    items.length > 0 &&
    !isSubmitting &&
    deliveryEval.canCheckout &&
    (fulfillmentType === 'pickup' || !addressState.isCalculating);

  // Re-validate applied voucher silently if subtotal or base shipping fee changes
  const appliedVoucherCode = appliedVoucher?.code ?? null;
  useEffect(() => {
    if (!appliedVoucherCode || subtotal <= 0) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch('/api/vouchers/validate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code: appliedVoucherCode,
            subtotal,
            deliveryFee: rawShippingFee,
          }),
        });
        const data = (await res.json()) as {
          valid?: boolean;
          code?: string;
          voucher?: { code?: string };
          discountAmount?: number;
          productDiscount?: number;
          shippingDiscount?: number;
          totalDiscount?: number;
          label?: string;
          error?: string;
        };
        if (cancelled) return;
        const resolvedCode = data.code ?? data.voucher?.code;
        if (res.ok && data.valid && resolvedCode) {
          setAppliedVoucher({
            code: resolvedCode,
            productDiscount: Number(data.productDiscount ?? 0),
            shippingDiscount: Number(data.shippingDiscount ?? 0),
            totalDiscount: Number(
              data.totalDiscount ?? data.discountAmount ?? 0
            ),
            label: data.label ?? `Voucher ${resolvedCode}`,
          });
          setVoucherError(null);
        } else {
          setAppliedVoucher(null);
          setVoucherError(data.error || 'Voucher tidak lagi memenuhi syarat.');
        }
      } catch {
        // Keep current state on transient network errors
      }
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [appliedVoucherCode, rawShippingFee, subtotal]);

  // Auto-detect First Buyer Promo based on authenticated user or WhatsApp number
  const isPhoneValidForCheck = isValidIndonesianWhatsApp(addressState.phone);
  useEffect(() => {
    if (subtotal <= 0 || (!user && !isPhoneValidForCheck)) {
      const t = window.setTimeout(() => {
        setFirstBuyerPromo({ active: false, discountAmount: 0, label: '' });
      }, 0);
      return () => window.clearTimeout(t);
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
        };
        if (user) {
          const token = await getIdToken();
          if (token) headers.Authorization = `Bearer ${token}`;
        }
        const res = await fetch('/api/orders/check-first-buyer', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            phone: isPhoneValidForCheck ? addressState.phone : '',
            subtotal,
          }),
        });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          promo?: FirstBuyerPromoState;
        };
        if (!cancelled && data.promo) {
          setFirstBuyerPromo({
            active: Boolean(data.promo.active),
            discountAmount: Number(data.promo.discountAmount ?? 0),
            label: data.promo.label || 'Promo Order Pertama',
          });
        }
      } catch {
        // Ignore transient network failure
      }
    }, 400);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [addressState.phone, getIdToken, isPhoneValidForCheck, subtotal, user]);

  // Real-time COD anti-fiktif check (blacklist + configurable max COD amount)
  useEffect(() => {
    let cancelled = false;
    const phoneQuery = isPhoneValidForCheck ? addressState.phone.trim() : '';
    const timer = window.setTimeout(async () => {
      try {
        setCodCheckState((prev) => ({ ...prev, checking: true }));
        const headers: Record<string, string> = {};
        if (user) {
          const token = await getIdToken();
          if (token) headers.Authorization = `Bearer ${token}`;
        }
        const params = new URLSearchParams({
          total: String(Math.max(0, Math.round(grandTotal))),
        });
        if (phoneQuery) params.set('phone', phoneQuery);

        const res = await fetch(`/api/cod/check?${params.toString()}`, {
          headers,
          cache: 'no-store',
        });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          blocked?: boolean;
          maxAmount?: number;
        };
        if (!cancelled) {
          setCodCheckState({
            blocked: Boolean(data.blocked),
            maxAmount:
              typeof data.maxAmount === 'number' && data.maxAmount > 0
                ? Math.round(data.maxAmount)
                : COD_MAX_AMOUNT,
            checking: false,
          });
        }
      } catch {
        if (!cancelled) {
          setCodCheckState((prev) => ({ ...prev, checking: false }));
        }
      }
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [addressState.phone, getIdToken, grandTotal, isPhoneValidForCheck, user]);

  const handleApplyVoucher = async () => {
    const cleaned = normalizeVoucherCode(voucherInput);
    if (!cleaned) {
      setVoucherError('Masukkan kode voucher terlebih dahulu.');
      return;
    }
    setVoucherLoading(true);
    setVoucherError(null);
    try {
      const res = await fetch('/api/vouchers/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: cleaned,
          subtotal,
          deliveryFee: rawShippingFee,
        }),
      });
      const data = (await res.json()) as {
        valid?: boolean;
        code?: string;
        voucher?: { code?: string };
        discountAmount?: number;
        productDiscount?: number;
        shippingDiscount?: number;
        totalDiscount?: number;
        label?: string;
        error?: string;
      };
      const resolvedCode = data.code ?? data.voucher?.code;
      if (!res.ok || !data.valid || !resolvedCode) {
        setAppliedVoucher(null);
        const errText = data.error || 'Kode voucher tidak dapat digunakan.';
        setVoucherError(errText);
        showToast(errText, 'error');
        return;
      }
      setAppliedVoucher({
        code: resolvedCode,
        productDiscount: Number(data.productDiscount ?? 0),
        shippingDiscount: Number(data.shippingDiscount ?? 0),
        totalDiscount: Number(data.totalDiscount ?? data.discountAmount ?? 0),
        label: data.label ?? `Voucher ${resolvedCode}`,
      });
      setVoucherInput(resolvedCode);
      setVoucherError(null);
      showToast(`Voucher ${resolvedCode} berhasil dipakai!`, 'success');
    } catch {
      setVoucherError('Gagal memeriksa kode voucher. Coba lagi.');
      showToast('Gagal memeriksa kode voucher.', 'error');
    } finally {
      setVoucherLoading(false);
    }
  };

  const handleRemoveVoucher = () => {
    setAppliedVoucher(null);
    setVoucherError(null);
    setVoucherInput('');
    showToast('Voucher dihapus', 'info');
  };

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
        } else if (data.payment_status === 'EXPIRED' && !cancelled) {
          setPollingStatusText(
            'Waktu pembayaran QRIS habis. Pesanan dibatalkan otomatis & stok dikembalikan.'
          );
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
      showToast(
        field === 'amount'
          ? 'Nominal persis disalin ke clipboard'
          : 'Kode pesanan disalin',
        'success'
      );
      window.setTimeout(() => setCopiedField(null), 2200);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleDownloadQris = async () => {
    if (!checkoutResult?.payment || isDownloadingQris) return;
    const { qris_image_url, qris_string, total_amount, unique_code, expired_at } =
      checkoutResult.payment;
    if (!qris_image_url && !qris_string) return;

    const payableTotal =
      typeof total_amount === 'number' && total_amount > 0
        ? total_amount
        : checkoutResult.pricing.grand_total;

    setIsDownloadingQris(true);
    try {
      await generateAndDownloadQrisCard({
        qrisImageUrl: qris_image_url,
        qrisString: qris_string,
        orderCode: checkoutResult.order_code,
        grandTotal: payableTotal,
        uniqueCode: unique_code ?? null,
        expiredAt: expired_at,
      });
      showToast('Kartu QRIS Chescoffe berhasil disimpan!', 'success');
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal menyiapkan kartu QRIS. Silakan coba lagi.';
      showToast(msg, 'error');
    } finally {
      setIsDownloadingQris(false);
    }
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
    if (fulfillmentType === 'delivery') {
      if (trimmedAddress.length < 5) {
        nextErrors.address = 'Alamat lengkap wajib diisi minimal 5 karakter.';
      }
      if (trimmedLandmark.length < 3) {
        nextErrors.landmark =
          'Patokan / warna pagar wajib diisi agar kurir mudah menemukan rumah.';
      }
      if (!deliveryEval.canCheckout) {
        nextErrors.general =
          deliveryEval.blockingMessage ||
          'Titik pengantaran belum memenuhi syarat pengiriman zona.';
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setFormErrors(nextErrors);
      return;
    }

    setFormErrors({});
    setIsSubmitting(true);

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 22000);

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

      const orderedSnapshot = items.map((item) => ({
        product_name: item.product_name,
        quantity: item.quantity,
      }));

      const idempotencyKey = getOrCreateIdempotencyKey();
      const gateLat =
        typeof storeSettings.pickup_gate_lat === 'number'
          ? storeSettings.pickup_gate_lat
          : DEFAULT_PICKUP_GATE.lat;
      const gateLng =
        typeof storeSettings.pickup_gate_lng === 'number'
          ? storeSettings.pickup_gate_lng
          : DEFAULT_PICKUP_GATE.lng;

      const response = await fetch('/api/checkout', {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          idempotencyKey,
          expected_subtotal: subtotal,
          fulfillment_type: fulfillmentType,
          separate_ice: separateIce,
          voucher_code: appliedVoucher?.code ?? undefined,
          payment_method: effectivePaymentMethod,
          use_free_drink: Boolean(
            user && isEmailVerified && useFreeDrink && freeDrinksAvailable > 0
          ),
          items: items.map((item) => ({
            product_id: item.product_id,
            variant_id: item.variant_id,
            temperature: item.temperature,
            sugar_level: item.sugar_level,
            ...(item.ice_level ? { ice_level: item.ice_level } : {}),
            addon_ids: item.selected_addons.map((addon) => addon.id),
            addonIds: item.selected_addons.map((addon) => addon.id),
            quantity: item.quantity,
            note: item.note,
          })),
          customer: {
            name: trimmedName,
            phone: trimmedPhone,
            address_detail:
              fulfillmentType === 'pickup'
                ? storeSettings.pickup_gate_name || DEFAULT_PICKUP_GATE.name
                : trimmedAddress,
            landmark:
              fulfillmentType === 'pickup'
                ? 'Ambil di Gerbang Cluster'
                : trimmedLandmark,
            address_detail_structured:
              fulfillmentType === 'delivery'
                ? addressState.addressDetail
                : undefined,
          },
          location: {
            lat:
              fulfillmentType === 'pickup' ? gateLat : addressState.coords.lat,
            lng:
              fulfillmentType === 'pickup' ? gateLng : addressState.coords.lng,
          },
        }),
      });

      const rawText = await response.text();
      let parsedData:
        | (CheckoutApiResponse & { error?: string })
        | null = null;
      if (rawText) {
        try {
          parsedData = JSON.parse(rawText) as CheckoutApiResponse & {
            error?: string;
          };
        } catch {
          parsedData = null;
        }
      }

      if (!response.ok) {
        const serverMessage =
          parsedData && typeof parsedData.error === 'string' && parsedData.error.trim()
            ? parsedData.error.trim()
            : response.status >= 500
              ? 'Server mengalami gangguan sementara saat memproses pesanan. Silakan coba beberapa saat lagi.'
              : `Pesanan tidak dapat diproses (kode ${response.status}). Periksa kembali data pesanan Anda.`;
        setFormErrors({ general: serverMessage });
        return;
      }

      if (!parsedData || !parsedData.order_code) {
        setFormErrors({
          general:
            'Respons server tidak lengkap saat membuat pesanan. Coba periksa halaman Pesanan Saya atau ulangi beberapa saat lagi.',
        });
        return;
      }

      saveOrderHistoryEntry({
        orderCode: parsedData.order_code,
        createdAt: new Date().toISOString(),
        totalAmount: parsedData.pricing?.grand_total ?? grandTotal,
        itemSummary: buildOrderItemSummaryText(orderedSnapshot),
        paymentMethod: parsedData.payment_method,
        paymentStatus:
          parsedData.payment_method === 'qris' ? 'UNPAID' : 'COD_PENDING',
        status:
          parsedData.status ||
          (parsedData.payment_method === 'qris' ? 'BELUM_BAYAR' : 'PENDING_COD'),
      });
      saveLastReorderItems(items);
      const existingProfile = loadGuestProfileFromStorage();
      saveGuestProfileToStorage({
        name: trimmedName,
        phone: trimmedPhone,
        address:
          fulfillmentType === 'delivery'
            ? trimmedAddress
            : existingProfile?.address || '',
        landmark:
          fulfillmentType === 'delivery'
            ? trimmedLandmark
            : existingProfile?.landmark || '',
        addressDetail:
          fulfillmentType === 'delivery'
            ? addressState.addressDetail
            : existingProfile?.addressDetail,
        lat:
          fulfillmentType === 'delivery'
            ? addressState.coords.lat
            : (existingProfile?.lat ?? null),
        lng:
          fulfillmentType === 'delivery'
            ? addressState.coords.lng
            : (existingProfile?.lng ?? null),
      });
      window.dispatchEvent(new Event('chescoffe:order-history-updated'));

      clearCart();
      idempotencyStateRef.current = null;

      if (parsedData.payment_method === 'cod') {
        router.push(`/track/${encodeURIComponent(parsedData.order_code)}`);
        return;
      }

      setCheckoutResult(parsedData);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error) {
      const isTimeout =
        error instanceof DOMException && error.name === 'AbortError';
      const isNetworkFailure = error instanceof TypeError;
      setFormErrors({
        general:
          isTimeout || isNetworkFailure
            ? 'Jaringan terputus. Cek koneksi internet Anda lalu coba lagi.'
            : 'Gagal menghubungi layanan checkout. Silakan coba lagi sebentar.',
      });
    } finally {
      window.clearTimeout(timeoutId);
      setIsSubmitting(false);
    }
  };

  const exactPayAmount =
    checkoutResult?.payment?.total_amount &&
    checkoutResult.payment.total_amount > 0
      ? checkoutResult.payment.total_amount
      : (checkoutResult?.pricing.grand_total ?? 0);

  const savedCoords =
    typeof userProfile?.savedLat === 'number' &&
    typeof userProfile?.savedLng === 'number'
      ? { lat: userProfile.savedLat, lng: userProfile.savedLng }
      : null;

  return (
    <BuyerAppShell
      mode="subpage"
      title={checkoutResult ? 'Pembayaran QRIS' : 'Checkout Pesanan'}
      subtitle="Chescoffe"
      backHref={checkoutResult ? '/orders' : '/menu'}
      desktopWidth="wide"
      bottomPaddingClass="pb-28 lg:pb-12"
      rightAction={
        <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-medium text-[#003D29] bg-[#E6F2EE]/90 border border-[#003D29]/15 px-3 py-1.5 rounded-full">
          <ShieldCheck className="w-3.5 h-3.5" strokeWidth={1.75} />
          <span>Ongkir &amp; Harga Terverifikasi</span>
        </span>
      }
    >
      {checkoutResult && checkoutResult.payment ? (
        <div className="max-w-4xl mx-auto py-2 sm:py-4">
          <div className="mb-6">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#003D29]">
              Tagihan QRIS Siap Dibayar
            </p>
            <h1 className="mt-1.5 text-2xl sm:text-3xl font-semibold tracking-[-0.025em] text-[#0A1410]">
              Scan atau Download QRIS RBPay
            </h1>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
            {/* Left: QRIS Image + 2 Primary Action Buttons (Download QRIS & Salin Nominal Persis) */}
            <section className="md:col-span-7 bg-white border border-[#E5E7EB] rounded-2xl p-6 space-y-5 shadow-xs">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E5E7EB]">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-[#E6F2EE] text-[#003D29] flex items-center justify-center">
                    <QrCode className="w-4 h-4" strokeWidth={1.5} />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-[#0A1410]">
                      QRIS Otomatis (RBPay)
                    </h2>
                    <p className="font-mono tabular-nums text-[11px] text-[#4B5563]">
                      Ref: {checkoutResult.payment.reference}
                    </p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-[#E6F2EE] text-[#003D29]">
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
              <div className="flex flex-col items-center gap-3 p-5 bg-[#F5F7F6] border border-[#E5E7EB] rounded-2xl">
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
                  <div className="w-60 h-60 rounded-xl bg-white border border-[#E5E7EB] p-4 flex flex-col items-center justify-center gap-3">
                    <SkeletonBlock className="w-40 h-40 rounded-lg" />
                    <Loader2 className="w-4 h-4 text-[#003D29] animate-spin" strokeWidth={1.75} />
                  </div>
                )}

                <div className="text-center space-y-1">
                  <p className="text-xs text-[#4B5563]">Nominal Transfer Persis</p>
                  <p
                    data-testid="qris-exact-amount"
                    className="font-mono tabular-nums text-2xl font-bold text-[#0A1410]"
                  >
                    {formatRupiah(exactPayAmount)}
                  </p>
                </div>
              </div>

              {/* Highlighted Exact 3-Digit Verification Warning */}
              <div className="p-3.5 rounded-xl bg-[#E6F2EE] border border-[#003D29]/25 flex items-start gap-2.5 text-xs text-[#002B1D]">
                <AlertCircle
                  className="w-4 h-4 text-[#003D29] shrink-0 mt-0.5"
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

              {/* 2 Main Action Buttons: Simpan QRIS & Salin Nominal Persis */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <MotionButton
                  type="button"
                  onClick={() => void handleDownloadQris()}
                  disabled={
                    isDownloadingQris ||
                    (!checkoutResult.payment.qris_image_url &&
                      !checkoutResult.payment.qris_string)
                  }
                  data-testid="btn-save-qris-card"
                  className="h-12 px-4 rounded-xl bg-[#003D29] text-white text-sm font-semibold hover:bg-[#002B1D] transition-colors flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  {isDownloadingQris ? (
                    <>
                      <Loader2
                        className="w-4 h-4 animate-spin"
                        strokeWidth={1.75}
                      />
                      <span>Menyiapkan Kartu...</span>
                    </>
                  ) : (
                    <>
                      <Download className="w-4 h-4" strokeWidth={1.5} />
                      <span>Simpan QRIS</span>
                    </>
                  )}
                </MotionButton>

                <MotionButton
                  type="button"
                  onClick={() => handleCopyText(String(exactPayAmount), 'amount')}
                  className="h-12 px-4 rounded-xl bg-white border border-[#003D29] text-[#003D29] text-sm font-semibold hover:bg-[#E6F2EE] transition-colors flex items-center justify-center gap-2 cursor-pointer"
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
                  className="w-full h-11 rounded-xl bg-[#F5F7F6] border border-[#E5E7EB] text-xs font-medium text-[#0A1410] hover:border-[#003D29]/40 transition-colors flex items-center justify-center gap-2"
                >
                  <span>Buka Halaman Pembayaran RBPay</span>
                  <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.5} />
                </a>
              )}

              {/* Live 4-second Auto-Polling Status */}
              <div className="pt-3 border-t border-[#E5E7EB] flex items-center gap-2.5 text-xs text-[#4B5563]">
                {paymentConfirmed ? (
                  <CheckCircle2
                    className="w-4 h-4 text-[#003D29] shrink-0"
                    strokeWidth={1.5}
                  />
                ) : (
                  <Loader2
                    className="w-4 h-4 text-[#003D29] animate-spin shrink-0"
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
                  <h2 className="mt-1 font-mono tabular-nums text-xl font-semibold tracking-tight text-[#0A1410]">
                    {checkoutResult.order_code}
                  </h2>
                </div>

                <MotionButton
                  type="button"
                  onClick={() =>
                    handleCopyText(checkoutResult.order_code, 'order')
                  }
                  className="h-9 px-3 rounded-xl bg-[#F5F7F6] border border-[#E5E7EB] text-xs font-medium text-[#0A1410] hover:border-[#003D29]/40 transition-colors inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  {copiedField === 'order' ? (
                    <>
                      <Check
                        className="w-3.5 h-3.5 text-[#003D29]"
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
                  <span className="font-mono tabular-nums text-[#0A1410]">
                    {formatRupiah(checkoutResult.pricing.subtotal)}
                  </span>
                </div>

                {checkoutResult.pricing.member_discount_amount > 0 && (
                  <div className="flex justify-between text-[#003D29]">
                    <span>Diskon Member 10%</span>
                    <span className="font-mono tabular-nums font-medium">
                      -{formatRupiah(checkoutResult.pricing.member_discount_amount)}
                    </span>
                  </div>
                )}

                {(checkoutResult.pricing.free_drink_discount_amount ?? 0) > 0 && (
                  <div className="flex justify-between text-[#003D29]">
                    <span>Voucher Kopi Gratis</span>
                    <span className="font-mono tabular-nums font-medium">
                      -
                      {formatRupiah(
                        checkoutResult.pricing.free_drink_discount_amount ?? 0
                      )}
                    </span>
                  </div>
                )}

                {(checkoutResult.pricing.voucher_discount_amount ?? 0) > 0 && (
                  <div className="flex justify-between text-[#003D29]">
                    <span>
                      Voucher{' '}
                      {checkoutResult.voucher_code
                        ? checkoutResult.voucher_code
                        : ''}
                    </span>
                    <span className="font-mono tabular-nums font-medium">
                      -
                      {formatRupiah(
                        checkoutResult.pricing.voucher_discount_amount ?? 0
                      )}
                    </span>
                  </div>
                )}

                {(checkoutResult.pricing.first_buyer_promo_amount ?? 0) > 0 && (
                  <div className="flex justify-between text-[#003D29]">
                    <span>Promo Order Pertama</span>
                    <span className="font-mono tabular-nums font-medium">
                      -
                      {formatRupiah(
                        checkoutResult.pricing.first_buyer_promo_amount ?? 0
                      )}
                    </span>
                  </div>
                )}

                <div className="flex justify-between text-[#4B5563]">
                  <span>
                    {checkoutResult.fulfillment_type === 'pickup'
                      ? 'Pick-Up Gerbang Cluster'
                      : `Ongkos Kirim (${formatDistanceKm(checkoutResult.shipping.distance_km)})`}
                  </span>
                  <span className="font-mono tabular-nums text-[#0A1410]">
                    {formatRupiah(checkoutResult.pricing.delivery_fee)}
                  </span>
                </div>

                <div className="pt-3 border-t border-[#E5E7EB] flex justify-between items-baseline text-sm font-semibold text-[#0A1410]">
                  <span>Total Pesanan</span>
                  <span className="font-mono tabular-nums text-base">
                    {formatRupiah(checkoutResult.pricing.grand_total)}
                  </span>
                </div>
              </div>

              <div className="pt-2 space-y-2.5">
                <MotionLink
                  href={`/track/${encodeURIComponent(checkoutResult.order_code)}`}
                  className="w-full h-11 rounded-xl bg-[#003D29] text-white text-sm font-semibold hover:bg-[#002B1D] transition-colors flex items-center justify-center gap-2"
                >
                  <span>Pantau Status Pesanan</span>
                  <ArrowRight className="w-4 h-4" strokeWidth={1.5} />
                </MotionLink>

                <a
                  href={buildWhatsAppSaveTrackingLink(
                    typeof window !== 'undefined'
                      ? `${window.location.origin}/track/${encodeURIComponent(checkoutResult.order_code)}`
                      : `/track/${encodeURIComponent(checkoutResult.order_code)}`,
                    checkoutResult.order_code
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="save-tracking-wa-btn"
                  className="w-full h-11 rounded-xl bg-[#E6F2EE] border border-[#003D29]/25 text-xs font-semibold text-[#003D29] hover:bg-[#003D29] hover:text-white transition-colors flex items-center justify-center gap-2"
                >
                  <MessageCircle className="w-4 h-4" strokeWidth={1.5} />
                  <span>Simpan Link Tracking ke WA Saya</span>
                </a>

                <Link
                  href="/menu"
                  className="w-full h-11 rounded-xl bg-[#F5F7F6] border border-[#E5E7EB] text-xs font-medium text-[#0A1410] hover:border-[#003D29]/40 transition-colors flex items-center justify-center"
                >
                  Kembali ke Katalog Menu
                </Link>
              </div>
            </section>
          </div>
        </div>
      ) : !isHydrated ? (
        <div className="py-2">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-7 space-y-6">
              <SkeletonBlock className="h-64 rounded-2xl border border-[#E5E7EB]" />
              <SkeletonBlock className="h-80 rounded-2xl border border-[#E5E7EB]" />
            </div>
            <div className="lg:col-span-5">
              <SkeletonBlock className="h-96 rounded-2xl border border-[#E5E7EB]" />
            </div>
          </div>
        </div>
      ) : items.length === 0 ? (
        <div className="py-10 flex items-center justify-center">
          <div className="w-full max-w-md glass-card-list rounded-[24px] p-8 text-center">
            <div className="w-12 h-12 rounded-2xl bg-[#E6F2EE] text-[#003D29] flex items-center justify-center mx-auto">
              <ShoppingBag className="w-5 h-5" strokeWidth={1.5} />
            </div>
            <h1 className="mt-4 text-lg font-semibold tracking-[-0.02em] text-[#0A1410]">
              Keranjang masih kosong
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-[#4B5563]">
              Tambahkan kopi atau minuman pilihanmu terlebih dahulu sebelum
              melanjutkan ke halaman checkout.
            </p>
            <MotionLink
              href="/menu"
              className="mt-6 inline-flex items-center justify-center gap-2 h-11 px-5 rounded-full bg-[#003D29] text-white text-sm font-semibold hover:bg-[#002B1D] transition-colors"
            >
              <span>Jelajahi Menu Chescoffe</span>
              <ArrowRight className="w-4 h-4" strokeWidth={1.5} />
            </MotionLink>
          </div>
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          noValidate
          className="flex-1 flex flex-col"
        >
          <div className="w-full">
            {/* Compact Heading Note */}
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
              <Link
                href="/menu"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4B5563] hover:text-[#003D29] transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span>Tambah menu lain</span>
              </Link>

              <div className="flex items-center gap-2 text-xs text-[#4B5563]">
                <ShieldCheck
                  className="w-4 h-4 text-[#003D29] shrink-0"
                  strokeWidth={1.5}
                />
                <span>Harga &amp; ongkir terverifikasi otomatis di server</span>
              </div>
            </div>

            {/* Responsive 12-Column Checkout Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* LEFT COLUMN (7 cols): Free Shipping Bar + Segmented Control + AddressPicker + Zone/Pickup + Payment Method */}
              <div className="lg:col-span-7 space-y-6">
                {fulfillmentType === 'delivery' && (
                  <FreeShippingProgressBar
                    subtotal={subtotal}
                    threshold={ZONE_1_FREE_SHIPPING_MIN_SUBTOTAL}
                  />
                )}

                {/* Apple-Style Segmented Control: Antar ke Alamat vs Ambil di Gerbang */}
                <div
                  role="tablist"
                  aria-label="Metode pengambilan pesanan"
                  className="bg-white border border-[#E5E7EB] rounded-2xl p-1.5 grid grid-cols-2 gap-1.5 shadow-xs"
                >
                  {(
                    [
                      {
                        id: 'delivery' as const,
                        label: 'Antar ke Alamat',
                        sub: 'Kurir Langsung',
                        icon: Bike,
                      },
                      {
                        id: 'pickup' as const,
                        label: 'Ambil di Gerbang',
                        sub: 'Gratis Ongkir',
                        icon: Store,
                      },
                    ] as const
                  ).map((tab) => {
                    const isActive = fulfillmentType === tab.id;
                    const isTabDisabled = isPickupOnly && tab.id === 'delivery';
                    const Icon = tab.icon;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        disabled={isTabDisabled}
                        data-testid={`fulfillment-tab-${tab.id}`}
                        onClick={() => {
                          if (isTabDisabled) return;
                          setFulfillmentType(tab.id);
                          setFormErrors((prev) => ({
                            ...prev,
                            general: undefined,
                          }));
                        }}
                        className={`relative px-3.5 py-2.5 rounded-xl text-left transition-colors flex items-center gap-2.5 ${
                          isTabDisabled
                            ? 'opacity-45 cursor-not-allowed text-[#9CA3AF]'
                            : isActive
                              ? 'text-white cursor-pointer'
                              : 'text-[#4B5563] hover:text-[#0A1410] cursor-pointer'
                        }`}
                      >
                        {isActive && (
                          <motion.span
                            layoutId="checkoutFulfillmentTab"
                            transition={POPOVER_TRANSITION}
                            className="absolute inset-0 rounded-xl bg-[#003D29]"
                          />
                        )}
                        <span
                          className={`relative z-10 w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                            isActive
                              ? 'bg-white/15 text-white'
                              : 'bg-[#F5F7F6] text-[#003D29]'
                          }`}
                        >
                          <Icon className="w-4 h-4" strokeWidth={1.5} />
                        </span>
                        <span className="relative z-10 min-w-0">
                          <span className="block text-xs sm:text-[13px] font-semibold leading-tight truncate">
                            {tab.label}
                          </span>
                          <span
                            className={`block text-[10px] mt-0.5 ${
                              isActive ? 'text-[#E6F2EE]' : 'text-[#4B5563]'
                            }`}
                          >
                            {isTabDisabled ? 'Nonaktif' : tab.sub}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>

                {isPickupOnly && (
                  <div
                    role="status"
                    data-testid="checkout-pickup-only-notice"
                    className="rounded-2xl bg-amber-50/90 border border-amber-500/30 px-4 py-2.5 flex items-center gap-2.5 text-xs font-medium text-amber-950"
                  >
                    <CloudRain className="w-4 h-4 text-amber-700 shrink-0" strokeWidth={1.85} />
                    <span>
                      Hujan deras / kurir penuh — khusus Ambil Sendiri dulu ya
                    </span>
                  </div>
                )}

                <AddressPicker
                  fulfillmentType={fulfillmentType}
                  defaultName={userProfile?.displayName ?? user?.displayName ?? ''}
                  defaultPhone={userProfile?.phone ?? ''}
                  defaultAddress={userProfile?.address ?? ''}
                  defaultLandmark={userProfile?.landmark ?? ''}
                  defaultAddressDetail={userProfile?.addressDetail}
                  defaultCoords={savedCoords}
                  errors={formErrors}
                  onClearError={handleClearFieldError}
                  onChange={handleAddressChange}
                />

                {/* Smart Zone Delivery Card OR Pick-Up Gate Card */}
                {fulfillmentType === 'pickup' ? (
                  <section className="bg-white border border-[#003D29]/30 rounded-2xl p-5 sm:p-6 space-y-3.5 shadow-xs">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <div className="w-10 h-10 rounded-xl bg-[#E6F2EE] text-[#003D29] flex items-center justify-center shrink-0">
                          <MapPin className="w-5 h-5" strokeWidth={1.5} />
                        </div>
                        <div>
                          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#003D29]">
                            Titik Pick-Up Resmi
                          </p>
                          <h3 className="mt-0.5 text-sm sm:text-base font-semibold text-[#0A1410]">
                            {storeSettings.pickup_gate_name ||
                              DEFAULT_PICKUP_GATE.name}
                          </h3>
                          <p className="mt-1 text-xs text-[#4B5563] leading-relaxed">
                            Bebas ongkir Rp 0 · Semua ukuran (Cup, 250ml, 1 Liter)
                            tersedia · Pembayaran wajib QRIS.
                          </p>
                          <div
                            data-testid="checkout-eta-badge"
                            className="mt-2 inline-flex flex-wrap items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#E6F2EE] text-[#003D29] text-xs font-semibold font-mono tabular-nums"
                          >
                            <Clock className="w-3.5 h-3.5" strokeWidth={1.75} />
                            <span>{safeCheckoutEta.label}</span>
                            {queueDelayMinutes > 0 && (
                              <span className="text-[10px] font-sans font-semibold text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded">
                                Antrean ramai (+{queueDelayMinutes} mnt)
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <span className="font-mono tabular-nums text-xs font-semibold px-2.5 py-1 rounded-lg bg-[#E6F2EE] text-[#003D29] shrink-0">
                        Rp 0
                      </span>
                    </div>

                    {buildGoogleMapsNavigationLink(
                      storeSettings.pickup_gate_lat ?? DEFAULT_PICKUP_GATE.lat,
                      storeSettings.pickup_gate_lng ?? DEFAULT_PICKUP_GATE.lng
                    ) && (
                      <a
                        href={
                          buildGoogleMapsNavigationLink(
                            storeSettings.pickup_gate_lat ??
                              DEFAULT_PICKUP_GATE.lat,
                            storeSettings.pickup_gate_lng ??
                              DEFAULT_PICKUP_GATE.lng
                          ) ?? '#'
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#003D29] hover:text-[#002B1D] underline underline-offset-4"
                      >
                        <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.5} />
                        <span>Lihat Lokasi Gerbang di Google Maps</span>
                      </a>
                    )}
                  </section>
                ) : (
                  <section className="bg-white border border-[#E5E7EB] rounded-2xl p-5 sm:p-6 space-y-3.5 shadow-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#003D29]">
                          Aturan Zona Pengantaran
                        </p>
                        <p className="mt-0.5 text-xs sm:text-sm font-semibold text-[#0A1410]">
                          {addressState.isCalculating
                            ? 'Menghitung zona jarak rute...'
                            : deliveryEval.zoneLabel}
                        </p>
                      </div>
                      {!addressState.isCalculating && (
                        <span
                          data-testid="delivery-zone-fee"
                          className={`font-mono tabular-nums text-sm font-semibold ${
                            deliveryEval.inRange
                              ? 'text-[#003D29]'
                              : 'text-[#B91C1C]'
                          }`}
                        >
                          {deliveryEval.inRange
                            ? formatRupiah(deliveryEval.shippingFee)
                            : 'Di Luar Jangkauan'}
                        </span>
                      )}
                    </div>

                    {!addressState.isCalculating && deliveryEval.inRange && (
                      <div
                        data-testid="checkout-eta-badge"
                        className="rounded-xl bg-[#F5F7F6] border border-[#E5E7EB] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <span className="inline-flex items-center gap-1.5 font-semibold text-[#003D29]">
                          <Clock className="w-3.5 h-3.5" strokeWidth={1.75} />
                          <span className="font-mono tabular-nums">
                            {safeCheckoutEta.label}
                          </span>
                        </span>
                        <span className="text-[11px] text-[#4B5563]">
                          {queueDelayMinutes > 0
                            ? `Antrean ramai (+${queueDelayMinutes} mnt waktu racik)`
                            : 'Termasuk waktu racik barista'}
                        </span>
                      </div>
                    )}

                    {/* Auto Separate Ice Toggle (> 5 km with Cup item) */}
                    {!addressState.isCalculating &&
                      deliveryEval.separateIceEligible &&
                      deliveryEval.canCheckout && (
                        <div className="rounded-xl bg-[#F5F7F6] border border-[#E5E7EB] p-3.5 flex items-center justify-between gap-3">
                          <div className="flex items-start gap-2.5 min-w-0">
                            <Snowflake
                              className="w-4 h-4 text-[#003D29] shrink-0 mt-0.5"
                              strokeWidth={1.5}
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-[#0A1410]">
                                Pisah Es Batu (Gratis)
                              </p>
                              <p className="text-[11px] text-[#4B5563]">
                                Jarak &gt; 5 km — es batu dipisah otomatis agar
                                kopi tidak hambar saat sampai.
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={separateIce}
                            onClick={() =>
                              setSeparateIceOverride(!separateIce)
                            }
                            className={`relative w-11 h-6 rounded-full transition-colors shrink-0 cursor-pointer ${
                              separateIce ? 'bg-[#003D29]' : 'bg-[#D1D5DB]'
                            }`}
                          >
                            <span
                              className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                                separateIce
                                  ? 'translate-x-5.5'
                                  : 'translate-x-0.5'
                              }`}
                            />
                          </button>
                        </div>
                      )}

                    {/* Zone Blocking Message (Cup >8km, Zone 3 <100k, or >20km) */}
                    {!addressState.isCalculating &&
                      !deliveryEval.canCheckout &&
                      deliveryEval.blockingMessage && (
                        <div
                          role="alert"
                          data-testid="delivery-zone-blocker"
                          className="rounded-xl bg-[#FEF2F2] border border-[#B91C1C]/35 p-3.5 space-y-2.5"
                        >
                          <div className="flex items-start gap-2 text-xs text-[#B91C1C] font-medium">
                            <AlertCircle
                              className="w-4 h-4 shrink-0 mt-0.5"
                              strokeWidth={1.5}
                            />
                            <span>{deliveryEval.blockingMessage}</span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            <button
                              type="button"
                              onClick={() => setFulfillmentType('pickup')}
                              className="h-8 px-3 rounded-lg bg-[#003D29] text-white text-[11px] font-semibold hover:bg-[#002B1D] transition-colors cursor-pointer"
                            >
                              Pindah ke Ambil di Gerbang (Gratis)
                            </button>
                            <Link
                              href="/menu"
                              className="h-8 px-3 rounded-lg bg-white border border-[#E5E7EB] text-[11px] font-semibold text-[#0A1410] hover:border-[#003D29]/40 inline-flex items-center"
                            >
                              Ubah Menu di Katalog
                            </Link>
                          </div>
                        </div>
                      )}
                  </section>
                )}

                {/* Section 3: Metode Pembayaran (QRIS Otomatis vs COD Login-Only Anti-Fiktif) */}
                <section
                  aria-labelledby="section-payment-method"
                  className="bg-white border border-[#E5E7EB] rounded-2xl p-5 sm:p-6 space-y-4 shadow-xs"
                >
                  <div className="pb-3 border-b border-[#E5E7EB]">
                    <h2
                      id="section-payment-method"
                      className="text-base font-semibold tracking-[-0.02em] text-[#0A1410]"
                    >
                      {fulfillmentType === 'pickup'
                        ? '2. Metode Pembayaran'
                        : '3. Metode Pembayaran'}
                    </h2>
                    <p className="mt-0.5 text-xs text-[#4B5563]">
                      {fulfillmentType === 'pickup'
                        ? 'Pesanan Pick-Up Gerbang Cluster diproses otomatis setelah pembayaran QRIS terkonfirmasi.'
                        : 'Pilih pembayaran QRIS instan atau COD dengan konfirmasi WhatsApp.'}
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
                          ? 'border-[#003D29] bg-[#E6F2EE]/55 ring-1 ring-[#003D29]'
                          : 'border-[#E5E7EB] bg-white hover:border-[#003D29]/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="w-9 h-9 rounded-xl bg-[#003D29] text-white flex items-center justify-center">
                          <QrCode className="w-4 h-4" strokeWidth={1.5} />
                        </div>
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-lg bg-[#E6F2EE] text-[#003D29]">
                          Otomatis
                        </span>
                      </div>
                      <p className="mt-3 text-sm font-semibold text-[#0A1410]">
                        QRIS Otomatis (RBPay)
                      </p>
                      <p className="mt-1 text-xs text-[#4B5563] leading-relaxed">
                        Scan atau download gambar QRIS untuk DANA, GoPay, OVO,
                        ShopeePay &amp; m-Banking.
                      </p>
                    </button>

                    {/* Option 2: COD (Bayar di Tempat — Anti-Fiktif Bot WA & Max Cap) */}
                    <div
                      className={`p-4 rounded-2xl border transition-all ${
                        !isCodAllowedForFulfillment
                          ? 'border-[#E5E7EB] bg-[#F5F7F6] opacity-85'
                          : effectivePaymentMethod === 'cod'
                            ? 'border-[#003D29] bg-[#E6F2EE]/55 ring-1 ring-[#003D29]'
                            : 'border-[#E5E7EB] bg-white hover:border-[#003D29]/40'
                      }`}
                    >
                      <button
                        type="button"
                        disabled={!isCodAllowedForFulfillment}
                        onClick={() => setPaymentMethod('cod')}
                        data-testid="payment-option-cod"
                        className="w-full text-left disabled:cursor-not-allowed cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div
                            className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                              isCodAllowedForFulfillment
                                ? 'bg-[#003D29] text-white'
                                : codEligibility.reason === 'blocked'
                                  ? 'bg-[#FEF2F2] text-[#B91C1C]'
                                  : 'bg-[#E5E7EB] text-[#4B5563]'
                            }`}
                          >
                            {isCodAllowedForFulfillment ? (
                              <Banknote className="w-4 h-4" strokeWidth={1.5} />
                            ) : codEligibility.reason === 'blocked' ? (
                              <ShieldAlert className="w-4 h-4" strokeWidth={1.75} />
                            ) : (
                              <Lock className="w-4 h-4" strokeWidth={1.5} />
                            )}
                          </div>
                          <span className="font-mono tabular-nums text-[11px] font-medium px-2 py-0.5 rounded-lg bg-white border border-[#E5E7EB] text-[#4B5563]">
                            Maks. {formatRupiah(codEligibility.maxAmount)}
                          </span>
                        </div>
                        <p className="mt-3 text-sm font-semibold text-[#0A1410]">
                          COD (Bayar di Tempat)
                        </p>
                        <p
                          data-testid="cod-eligibility-message"
                          className={`mt-1 text-xs leading-relaxed ${
                            isCodAllowedForFulfillment
                              ? 'text-[#4B5563]'
                              : codEligibility.reason === 'blocked'
                                ? 'text-[#B91C1C] font-semibold'
                                : 'text-[#B45309] font-medium'
                          }`}
                        >
                          {fulfillmentType === 'pickup'
                            ? 'COD tidak tersedia untuk Pick-Up di Gerbang Cluster (Wajib QRIS).'
                            : codEligibility.message}
                        </p>
                      </button>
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
                        className="text-base font-semibold tracking-[-0.02em] text-[#0A1410]"
                      >
                        Ringkasan Pesanan
                      </h2>
                      <span className="font-mono tabular-nums text-xs text-[#4B5563]">
                        ({itemCount})
                      </span>
                    </div>

                    <Link
                      href="/menu"
                      className="text-xs font-medium text-[#003D29] hover:text-[#002B1D] transition-colors whitespace-nowrap"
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
                        <div className="relative w-14 h-14 rounded-xl overflow-hidden bg-[#F5F7F6] border border-[#E5E7EB]/60 shrink-0">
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
                            <p className="text-[13px] font-semibold text-[#0A1410] truncate">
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
                            <span className="font-mono tabular-nums text-xs font-semibold text-[#0A1410] whitespace-nowrap">
                              {formatRupiah(item.line_total)}
                            </span>

                            <div className="flex items-center h-8 rounded-lg border border-[#E5E7EB] bg-[#F5F7F6]">
                              <button
                                type="button"
                                onClick={() =>
                                  updateQuantity(
                                    item.cart_item_id,
                                    item.quantity - 1
                                  )
                                }
                                aria-label={`Kurangi ${item.product_name}`}
                                className="w-7 h-full flex items-center justify-center text-[#0A1410] hover:bg-white rounded-l-lg transition-colors cursor-pointer"
                              >
                                <Minus className="w-3 h-3" strokeWidth={1.5} />
                              </button>
                              <span className="w-6 text-center font-mono tabular-nums text-xs font-medium text-[#0A1410]">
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
                                className="w-7 h-full flex items-center justify-center text-[#0A1410] hover:bg-white rounded-r-lg transition-colors cursor-pointer"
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
                    <div className="px-5 sm:px-6 py-3.5 bg-[#E6F2EE] border-t border-[#003D29]/20 flex items-center justify-between gap-3">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <Gift
                          className="w-4 h-4 text-[#003D29] shrink-0 mt-0.5"
                          strokeWidth={1.5}
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#002B1D]">
                            Gunakan 1 Voucher Kopi Gratis
                          </p>
                          <p className="text-[11px] text-[#003D29]">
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
                          useFreeDrink ? 'bg-[#003D29]' : 'bg-[#D1D5DB]'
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
                          className="w-4 h-4 text-[#003D29] shrink-0 mt-0.5"
                          strokeWidth={1.5}
                        />
                        <p className="text-xs leading-relaxed text-[#0A1410]">
                          Login untuk hemat{' '}
                          <span className="font-mono tabular-nums font-semibold text-[#003D29] whitespace-nowrap">
                            {formatRupiah(potentialMemberSavings)}
                          </span>{' '}
                          (10%) + kumpulkan stempel kopi gratis.
                        </p>
                      </div>
                      <Link
                        href="/login?next=/checkout"
                        className="h-8 px-3 rounded-xl bg-white border border-[#003D29]/30 text-xs font-semibold text-[#003D29] hover:bg-[#E6F2EE] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <LogIn className="w-3.5 h-3.5" strokeWidth={1.5} />
                        <span>Masuk</span>
                      </Link>
                    </div>
                  )}

                  {/* First-Buyer Auto-Detection Badge */}
                  {firstBuyerPromo.active && firstBuyerPromo.discountAmount > 0 && (
                    <div
                      data-testid="first-buyer-badge"
                      className="px-5 sm:px-6 py-3 bg-[#E6F2EE] border-t border-[#003D29]/20 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Sparkles
                          className="w-4 h-4 text-[#003D29] shrink-0"
                          strokeWidth={1.5}
                        />
                        <span className="text-xs font-semibold text-[#002B1D] truncate">
                          Promo Order Pertama Aktif!
                        </span>
                      </div>
                      <span className="font-mono tabular-nums text-xs font-semibold text-[#003D29] shrink-0">
                        -{formatRupiah(firstBuyerPromo.discountAmount)}
                      </span>
                    </div>
                  )}

                  {/* Voucher Code Input Section */}
                  <div className="px-5 sm:px-6 py-4 border-t border-[#E5E7EB] space-y-2.5 bg-[#F5F7F6]/60">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="checkout-voucher-input"
                        className="text-xs font-semibold text-[#0A1410] inline-flex items-center gap-1.5"
                      >
                        <Ticket className="w-3.5 h-3.5 text-[#003D29]" strokeWidth={1.5} />
                        <span>Kode Voucher Promo</span>
                      </label>
                      {appliedVoucher && (
                        <button
                          type="button"
                          onClick={handleRemoveVoucher}
                          className="text-[11px] font-semibold text-[#B91C1C] hover:underline cursor-pointer"
                        >
                          Hapus
                        </button>
                      )}
                    </div>

                    {appliedVoucher ? (
                      <div
                        data-testid="applied-voucher-chip"
                        className="rounded-xl bg-[#E6F2EE] border border-[#003D29]/25 px-3 py-2 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="font-mono tabular-nums text-xs font-semibold text-[#003D29] truncate">
                            {appliedVoucher.code}
                          </p>
                          <p className="text-[11px] text-[#002B1D] truncate">
                            {appliedVoucher.label}
                          </p>
                        </div>
                        <span className="font-mono tabular-nums text-xs font-semibold text-[#003D29] shrink-0">
                          -{formatRupiah(appliedVoucher.totalDiscount)}
                        </span>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <input
                          id="checkout-voucher-input"
                          type="text"
                          value={voucherInput}
                          onChange={(e) => {
                            setVoucherInput(e.target.value.toUpperCase());
                            if (voucherError) setVoucherError(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleApplyVoucher();
                            }
                          }}
                          placeholder="Contoh: KOPIHEMAT"
                          maxLength={32}
                          className="flex-1 h-10 px-3 rounded-xl bg-white border border-[#E5E7EB] font-mono text-xs uppercase text-[#0A1410] placeholder:font-sans placeholder:normal-case placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#003D29]"
                        />
                        <button
                          type="button"
                          onClick={() => void handleApplyVoucher()}
                          disabled={voucherLoading}
                          data-testid="apply-voucher-btn"
                          className="h-10 px-4 rounded-xl bg-[#003D29] text-white text-xs font-semibold hover:bg-[#002B1D] disabled:opacity-55 transition-colors shrink-0 cursor-pointer"
                        >
                          {voucherLoading ? 'Cek...' : 'Pakai'}
                        </button>
                      </div>
                    )}

                    {voucherError && (
                      <p role="alert" className="text-[11px] text-[#B91C1C]">
                        {voucherError}
                      </p>
                    )}
                  </div>

                  {/* Pricing Breakdown */}
                  <div className="px-5 sm:px-6 py-5 border-t border-[#E5E7EB] space-y-2.5 text-xs">
                    <div className="flex justify-between text-[#4B5563]">
                      <span>Subtotal ({itemCount} item)</span>
                      <span className="font-mono tabular-nums text-[#0A1410] whitespace-nowrap">
                        {formatRupiah(subtotal)}
                      </span>
                    </div>

                    {isMember && discountAmount > 0 && (
                      <div className="flex justify-between text-[#003D29]">
                        <span>Diskon Member 10%</span>
                        <span className="font-mono tabular-nums font-medium whitespace-nowrap">
                          -{formatRupiah(discountAmount)}
                        </span>
                      </div>
                    )}

                    {freeDrinkDiscount > 0 && (
                      <div className="flex justify-between text-[#003D29]">
                        <span>Voucher 1 Kopi Gratis</span>
                        <span className="font-mono tabular-nums font-medium whitespace-nowrap">
                          -{formatRupiah(freeDrinkDiscount)}
                        </span>
                      </div>
                    )}

                    {appliedVoucher && appliedVoucher.productDiscount > 0 && (
                      <div className="flex justify-between text-[#003D29]">
                        <span>Voucher {appliedVoucher.code}</span>
                        <span className="font-mono tabular-nums font-medium whitespace-nowrap">
                          -{formatRupiah(appliedVoucher.productDiscount)}
                        </span>
                      </div>
                    )}

                    {firstBuyerPromo.active &&
                      firstBuyerPromo.discountAmount > 0 && (
                        <div className="flex justify-between text-[#003D29]">
                          <span>{firstBuyerPromo.label}</span>
                          <span className="font-mono tabular-nums font-medium whitespace-nowrap">
                            -{formatRupiah(firstBuyerPromo.discountAmount)}
                          </span>
                        </div>
                      )}

                    <div className="flex justify-between text-[#4B5563]">
                      <span>
                        {fulfillmentType === 'pickup' ? (
                          'Pick-Up Gerbang Cluster'
                        ) : (
                          <>
                            Ongkos Kirim{' '}
                            {deliveryEval.inRange && distanceKm > 0 ? (
                              <span className="font-mono tabular-nums">
                                ({formatDistanceKm(distanceKm)})
                              </span>
                            ) : null}
                          </>
                        )}
                      </span>
                      {fulfillmentType === 'delivery' &&
                      addressState.isCalculating ? (
                        <span className="text-[#4B5563]">Menghitung...</span>
                      ) : shippingInRange ? (
                        <span className="font-mono tabular-nums text-[#0A1410] whitespace-nowrap">
                          {appliedVoucher && appliedVoucher.shippingDiscount > 0 ? (
                            <>
                              <span className="line-through text-[#9CA3AF] mr-1.5">
                                {formatRupiah(rawShippingFee)}
                              </span>
                              <span>{formatRupiah(shippingFee)}</span>
                            </>
                          ) : (
                            formatRupiah(shippingFee)
                          )}
                        </span>
                      ) : (
                        <span className="font-medium text-[#B91C1C]">
                          Di Luar Jangkauan
                        </span>
                      )}
                    </div>

                    {separateIce && (
                      <div className="flex justify-between text-[#003D29]">
                        <span>Pisah Es Batu (&gt; 5 km)</span>
                        <span className="font-semibold">Gratis</span>
                      </div>
                    )}

                    <div className="pt-3.5 border-t border-[#E5E7EB] flex justify-between items-baseline">
                      <span className="text-sm font-semibold text-[#0A1410]">
                        Total Bayar
                      </span>
                      <span
                        data-testid="checkout-grand-total"
                        className="font-mono tabular-nums text-lg font-bold text-[#0A1410] whitespace-nowrap"
                      >
                        {formatRupiah(grandTotal)}
                      </span>
                    </div>

                    {formErrors.general && (
                      <div
                        role="alert"
                        className="mt-3 bg-[#F5F7F6] border border-[#B91C1C]/35 rounded-xl p-3 flex items-start gap-2 text-xs text-[#B91C1C]"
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
                        className="w-full h-12 rounded-xl bg-[#003D29] text-white text-sm font-semibold hover:bg-[#002B1D] transition-colors flex items-center justify-center gap-2 disabled:opacity-55 disabled:cursor-not-allowed cursor-pointer"
                      >
                        {isStoreClosed ? (
                          <>
                            <Clock className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                            <span>Kedai Sedang Tutup · Keranjangmu Tersimpan</span>
                          </>
                        ) : isSubmitting ? (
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
                        {isStoreClosed
                          ? 'Checkout otomatis terbuka kembali saat kedai buka.'
                          : effectivePaymentMethod === 'cod'
                            ? 'Siapkan uang tunai pas saat kurir Chescoffe tiba'
                            : 'Pembayaran QRIS otomatis diverifikasi oleh gateway RBPay'}
                      </p>
                    </div>
                  </div>
                </section>
              </aside>
            </div>
          </div>

          {/* Mobile Sticky Bottom Pay Bar (Apple Liquid Glass) */}
          <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 glass-light border-b-0 border-x-0 rounded-none px-4 py-3 pb-safe">
            <div className="max-w-lg mx-auto">
              <MotionButton
                type="submit"
                disableHoverScale
                disabled={!canPay}
                className="w-full h-12 rounded-full bg-[#003D29] text-white text-sm font-semibold hover:bg-[#002B1D] transition-colors flex items-center justify-center gap-2 disabled:opacity-55 disabled:cursor-not-allowed cursor-pointer shadow-[0_10px_24px_rgba(0,61,41,0.28)]"
              >
                {isStoreClosed ? (
                  <>
                    <Clock className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                    <span className="text-xs">Kedai Sedang Tutup · Keranjangmu Tersimpan</span>
                  </>
                ) : isSubmitting ? (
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

      <div className="hidden lg:block pt-8">
        <Footer storeSettings={storeSettings} />
      </div>
    </BuyerAppShell>
  );
}
