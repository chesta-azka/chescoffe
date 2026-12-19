import { isValidCoordinate } from '@/lib/shipping';
import {
  sanitizeAddressDetail,
  type AddressDetail,
} from '@/lib/address';

export const GUEST_PROFILE_STORAGE_KEY = 'chescoffe_guest_profile';
export const COD_MAX_AMOUNT = 75000;

export interface GuestProfile {
  name: string;
  phone: string;
  address: string;
  landmark: string;
  addressDetail?: AddressDetail;
  lat: number | null;
  lng: number | null;
}

export interface CodEligibilityResult {
  eligible: boolean;
  reason: 'ok' | 'blocked' | 'over_limit';
  maxAmount: number;
  message: string;
}

export interface FreeDrinkItemLike {
  unit_price: number;
  quantity: number;
  category?: string;
}

export function sanitizeGuestProfile(raw: unknown): GuestProfile | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  const name = typeof obj.name === 'string' ? obj.name.slice(0, 100) : '';
  const phone = typeof obj.phone === 'string' ? obj.phone.slice(0, 24) : '';
  const address = typeof obj.address === 'string' ? obj.address.slice(0, 240) : '';
  const landmark = typeof obj.landmark === 'string' ? obj.landmark.slice(0, 160) : '';
  const addressDetail =
    obj.addressDetail && typeof obj.addressDetail === 'object'
      ? sanitizeAddressDetail(obj.addressDetail)
      : undefined;

  const rawLat = typeof obj.lat === 'number' ? obj.lat : Number(obj.lat);
  const rawLng = typeof obj.lng === 'number' ? obj.lng : Number(obj.lng);
  const validPin =
    obj.lat !== null &&
    obj.lng !== null &&
    obj.lat !== undefined &&
    obj.lng !== undefined &&
    isValidCoordinate(rawLat, rawLng);

  return {
    name,
    phone,
    address,
    landmark,
    ...(addressDetail ? { addressDetail } : {}),
    lat: validPin ? rawLat : null,
    lng: validPin ? rawLng : null,
  };
}

export function loadGuestProfileFromStorage(
  storage: Pick<Storage, 'getItem'> | null | undefined = typeof window !== 'undefined'
    ? window.localStorage
    : null
): GuestProfile | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(GUEST_PROFILE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return sanitizeGuestProfile(parsed);
  } catch {
    return null;
  }
}

export function saveGuestProfileToStorage(
  profile: GuestProfile,
  storage: Pick<Storage, 'setItem'> | null | undefined = typeof window !== 'undefined'
    ? window.localStorage
    : null
): boolean {
  if (!storage) return false;
  const sanitized = sanitizeGuestProfile(profile);
  if (!sanitized) return false;
  try {
    storage.setItem(GUEST_PROFILE_STORAGE_KEY, JSON.stringify(sanitized));
    return true;
  } catch {
    return false;
  }
}

/**
 * Evaluates whether COD (Bayar di Tempat) is permitted under Chescoffe's Anti-Fiktif policy:
 * 1. Phone / user must NOT be in cod_blacklist (isBlocked === false).
 * 2. Grand total must be <= configurable COD max limit (default Rp 75.000).
 */
export function evaluateCodEligibility(params: {
  grandTotal: number;
  isBlocked?: boolean;
  maxAmount?: number;
}): CodEligibilityResult {
  const maxAmount =
    typeof params.maxAmount === 'number' &&
    Number.isFinite(params.maxAmount) &&
    params.maxAmount > 0
      ? Math.round(params.maxAmount)
      : COD_MAX_AMOUNT;

  if (params.isBlocked) {
    return {
      eligible: false,
      reason: 'blocked',
      maxAmount,
      message: 'Nomor ini wajib pembayaran di awal (QRIS).',
    };
  }
  if (!Number.isFinite(params.grandTotal) || params.grandTotal > maxAmount) {
    return {
      eligible: false,
      reason: 'over_limit',
      maxAmount,
      message: `Maksimal COD Rp ${maxAmount.toLocaleString('id-ID')}. Pesanan di atas batas wajib menggunakan QRIS.`,
    };
  }
  return {
    eligible: true,
    reason: 'ok',
    maxAmount,
    message: `Konfirmasi otomatis via WhatsApp dalam 15 menit (maks. Rp ${maxAmount.toLocaleString('id-ID')}).`,
  };
}

/**
 * Computes the discount for redeeming 1 Free Drink loyalty voucher.
 * Deducts 1 unit of the lowest-or-single eligible non-literan drink (or first item if all literan),
 * capped at the item's unit price and subtotal so it never exceeds total order value.
 */
export function calculateFreeDrinkDiscount(
  items: readonly FreeDrinkItemLike[],
  freeDrinksAvailable: number,
  useFreeDrink: boolean
): number {
  if (!useFreeDrink || !Number.isFinite(freeDrinksAvailable) || freeDrinksAvailable <= 0) {
    return 0;
  }
  if (!Array.isArray(items) || items.length === 0) return 0;

  const eligibleItems = items.filter(
    (item) =>
      Number.isFinite(item.unit_price) &&
      item.unit_price > 0 &&
      Number.isFinite(item.quantity) &&
      item.quantity > 0
  );
  if (eligibleItems.length === 0) return 0;

  const cupItems = eligibleItems.filter((item) => item.category !== 'Literan');
  const pool = cupItems.length > 0 ? cupItems : eligibleItems;

  // Give the customer the best single cup value among their chosen cups (up to 45k safety cap for literan fallback)
  const bestUnitPrice = Math.max(...pool.map((item) => item.unit_price));
  return cupItems.length > 0 ? Math.round(bestUnitPrice) : Math.min(Math.round(bestUnitPrice), 45000);
}
