import { timingSafeEqual } from 'node:crypto';
import {
  normalizeIndonesianPhone,
  toIndonesianPhoneVariants,
} from '@/lib/shipping';
import { sanitizeTextInput } from '@/lib/security';

export const DEFAULT_COD_MAX_AMOUNT = 75000;
export const COD_CONFIRMATION_WINDOW_MS = 15 * 60 * 1000;
export const MIN_COD_CONFIG_AMOUNT = 10000;
export const MAX_COD_CONFIG_AMOUNT = 1000000;

export function normalizeCodMaxAmount(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return DEFAULT_COD_MAX_AMOUNT;
  const rounded = Math.round(num);
  if (rounded < MIN_COD_CONFIG_AMOUNT || rounded > MAX_COD_CONFIG_AMOUNT) {
    return DEFAULT_COD_MAX_AMOUNT;
  }
  return rounded;
}

/**
 * Constant-time webhook secret check using crypto.timingSafeEqual.
 * Fails closed whenever either header or configured secret is empty.
 */
export function timingSafeCompareSecret(
  providedSecret: string | null | undefined,
  expectedSecret: string | null | undefined
): boolean {
  const provided = typeof providedSecret === 'string' ? providedSecret.trim() : '';
  const expected = typeof expectedSecret === 'string' ? expectedSecret.trim() : '';
  if (!provided || !expected) return false;

  const providedBuf = Buffer.from(provided, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return timingSafeEqual(providedBuf, expectedBuf);
}

/**
 * Checks whether an incoming WhatsApp sender phone matches the order's stored phone
 * across normalized 08... / 628... variants.
 */
export function isMatchingOrderPhone(
  orderPhone: string | null | undefined,
  incomingPhone: string | null | undefined
): boolean {
  if (!orderPhone || !incomingPhone) return false;
  const orderNormalized = normalizeIndonesianPhone(orderPhone);
  const incomingNormalized = normalizeIndonesianPhone(incomingPhone);
  if (!orderNormalized || !incomingNormalized) return false;
  if (orderNormalized === incomingNormalized) return true;

  const orderVariants = new Set(toIndonesianPhoneVariants(orderNormalized));
  const incomingVariants = toIndonesianPhoneVariants(incomingNormalized);
  return incomingVariants.some((v) => orderVariants.has(v));
}

export interface WaSummaryItemLike {
  product_name: string;
  variant_label?: string;
  temperature?: string;
  sugar_level?: string;
  ice_level?: string;
  quantity: number;
}

/**
 * Formats an order's line items into a concise plain-text summary for WhatsApp bot messages (zero emoji).
 */
export function formatItemsSummaryForWa(
  items: ReadonlyArray<WaSummaryItemLike>
): string {
  if (!Array.isArray(items) || items.length === 0) {
    return 'Pesanan Chescoffe';
  }
  const lines = items.slice(0, 8).map((item) => {
    const qty = Math.max(1, Math.round(Number(item.quantity ?? 1)));
    const name = sanitizeTextInput(item.product_name, 60) || 'Menu Chescoffe';
    const metaParts: string[] = [];
    if (item.variant_label) metaParts.push(sanitizeTextInput(item.variant_label, 24));
    if (item.temperature) metaParts.push(sanitizeTextInput(item.temperature, 16));
    if (item.sugar_level) metaParts.push(sanitizeTextInput(item.sugar_level, 24));
    if (item.ice_level) metaParts.push(sanitizeTextInput(item.ice_level, 24));
    const meta = metaParts.filter(Boolean).join(', ');
    return meta ? `${qty}x ${name} (${meta})` : `${qty}x ${name}`;
  });
  const extraCount = items.length - lines.length;
  const joined = lines.join('; ');
  return sanitizeTextInput(
    extraCount > 0 ? `${joined}; +${extraCount} menu lainnya` : joined,
    400
  );
}
