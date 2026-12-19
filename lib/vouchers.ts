import type { StoreSettings, Voucher, VoucherType } from '@/types';

export const MIN_ANTI_BONCOS_ORDER_TOTAL = 1000;

export const DEFAULT_FIRST_BUYER_PROMO = {
  enabled: true,
  type: 'FIXED' as const,
  value: 5000,
  maxDiscount: 8000,
};

export const NON_COUNTING_ORDER_STATUSES: ReadonlySet<string> = new Set([
  'EXPIRED',
  'DIBATALKAN',
  'CANCELLED',
  'cancelled',
  'STOK_HABIS_REFUND',
]);

export function normalizeVoucherCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

export function isValidVoucherCodeFormat(code: string): boolean {
  return /^[A-Z0-9_-]{3,32}$/.test(code);
}

export function sanitizeVoucherPayload(
  raw: Record<string, unknown>,
  existingUsedCount = 0
):
  | { ok: true; voucher: Omit<Voucher, 'created_at' | 'updated_at'> }
  | { ok: false; error: string } {
  const code = normalizeVoucherCode(raw.code);
  if (!isValidVoucherCodeFormat(code)) {
    return {
      ok: false,
      error:
        'Kode voucher harus 3–32 karakter (huruf besar, angka, "-" atau "_").',
    };
  }

  const type = raw.type as VoucherType;
  if (type !== 'FIXED' && type !== 'PERCENT' && type !== 'FREE_ONGKIR') {
    return { ok: false, error: 'Tipe voucher tidak valid.' };
  }

  const value = Number(raw.value ?? 0);
  if (type === 'PERCENT') {
    if (!Number.isFinite(value) || value < 1 || value > 100) {
      return {
        ok: false,
        error: 'Persentase diskon harus antara 1% hingga 100%.',
      };
    }
  } else if (type === 'FIXED') {
    if (!Number.isFinite(value) || value < 1000 || value > 500000) {
      return {
        ok: false,
        error: 'Nominal potongan harus antara Rp 1.000 hingga Rp 500.000.',
      };
    }
  } else if (!Number.isFinite(value) || value < 0 || value > 100000) {
    return { ok: false, error: 'Nilai voucher ongkir tidak valid.' };
  }

  const rawMaxDiscount =
    raw.maxDiscount !== undefined &&
    raw.maxDiscount !== null &&
    raw.maxDiscount !== ''
      ? Number(raw.maxDiscount)
      : null;

  if (type === 'PERCENT' || type === 'FREE_ONGKIR') {
    if (
      rawMaxDiscount === null ||
      !Number.isFinite(rawMaxDiscount) ||
      rawMaxDiscount < 1000 ||
      rawMaxDiscount > 500000
    ) {
      return {
        ok: false,
        error:
          'Batas maksimal diskon (maxDiscount) wajib diisi (min. Rp 1.000) untuk voucher persen / gratis ongkir agar anti-boncos.',
      };
    }
  }

  const minOrder = Math.max(0, Math.round(Number(raw.minOrder ?? 0) || 0));
  if (!Number.isFinite(minOrder) || minOrder > 5000000) {
    return { ok: false, error: 'Minimal belanja tidak valid.' };
  }

  const quota = Math.round(Number(raw.quota ?? 0));
  if (!Number.isFinite(quota) || quota < 1 || quota > 1000000) {
    return { ok: false, error: 'Kuota voucher minimal 1 pemakaian.' };
  }

  let expiresAt: string | null = null;
  if (typeof raw.expiresAt === 'string' && raw.expiresAt.trim()) {
    const parsedMs = Date.parse(raw.expiresAt.trim());
    if (!Number.isFinite(parsedMs)) {
      return { ok: false, error: 'Format tanggal kedaluwarsa tidak valid.' };
    }
    expiresAt = new Date(parsedMs).toISOString();
  }

  const isActive = typeof raw.isActive === 'boolean' ? raw.isActive : true;

  return {
    ok: true,
    voucher: {
      code,
      type,
      value: Math.round(value),
      maxDiscount: rawMaxDiscount !== null ? Math.round(rawMaxDiscount) : null,
      minOrder,
      quota,
      usedCount: Math.max(0, Math.round(existingUsedCount)),
      expiresAt,
      isActive,
    },
  };
}

export interface VoucherEvaluationResult {
  valid: boolean;
  code: string;
  productDiscount: number;
  shippingDiscount: number;
  totalDiscount: number;
  label: string;
  error?: string;
}

