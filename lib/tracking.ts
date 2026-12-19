import type { OrderStatus } from '@/types';
import {
  calculateHaversineDistanceKm,
  isValidCoordinate,
  type Coordinates,
} from '@/lib/shipping';
import { toWhatsAppNumber } from '@/lib/admin-utils';
import { computeSafeEtaRange } from '@/lib/eta';

export const COURIER_THROTTLE_MS = 4000;
export const ORDER_CODE_REGEX = /^(CHES|CHS)-[A-Z0-9]{4,10}$/;
const ROAD_FACTOR = 1.3;
const AVERAGE_COURIER_SPEED_KMH = 24;

export interface TrackingStepDefinition {
  key:
    | 'MENUNGGU'
    | 'DITERIMA'
    | 'DIBUAT'
    | 'SIAP_ANTAR'
    | 'SIAP_DIAMBIL'
    | 'DITERIMA_KURIR'
    | 'KURIR_JALAN'
    | 'SELESAI';
  title: string;
  subtitle: string;
}

export const TRACKING_STEPS: readonly TrackingStepDefinition[] = [
  {
    key: 'MENUNGGU',
    title: 'Menunggu',
    subtitle: 'Menunggu pembayaran atau konfirmasi admin',
  },
  {
    key: 'DITERIMA',
    title: 'Pesanan Diterima',
    subtitle: 'Pesanan sudah dikonfirmasi kedai',
  },
  {
    key: 'DIBUAT',
    title: 'Sedang Dibuat',
    subtitle: 'Barista sedang meracik & mengemas kopimu',
  },
  {
    key: 'SIAP_ANTAR',
    title: 'Siap Diantar',
    subtitle: 'Minuman sudah dikemas & kurir Chescoffe bersiap mengambil',
  },
  {
    key: 'KURIR_JALAN',
    title: 'Kurir di Jalan',
    subtitle: 'Live GPS aktif menuju lokasimu',
  },
  {
    key: 'SELESAI',
    title: 'Selesai',
    subtitle: 'Pesanan telah sampai & diterima',
  },
] as const;

export const PICKUP_TRACKING_STEPS: readonly TrackingStepDefinition[] = [
  {
    key: 'MENUNGGU',
    title: 'Menunggu',
    subtitle: 'Menunggu pembayaran QRIS terkonfirmasi',
  },
  {
    key: 'DITERIMA',
    title: 'Pesanan Diterima',
    subtitle: 'Pesanan sudah dikonfirmasi kedai',
  },
  {
    key: 'DIBUAT',
    title: 'Sedang Dibuat',
    subtitle: 'Barista sedang meracik kopimu',
  },
  {
    key: 'SIAP_DIAMBIL',
    title: 'Siap Diambil',
    subtitle: 'Silakan menuju Gerbang Cluster & kabari kami lewat WA',
  },
  {
    key: 'SELESAI',
    title: 'Selesai',
    subtitle: 'Pesanan sudah diserahkan di Gerbang Cluster',
  },
] as const;

/**
 * Validates that an order code matches Chescoffe's strict format
 * before any Firestore lookup (anti-enumeration & input sanitization).
 */
export function isValidOrderCodeFormat(code: string | null | undefined): boolean {
  if (!code || typeof code !== 'string') return false;
  return ORDER_CODE_REGEX.test(code.trim().toUpperCase());
}

/**
 * Masks customer names to prevent PII exposure on public tracking URLs.
 * Example: "Budi Santoso" -> "Bu** Sa*****", "Ani" -> "An*", "Al" -> "A*".
 */
export function maskCustomerName(rawName: string | null | undefined): string {
  if (!rawName || typeof rawName !== 'string') return 'Pelanggan';
  const cleaned = rawName.trim().replace(/\s+/g, ' ');
  if (!cleaned) return 'Pelanggan';

  return cleaned
    .split(' ')
    .map((word) => {
      if (word.length <= 1) return '*';
      if (word.length === 2) return `${word[0]}*`;
      const visible = word.slice(0, 2);
      const hidden = '*'.repeat(Math.min(word.length - 2, 8));
      return `${visible}${hidden}`;
    })
    .join(' ');
}

/**
 * Rounds GPS coordinates to a fixed decimal precision (default 5 decimals ~1.1m)
 * to minimize unnecessary precision leakage in RTDB / public tracking.
 */
export function roundCoordinate(value: number, decimals = 5): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export interface SanitizedTrackingItem {
  product_name: string;
  variant_id?: string;
  variant_label?: string;
  temperature: string;
  sugar_level: string;
  ice_level?: string;
  selected_addons?: Array<{ id?: string; label: string; price_delta?: number }>;
  quantity: number;
  line_total: number;
}

