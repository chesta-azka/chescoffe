export const DEFAULT_PRODUCT_STOCK = 50;
export const MAX_PRODUCT_STOCK = 10000;
export const STOCK_LOCK_MS = 15 * 60 * 1000;
export const LATE_PAYMENT_GRACE_MS = 2 * 60 * 1000;

export const AWAITING_PAYMENT_STATUSES: ReadonlySet<string> = new Set([
  'BELUM_BAYAR',
  'MENUNGGU',
  'MENUNGGU_PEMBAYARAN',
  'pending_payment',
  'EXPIRED',
]);

export function isValidIdempotencyKey(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  return /^[a-zA-Z0-9_-]{8,128}$/.test(trimmed);
}

export function getEffectiveStock(
  product:
    | {
        stock?: unknown;
        is_available?: unknown;
      }
    | null
    | undefined
): number {
  if (!product) return 0;
  if (typeof product.stock === 'number' && Number.isFinite(product.stock)) {
    return Math.max(0, Math.floor(product.stock));
  }
  return product.is_available === false ? 0 : DEFAULT_PRODUCT_STOCK;
}

export function aggregateProductQuantities(
  items: ReadonlyArray<{ product_id: string; quantity: number }>
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) {
    if (!item || typeof item.product_id !== 'string' || !item.product_id.trim()) {
      continue;
    }
    const qty = Math.max(1, Math.min(50, Math.floor(Number(item.quantity) || 1)));
    counts.set(item.product_id, (counts.get(item.product_id) ?? 0) + qty);
  }
  return counts;
}

export function detectCheckoutPriceMismatch(
  expectedSubtotal: unknown,
  serverSubtotal: number
): boolean {
  if (
    typeof expectedSubtotal !== 'number' ||
    !Number.isFinite(expectedSubtotal) ||
    expectedSubtotal <= 0
  ) {
    return false;
  }
  return Math.round(expectedSubtotal) !== Math.round(serverSubtotal);
}

export interface LatePaymentEvaluation {
  shouldUpdate: boolean;
  nextStatus: 'DITERIMA' | 'PERLU_CEK_ADMIN' | 'STOK_HABIS_REFUND';
  needsAdminReview: boolean;
}

export function evaluateWebhookLatePayment(params: {
  currentStatus: string;
  stockLockedUntilMs?: number | null;
  nowMs: number;
  allItemsInStock: boolean;
}): LatePaymentEvaluation {
  if (!AWAITING_PAYMENT_STATUSES.has(params.currentStatus)) {
    return {
      shouldUpdate: false,
      nextStatus: 'DITERIMA',
      needsAdminReview: false,
    };
  }

  const hasValidLockDeadline =
    typeof params.stockLockedUntilMs === 'number' &&
    Number.isFinite(params.stockLockedUntilMs) &&
    params.stockLockedUntilMs > 0;

  const isExpired =
    params.currentStatus === 'EXPIRED' ||
    (hasValidLockDeadline &&
      params.nowMs > (params.stockLockedUntilMs as number) + LATE_PAYMENT_GRACE_MS);

  if (!isExpired) {
    return {
      shouldUpdate: true,
      nextStatus: 'DITERIMA',
      needsAdminReview: false,
    };
  }

  if (params.allItemsInStock) {
    return {
      shouldUpdate: true,
      nextStatus: 'PERLU_CEK_ADMIN',
      needsAdminReview: true,
    };
  }

  return {
    shouldUpdate: true,
    nextStatus: 'STOK_HABIS_REFUND',
    needsAdminReview: true,
  };
}

export function canClaimWelcomeBonus(params: {
  isEmailVerified: boolean;
  welcomeBonusClaimed?: boolean;
  phoneValid: boolean;
}): { ok: true } | { ok: false; error: string } {
  if (!params.isEmailVerified) {
    return {
      ok: false,
      error: 'Verifikasi email akun Anda terlebih dahulu sebelum klaim stempel gratis.',
    };
  }
  if (params.welcomeBonusClaimed === true) {
    return {
      ok: false,
      error: 'Akun ini sudah pernah mengklaim bonus stempel awal.',
    };
  }
  if (!params.phoneValid) {
    return {
      ok: false,
      error: 'Masukkan nomor WhatsApp Indonesia yang valid (diawali 08... atau 628...).',
    };
  }
  return { ok: true };
}