export function evaluateVoucherDiscount(params: {
  voucher: Voucher | null | undefined;
  subtotal: number;
  deliveryFee: number;
  nowMs?: number;
}): VoucherEvaluationResult {
  const code = params.voucher?.code ?? '';
  const nowMs = params.nowMs ?? Date.now();
  const subtotal = Math.max(0, Math.round(params.subtotal || 0));
  const deliveryFee = Math.max(0, Math.round(params.deliveryFee || 0));

  if (!params.voucher) {
    return {
      valid: false,
      code,
      productDiscount: 0,
      shippingDiscount: 0,
      totalDiscount: 0,
      label: '',
      error: 'Kode voucher tidak ditemukan.',
    };
  }

  const v = params.voucher;
  if (!v.isActive) {
    return {
      valid: false,
      code: v.code,
      productDiscount: 0,
      shippingDiscount: 0,
      totalDiscount: 0,
      label: '',
      error: `Voucher ${v.code} sedang tidak aktif.`,
    };
  }

  if (v.expiresAt) {
    const expMs = Date.parse(v.expiresAt);
    if (Number.isFinite(expMs) && nowMs > expMs) {
      return {
        valid: false,
        code: v.code,
        productDiscount: 0,
        shippingDiscount: 0,
        totalDiscount: 0,
        label: '',
        error: `Masa berlaku voucher ${v.code} sudah habis.`,
      };
    }
  }

  if (v.usedCount >= v.quota) {
    return {
      valid: false,
      code: v.code,
      productDiscount: 0,
      shippingDiscount: 0,
      totalDiscount: 0,
      label: '',
      error: `Kuota voucher ${v.code} sudah habis terpakai.`,
    };
  }

  if (subtotal < v.minOrder) {
    return {
      valid: false,
      code: v.code,
      productDiscount: 0,
      shippingDiscount: 0,
      totalDiscount: 0,
      label: '',
      error: `Minimal belanja Rp ${v.minOrder.toLocaleString('id-ID')} untuk memakai voucher ${v.code}.`,
    };
  }

  if (v.type === 'FIXED') {
    const productDiscount = Math.min(Math.max(0, Math.round(v.value)), subtotal);
    return {
      valid: true,
      code: v.code,
      productDiscount,
      shippingDiscount: 0,
      totalDiscount: productDiscount,
      label: `Voucher ${v.code} (Potongan Rp ${productDiscount.toLocaleString('id-ID')})`,
    };
  }

  if (v.type === 'PERCENT') {
    const rawDiscount = Math.round((subtotal * Math.max(0, v.value)) / 100);
    const cap =
      typeof v.maxDiscount === 'number' && v.maxDiscount > 0
        ? Math.round(v.maxDiscount)
        : rawDiscount;
    const productDiscount = Math.min(rawDiscount, cap, subtotal);
    return {
      valid: true,
      code: v.code,
      productDiscount,
      shippingDiscount: 0,
      totalDiscount: productDiscount,
      label: `Voucher ${v.code} (Diskon ${v.value}%)`,
    };
  }

  // FREE_ONGKIR
  if (deliveryFee <= 0) {
    return {
      valid: false,
      code: v.code,
      productDiscount: 0,
      shippingDiscount: 0,
      totalDiscount: 0,
      label: '',
      error: 'Ongkos kirim pesanan ini sudah Rp 0 (gratis ongkir).',
    };
  }

  const maxShippingCap =
    typeof v.maxDiscount === 'number' && v.maxDiscount > 0
      ? Math.round(v.maxDiscount)
      : deliveryFee;
  const shippingDiscount = Math.min(deliveryFee, maxShippingCap);

  return {
    valid: true,
    code: v.code,
    productDiscount: 0,
    shippingDiscount,
    totalDiscount: shippingDiscount,
    label: `Voucher ${v.code} (Subsidi Ongkir)`,
  };
}