/**
 * Builds a strictly PII-free payload for `public_tracking/{orderCode}`.
 * Explicitly omits customer phone, email, street address, and admin HPP/profit fields.
 */
export function buildPublicTrackingPayload(input: {
  order_code: string;
  customer_name: string;
  status: OrderStatus;
  fulfillment_type?: 'delivery' | 'pickup';
  separate_ice?: boolean;
  payment_method?: string;
  payment_status?: string | null;
  payment_reference?: string | null;
  payment_url?: string | null;
  qris_string?: string | null;
  qris_image_url?: string | null;
  payment_expires_at?: number | null;
  codExpiresAt?: number | null;
  delivery_lat?: number | null;
  delivery_lng?: number | null;
  distance_km?: number | null;
  travel_duration_seconds?: number | null;
  eta_min_minutes?: number | null;
  eta_max_minutes?: number | null;
  eta_label?: string | null;
  subtotal: number;
  member_discount_amount?: number;
  free_drink_discount_amount?: number;
  voucher_code?: string | null;
  voucher_discount_amount?: number;
  first_buyer_promo_amount?: number;
  delivery_fee?: number;
  grand_total: number;
  deliveryProofPhoto?: string | null;
  courierNote?: string | null;
  courierDelayMinutes?: number | null;
  courierNoteUpdatedAt?: number | null;
  arrivedAtGate?: boolean;
  courierArrivedAtGate?: boolean;
  courierArrivedAtGateAt?: number | null;
  items_summary: SanitizedTrackingItem[];
}): Record<string, unknown> {
  const isPickup = input.fulfillment_type === 'pickup';
  const lat =
    !isPickup &&
    typeof input.delivery_lat === 'number' &&
    isValidCoordinate(input.delivery_lat, input.delivery_lng ?? 0)
      ? roundCoordinate(input.delivery_lat, 5)
      : null;
  const lng =
    !isPickup &&
    typeof input.delivery_lng === 'number' &&
    isValidCoordinate(input.delivery_lat ?? 0, input.delivery_lng)
      ? roundCoordinate(input.delivery_lng, 5)
      : null;

  const safeDistanceKm =
    !isPickup &&
    typeof input.distance_km === 'number' &&
    Number.isFinite(input.distance_km)
      ? input.distance_km
      : null;

  const safeDurationSeconds =
    !isPickup &&
    typeof input.travel_duration_seconds === 'number' &&
    Number.isFinite(input.travel_duration_seconds) &&
    input.travel_duration_seconds > 0
      ? Math.round(input.travel_duration_seconds)
      : null;

  const computedEta = computeSafeEtaRange({
    fulfillmentType: isPickup ? 'pickup' : 'delivery',
    status: input.status,
    durationSeconds: safeDurationSeconds,
    distanceKm: safeDistanceKm,
    extraDelayMinutes:
      typeof input.courierDelayMinutes === 'number' &&
      Number.isFinite(input.courierDelayMinutes)
        ? input.courierDelayMinutes
        : 0,
  });

  const payload: Record<string, unknown> = {
    order_code: input.order_code,
    masked_customer_name: maskCustomerName(input.customer_name),
    status: input.status,
    fulfillment_type: isPickup ? 'pickup' : 'delivery',
    separate_ice: Boolean(input.separate_ice),
    delivery_lat: lat,
    delivery_lng: lng,
    distance_km: safeDistanceKm,
    travel_duration_seconds: safeDurationSeconds,
    eta_min_minutes:
      typeof input.eta_min_minutes === 'number' && Number.isFinite(input.eta_min_minutes)
        ? Math.round(input.eta_min_minutes)
        : computedEta.minMinutes,
    eta_max_minutes:
      typeof input.eta_max_minutes === 'number' && Number.isFinite(input.eta_max_minutes)
        ? Math.round(input.eta_max_minutes)
        : computedEta.maxMinutes,
    eta_label:
      typeof input.eta_label === 'string' && input.eta_label.trim()
        ? input.eta_label.trim().slice(0, 80)
        : computedEta.label,
    subtotal: Number(input.subtotal ?? 0),
    member_discount_amount: Number(input.member_discount_amount ?? 0),
    free_drink_discount_amount: Number(input.free_drink_discount_amount ?? 0),
    voucher_code:
      typeof input.voucher_code === 'string' && input.voucher_code.trim()
        ? input.voucher_code.trim()
        : null,
    voucher_discount_amount: Number(input.voucher_discount_amount ?? 0),
    first_buyer_promo_amount: Number(input.first_buyer_promo_amount ?? 0),
    delivery_fee: Number(input.delivery_fee ?? 0),
    grand_total: Number(input.grand_total ?? 0),
    items_summary: input.items_summary.map((item) => ({
      product_name: String(item.product_name ?? 'Menu Chescoffe').slice(0, 100),
      ...(item.variant_id ? { variant_id: String(item.variant_id).slice(0, 20) } : {}),
      ...(item.variant_label ? { variant_label: String(item.variant_label).slice(0, 60) } : {}),
      temperature: String(item.temperature ?? 'Ice').slice(0, 20),
      sugar_level: String(item.sugar_level ?? 'Normal Sugar').slice(0, 30),
      ...(item.ice_level ? { ice_level: String(item.ice_level).slice(0, 24) } : {}),
      selected_addons: Array.isArray(item.selected_addons)
        ? item.selected_addons.map((a) => ({
            label: String(a.label ?? '').slice(0, 60),
          }))
        : [],
      quantity: Number(item.quantity ?? 1),
      line_total: Number(item.line_total ?? 0),
    })),
  };

  if (typeof input.payment_method === 'string' && input.payment_method.trim()) {
    payload.payment_method = input.payment_method.trim();
  }
  if (typeof input.payment_status === 'string' && input.payment_status.trim()) {
    payload.payment_status = input.payment_status.trim();
  }
  const showQrisFields =
    input.payment_method === 'qris' &&
    (input.status === 'BELUM_BAYAR' || input.status === 'EXPIRED');
  if (showQrisFields) {
    if (
      typeof input.payment_reference === 'string' &&
      input.payment_reference.trim()
    ) {
      payload.payment_reference = input.payment_reference.trim();
    }
    if (typeof input.payment_url === 'string' && input.payment_url.trim()) {
      payload.payment_url = input.payment_url.trim();
    }
    if (typeof input.qris_string === 'string' && input.qris_string.trim()) {
      payload.qris_string = input.qris_string.trim();
    }
    if (
      typeof input.qris_image_url === 'string' &&
      input.qris_image_url.trim()
    ) {
      payload.qris_image_url = input.qris_image_url.trim();
    }
    if (
      typeof input.payment_expires_at === 'number' &&
      Number.isFinite(input.payment_expires_at)
    ) {
      payload.payment_expires_at = input.payment_expires_at;
    }
  }
  if (typeof input.deliveryProofPhoto === 'string' && input.deliveryProofPhoto.trim()) {
    payload.deliveryProofPhoto = input.deliveryProofPhoto.trim();
  }
  if (typeof input.courierNote === 'string' && input.courierNote.trim()) {
    payload.courierNote = input.courierNote.trim().slice(0, 120);
  }
  if (
    typeof input.courierDelayMinutes === 'number' &&
    Number.isFinite(input.courierDelayMinutes) &&
    input.courierDelayMinutes > 0
  ) {
    payload.courierDelayMinutes = Math.round(input.courierDelayMinutes);
  }
  if (
    typeof input.courierNoteUpdatedAt === 'number' &&
    Number.isFinite(input.courierNoteUpdatedAt)
  ) {
    payload.courierNoteUpdatedAt = input.courierNoteUpdatedAt;
  }
  if (
    typeof input.codExpiresAt === 'number' &&
    Number.isFinite(input.codExpiresAt)
  ) {
    payload.codExpiresAt = input.codExpiresAt;
  }
  if (input.courierArrivedAtGate === true || input.arrivedAtGate === true) {
    payload.courierArrivedAtGate = true;
    payload.arrivedAtGate = true;
  }
  if (
    typeof input.courierArrivedAtGateAt === 'number' &&
    Number.isFinite(input.courierArrivedAtGateAt)
  ) {
    payload.courierArrivedAtGateAt = input.courierArrivedAtGateAt;
  }

  return payload;
}

