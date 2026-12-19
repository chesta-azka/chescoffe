import type { LatePaymentEvaluation } from '@/lib/order-hardening';
import type { OrderStatus } from '@/types';

export type QrisConfirmedOrderStatus =
  | 'MENUNGGU'
  | 'PERLU_CEK_ADMIN'
  | 'STOK_HABIS_REFUND';

/**
 * Resolves the authoritative order status once a QRIS payment is verified PAID.
 * On-time QRIS payments transition from BELUM_BAYAR -> MENUNGGU (entering Admin Queue),
 * while late payments after the 15m + 2m grace window preserve admin-review / refund states.
 */
export function resolveConfirmedQrisStatus(
  evaluation: Pick<LatePaymentEvaluation, 'nextStatus' | 'needsAdminReview'>
): QrisConfirmedOrderStatus {
  if (evaluation.nextStatus === 'PERLU_CEK_ADMIN') {
    return 'PERLU_CEK_ADMIN';
  }
  if (evaluation.nextStatus === 'STOK_HABIS_REFUND') {
    return 'STOK_HABIS_REFUND';
  }
  return 'MENUNGGU';
}

export function isOrderQrisPaymentPending(order: {
  status?: OrderStatus | string | null;
  payment_method?: string | null;
  payment_status?: string | null;
  paymentStatus?: string | null;
}): boolean {
  const statusUpper = String(order.status ?? '').toUpperCase();
  if (
    statusUpper === 'BELUM_BAYAR' ||
    statusUpper === 'MENUNGGU_PEMBAYARAN' ||
    statusUpper === 'PENDING_PAYMENT'
  ) {
    return true;
  }

  const method = String(order.payment_method ?? '').toLowerCase();
  const payStatus = String(
    order.payment_status ?? order.paymentStatus ?? ''
  ).toUpperCase();
  return (
    method === 'qris' &&
    payStatus === 'UNPAID' &&
    statusUpper !== 'EXPIRED' &&
    statusUpper !== 'DIBATALKAN' &&
    statusUpper !== 'CANCELLED'
  );
}

export function resolvePaymentExpiryEpochMs(
  expiredAtIso: unknown,
  fallbackNowMs: number = Date.now(),
  defaultTtlMs: number = 15 * 60 * 1000
): number {
  if (typeof expiredAtIso === 'number' && Number.isFinite(expiredAtIso) && expiredAtIso > 0) {
    return Math.round(expiredAtIso);
  }
  if (typeof expiredAtIso === 'string' && expiredAtIso.trim()) {
    const parsed = Date.parse(expiredAtIso);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return fallbackNowMs + defaultTtlMs;
}

export function isQrisWindowExpired(
  paymentExpiresAtMs: number | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (
    typeof paymentExpiresAtMs !== 'number' ||
    !Number.isFinite(paymentExpiresAtMs) ||
    paymentExpiresAtMs <= 0
  ) {
    return false;
  }
  return nowMs >= paymentExpiresAtMs;
}