export function evaluateFirstBuyerPromo(params: {
  settings?: Partial<StoreSettings> | null;
  isFirstBuyer: boolean;
  subtotal: number;
}): { active: boolean; discountAmount: number; label: string } {
  const enabled =
    typeof params.settings?.first_buyer_promo_enabled === 'boolean'
      ? params.settings.first_buyer_promo_enabled
      : DEFAULT_FIRST_BUYER_PROMO.enabled;

  if (!enabled || !params.isFirstBuyer) {
    return { active: false, discountAmount: 0, label: '' };
  }

  const subtotal = Math.max(0, Math.round(params.subtotal || 0));
  if (subtotal <= 0) {
    return { active: false, discountAmount: 0, label: '' };
  }

  const promoType =
    params.settings?.first_buyer_promo_type === 'PERCENT' ? 'PERCENT' : 'FIXED';
  const promoValue =
    typeof params.settings?.first_buyer_promo_value === 'number' &&
    Number.isFinite(params.settings.first_buyer_promo_value) &&
    params.settings.first_buyer_promo_value > 0
      ? Math.round(params.settings.first_buyer_promo_value)
      : DEFAULT_FIRST_BUYER_PROMO.value;
  const promoMax =
    typeof params.settings?.first_buyer_promo_max_discount === 'number' &&
    Number.isFinite(params.settings.first_buyer_promo_max_discount) &&
    params.settings.first_buyer_promo_max_discount > 0
      ? Math.round(params.settings.first_buyer_promo_max_discount)
      : DEFAULT_FIRST_BUYER_PROMO.maxDiscount;

  let discount =
    promoType === 'PERCENT'
      ? Math.min(Math.round((subtotal * promoValue) / 100), promoMax)
      : Math.min(promoValue, promoMax);
  discount = Math.min(discount, subtotal);

  if (discount <= 0) {
    return { active: false, discountAmount: 0, label: '' };
  }

  return {
    active: true,
    discountAmount: discount,
    label:
      promoType === 'PERCENT'
        ? `Promo Order Pertama (${promoValue}%)`
        : 'Promo Order Pertama',
  };
}

export interface AntiBoncosOrderTotals {
  effectiveDeliveryFee: number;
  grandTotal: number;
  totalSubsidy: number;
}

/**
 * Computes safe final payable total with anti-boncos floor (min Rp 1.000
 * whenever discounts reduce the order) and total promo subsidy snapshot.
 */
export function calculateAntiBoncosOrderTotals(params: {
  subtotal: number;
  deliveryFee: number;
  freeShippingThresholdSubsidy?: number;
  memberDiscountAmount?: number;
  freeDrinkDiscountAmount?: number;
  voucherProductDiscount?: number;
  voucherShippingDiscount?: number;
  firstBuyerDiscountAmount?: number;
}): AntiBoncosOrderTotals {
  const subtotal = Math.max(0, Math.round(params.subtotal || 0));
  const deliveryFee = Math.max(0, Math.round(params.deliveryFee || 0));
  const freeShippingThresholdSubsidy = Math.max(
    0,
    Math.round(params.freeShippingThresholdSubsidy || 0)
  );
  const memberDiscountAmount = Math.max(
    0,
    Math.round(params.memberDiscountAmount || 0)
  );
  const freeDrinkDiscountAmount = Math.max(
    0,
    Math.round(params.freeDrinkDiscountAmount || 0)
  );
  const voucherProductDiscount = Math.max(
    0,
    Math.round(params.voucherProductDiscount || 0)
  );
  const voucherShippingDiscount = Math.min(
    deliveryFee,
    Math.max(0, Math.round(params.voucherShippingDiscount || 0))
  );
  const firstBuyerDiscountAmount = Math.max(
    0,
    Math.round(params.firstBuyerDiscountAmount || 0)
  );

  const effectiveDeliveryFee = Math.max(0, deliveryFee - voucherShippingDiscount);
  const productDiscountTotal =
    memberDiscountAmount +
    freeDrinkDiscountAmount +
    voucherProductDiscount +
    firstBuyerDiscountAmount;

  const discountedProductSubtotal = Math.max(0, subtotal - productDiscountTotal);
  const rawGrandTotal = discountedProductSubtotal + effectiveDeliveryFee;

  const hasAnyPromoOrDiscount =
    productDiscountTotal > 0 || voucherShippingDiscount > 0;
  const grandTotal =
    subtotal + deliveryFee >= MIN_ANTI_BONCOS_ORDER_TOTAL && hasAnyPromoOrDiscount
      ? Math.max(MIN_ANTI_BONCOS_ORDER_TOTAL, rawGrandTotal)
      : Math.max(0, rawGrandTotal);

  const appliedProductSavings = Math.max(
    0,
    subtotal - Math.max(0, grandTotal - effectiveDeliveryFee)
  );
  const nonMemberPromoSavings = Math.min(
    appliedProductSavings,
    voucherProductDiscount + firstBuyerDiscountAmount
  );

  const totalSubsidy =
    nonMemberPromoSavings +
    voucherShippingDiscount +
    freeShippingThresholdSubsidy;

  return {
    effectiveDeliveryFee,
    grandTotal,
    totalSubsidy,
  };
}