/**
 * Maps an OrderStatus string to the stepper index (delivery 0..5 or pickup 0..4).
 * Returns -2 for cancelled/expired/refunded orders.
 */
export function getTrackingStepIndex(
  status: OrderStatus | string,
  fulfillmentType: 'delivery' | 'pickup' = 'delivery'
): number {
  switch (status) {
    case 'BELUM_BAYAR':
    case 'PENDING_COD':
    case 'MENUNGGU':
    case 'MENUNGGU_PEMBAYARAN':
    case 'pending_payment':
    case 'PERLU_CEK_ADMIN':
      return 0;
    case 'CONFIRMED_COD':
    case 'DITERIMA':
    case 'PESANAN_MASUK':
    case 'confirmed':
      return 1;
    case 'DIBUAT':
    case 'LAGI_DIPACK':
    case 'SEDANG_DIRACIK':
    case 'brewing':
      return 2;
    case 'SIAP_ANTAR':
    case 'SIAP_DIAMBIL':
    case 'DITERIMA_KURIR':
    case 'ready_for_pickup':
      return 3;
    case 'KURIR_JALAN':
    case 'DIANTAR_KURIR':
    case 'on_delivery':
      return fulfillmentType === 'pickup' ? 3 : 4;
    case 'SELESAI':
    case 'completed':
      return fulfillmentType === 'pickup' ? 4 : 5;
    case 'DIBATALKAN':
    case 'CANCELLED':
    case 'cancelled':
    case 'EXPIRED':
    case 'STOK_HABIS_REFUND':
      return -2;
    default:
      return 0;
  }
}

export function isCourierOnTheWay(status: OrderStatus | string): boolean {
  return (
    status === 'KURIR_JALAN' ||
    status === 'DIANTAR_KURIR' ||
    status === 'on_delivery'
  );
}

/**
 * Determines whether a GPS update should be emitted to RTDB given the 4s throttle.
 */
export function shouldEmitLocationUpdate(
  lastEmitMs: number | null,
  nowMs: number,
  throttleMs: number = COURIER_THROTTLE_MS
): boolean {
  if (lastEmitMs === null) return true;
  return nowMs - lastEmitMs >= throttleMs;
}

/**
 * Estimates remaining road distance (km) from the courier's current GPS position
 * to the customer's delivery pin using Haversine * 1.3 road factor.
 */
export function calculateRemainingDistanceKm(
  courier: Coordinates,
  customer: Coordinates
): number {
  if (
    !isValidCoordinate(courier.lat, courier.lng) ||
    !isValidCoordinate(customer.lat, customer.lng)
  ) {
    return 0;
  }
  const straight = calculateHaversineDistanceKm(courier, customer);
  const roadEstimate = straight * ROAD_FACTOR;
  return Math.round(roadEstimate * 100) / 100;
}

/**
 * Estimates remaining delivery time in minutes for a local motorbike courier.
 */
export function estimateCourierEtaMinutes(distanceKm: number): number {
  if (!Number.isFinite(distanceKm) || distanceKm <= 0.15) {
    return 1;
  }
  const minutes = (distanceKm / AVERAGE_COURIER_SPEED_KMH) * 60;
  return Math.max(1, Math.round(minutes));
}

export function buildGoogleMapsNavigationLink(
  lat: number | null | undefined,
  lng: number | null | undefined
): string | null {
  if (
    typeof lat !== 'number' ||
    typeof lng !== 'number' ||
    !isValidCoordinate(lat, lng)
  ) {
    return null;
  }
  return `https://www.google.com/maps/dir/?api=1&destination=${lat.toFixed(6)},${lng.toFixed(6)}&travelmode=driving`;
}

export function buildAdminSupportWhatsAppLink(
  adminPhone: string,
  orderCode: string
): string {
  const waPhone = toWhatsAppNumber(adminPhone || '6281200000000');
  const message = `Halo Admin Chescoffe, saya ingin menanyakan status pesanan saya dengan kode ${orderCode}. Terima kasih.`;
  return `https://wa.me/${encodeURIComponent(waPhone)}?text=${encodeURIComponent(message)}`;
}

export function buildCourierPhoneHref(adminPhone: string): string {
  const waPhone = toWhatsAppNumber(adminPhone || '6281200000000');
  return `tel:+${waPhone}`;
}

export function buildPickupGateWhatsAppLink(
  adminPhone: string,
  orderCode: string
): string {
  const waPhone = toWhatsAppNumber(adminPhone || '6281200000000');
  const message = `Halo Chescoffe, saya sudah di depan Gerbang Cluster untuk mengambil pesanan #${orderCode}.`;
  return `https://wa.me/${encodeURIComponent(waPhone)}?text=${encodeURIComponent(message)}`;
}

export function buildWhatsAppSaveTrackingLink(
  trackingUrl: string,
  orderCode: string
): string {
  const cleanCode = orderCode.trim().toUpperCase();
  const message = `Simpan link tracking pesanan Chescoffe ${cleanCode}:\n${trackingUrl}`;
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

export function formatShortClock(epochMs: number | null | undefined): string {
  if (
    typeof epochMs !== 'number' ||
    !Number.isFinite(epochMs) ||
    epochMs <= 0
  ) {
    return '--:--:--';
  }
  const d = new Date(epochMs);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}
