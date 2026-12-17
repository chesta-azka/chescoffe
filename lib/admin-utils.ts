import type { OrderStatus } from '@/types';
import { normalizeIndonesianPhone } from '@/lib/shipping';

export interface AdminOrderItem {
  product_id: string;
  product_name: string;
  temperature: string;
  sugar_level: string;
  selected_addons?: Array<{ id: string; label: string; price_delta?: number }>;
  note?: string;
  quantity: number;
  unit_price: number;
  line_total: number;
}

export interface AdminOrderRecord {
  id: string;
  order_code: string;
  user_id?: string | null;
  customer_uid: string;
  customer_name: string;
  customer_phone: string;
  customer_email?: string | null;
  is_member: boolean;
  fulfillment_type: 'pickup' | 'delivery';
  delivery_address: string;
  delivery_landmark?: string;
  delivery_lat?: number | null;
  delivery_lng?: number | null;
  distance_km?: number | null;
  item_count: number;
  subtotal: number;
  member_discount_rate: number;
  member_discount_amount: number;
  used_free_drink?: boolean;
  free_drink_discount_amount?: number;
  delivery_fee: number;
  grand_total: number;
  status: OrderStatus;
  payment_method: string;
  deliveryProofPhoto?: string | null;
  loyalty_stamp_awarded?: boolean;
  items_summary: AdminOrderItem[];
  created_at_ms: number;
  updated_at_ms: number;
}

export interface TodayAdminSummary {
  totalIncomingOrders: number;
  totalRevenueToday: number;
  onDeliveryCount: number;
  pendingPackCount: number;
}

export interface OrderStatusMeta {
  label: string;
  textClass: string;
  bgClass: string;
  borderClass: string;
  dotClass: string;
}

export type StandardOrderStatus =
  | 'MENUNGGU'
  | 'DITERIMA'
  | 'DIBUAT'
  | 'DITERIMA_KURIR'
  | 'KURIR_JALAN'
  | 'SELESAI';

export const STANDARD_ORDER_STATUS_FLOW: readonly StandardOrderStatus[] = [
  'MENUNGGU',
  'DITERIMA',
  'DIBUAT',
  'DITERIMA_KURIR',
  'KURIR_JALAN',
  'SELESAI',
] as const;

export interface NextStatusAction {
  nextStatus: StandardOrderStatus;
  label: string;
}

export function normalizeToStandardStatus(
  status: OrderStatus | string
): StandardOrderStatus | 'DIBATALKAN' {
  switch (status) {
    case 'MENUNGGU':
    case 'MENUNGGU_PEMBAYARAN':
    case 'pending_payment':
      return 'MENUNGGU';
    case 'DITERIMA':
    case 'PESANAN_MASUK':
    case 'confirmed':
      return 'DITERIMA';
    case 'DIBUAT':
    case 'LAGI_DIPACK':
    case 'SEDANG_DIRACIK':
    case 'brewing':
      return 'DIBUAT';
    case 'DITERIMA_KURIR':
    case 'ready_for_pickup':
      return 'DITERIMA_KURIR';
    case 'KURIR_JALAN':
    case 'DIANTAR_KURIR':
    case 'on_delivery':
      return 'KURIR_JALAN';
    case 'SELESAI':
    case 'completed':
      return 'SELESAI';
    case 'DIBATALKAN':
    case 'cancelled':
      return 'DIBATALKAN';
    default:
      return 'MENUNGGU';
  }
}

export function getNextOrderStatusAction(
  status: OrderStatus | string
): NextStatusAction | null {
  const normalized = normalizeToStandardStatus(status);
  switch (normalized) {
    case 'MENUNGGU':
      return { nextStatus: 'DITERIMA', label: 'Terima Pesanan' };
    case 'DITERIMA':
      return { nextStatus: 'DIBUAT', label: 'Mulai Buat Kopi' };
    case 'DIBUAT':
      return { nextStatus: 'DITERIMA_KURIR', label: 'Serahkan ke Kurir' };
    case 'DITERIMA_KURIR':
      return { nextStatus: 'KURIR_JALAN', label: 'Kurir Jalan' };
    case 'KURIR_JALAN':
      return { nextStatus: 'SELESAI', label: 'Tandai Selesai' };
    default:
      return null;
  }
}

const PAID_OR_ACTIVE_STATUSES: ReadonlySet<string> = new Set([
  'DITERIMA',
  'DIBUAT',
  'DITERIMA_KURIR',
  'KURIR_JALAN',
  'SELESAI',
  'PESANAN_MASUK',
  'LAGI_DIPACK',
  'SEDANG_DIRACIK',
  'DIANTAR_KURIR',
  'confirmed',
  'brewing',
  'ready_for_pickup',
  'on_delivery',
  'completed',
]);

export function getOrderStatusMeta(status: OrderStatus | string): OrderStatusMeta {
  switch (normalizeToStandardStatus(status)) {
    case 'MENUNGGU':
      return {
        label: 'Menunggu',
        textClass: 'text-[#4B5563]',
        bgClass: 'bg-[#F9FAF8]',
        borderClass: 'border-[#E5E7EB]',
        dotClass: 'bg-[#9CA3AF]',
      };
    case 'DITERIMA':
      return {
        label: 'Pesanan Diterima',
        textClass: 'text-[#006041]',
        bgClass: 'bg-[#E6F2EE]',
        borderClass: 'border-[#006041]/25',
        dotClass: 'bg-[#006041]',
      };
    case 'DIBUAT':
      return {
        label: 'Sedang Dibuat',
        textClass: 'text-[#111827]',
        bgClass: 'bg-[#F9FAF8]',
        borderClass: 'border-[#111827]/25',
        dotClass: 'bg-[#111827]',
      };
    case 'DITERIMA_KURIR':
      return {
        label: 'Diterima Kurir',
        textClass: 'text-[#004B32]',
        bgClass: 'bg-[#E6F2EE]',
        borderClass: 'border-[#004B32]/30',
        dotClass: 'bg-[#004B32]',
      };
    case 'KURIR_JALAN':
      return {
        label: 'Kurir di Jalan',
        textClass: 'text-[#006041]',
        bgClass: 'bg-[#E6F2EE]',
        borderClass: 'border-[#006041]/40',
        dotClass: 'bg-[#006041]',
      };
    case 'SELESAI':
      return {
        label: 'Selesai',
        textClass: 'text-[#006041]',
        bgClass: 'bg-[#E6F2EE]',
        borderClass: 'border-[#006041]/30',
        dotClass: 'bg-[#006041]',
      };
    case 'DIBATALKAN':
      return {
        label: 'Dibatalkan',
        textClass: 'text-[#B91C1C]',
        bgClass: 'bg-red-50',
        borderClass: 'border-[#B91C1C]/30',
        dotClass: 'bg-[#B91C1C]',
      };
  }
}

export function isIncomingOrderStatus(status: OrderStatus | string): boolean {
  const normalized = normalizeToStandardStatus(status);
  return normalized === 'DITERIMA' || normalized === 'MENUNGGU';
}

/**
 * Sorts admin orders so newly paid/received orders appear first,
 * followed by active production/delivery orders, then pending and completed.
 */
export function sortOrdersForAdmin(
  orders: readonly AdminOrderRecord[]
): AdminOrderRecord[] {
  const priority = (status: OrderStatus): number => {
    const normalized = normalizeToStandardStatus(status);
    if (normalized === 'DITERIMA') return 0;
    if (normalized === 'MENUNGGU') return 1;
    if (normalized === 'DIBUAT') return 2;
    if (normalized === 'DITERIMA_KURIR') return 3;
    if (normalized === 'KURIR_JALAN') return 4;
    if (normalized === 'SELESAI') return 5;
    return 6;
  };

  return [...orders].sort((a, b) => {
    const pDiff = priority(a.status) - priority(b.status);
    if (pDiff !== 0) return pDiff;
    return b.created_at_ms - a.created_at_ms;
  });
}

/**
 * Computes today's operational KPIs in local date space.
 */
export function computeTodaySummary(
  orders: readonly AdminOrderRecord[],
  now: Date = new Date()
): TodayAdminSummary {
  const startOfDay = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime();
  const endOfDay = startOfDay + 24 * 60 * 60 * 1000;

  let totalIncomingOrders = 0;
  let totalRevenueToday = 0;
  let onDeliveryCount = 0;
  let pendingPackCount = 0;

  for (const order of orders) {
    const normalized = normalizeToStandardStatus(order.status);
    if (normalized === 'KURIR_JALAN' || normalized === 'DITERIMA_KURIR') {
      onDeliveryCount += 1;
    }

    if (normalized === 'DITERIMA' || normalized === 'DIBUAT') {
      pendingPackCount += 1;
    }

    const isToday =
      order.created_at_ms >= startOfDay && order.created_at_ms < endOfDay;
    if (isToday && PAID_OR_ACTIVE_STATUSES.has(order.status)) {
      totalIncomingOrders += 1;
      totalRevenueToday += order.grand_total;
    }
  }

  return {
    totalIncomingOrders,
    totalRevenueToday,
    onDeliveryCount,
    pendingPackCount,
  };
}

export function toWhatsAppNumber(rawPhone: string): string {
  const digits = normalizeIndonesianPhone(rawPhone).replace(/\D/g, '');
  if (digits.startsWith('0')) {
    return `62${digits.slice(1)}`;
  }
  return digits;
}

/**
 * Builds a clean WhatsApp chat link with a polite Chescoffe status template.
 */
export function buildWhatsAppOrderLink(
  rawPhone: string,
  orderCode: string,
  customerName: string,
  status: OrderStatus | string
): string {
  const waPhone = toWhatsAppNumber(rawPhone);
  const statusLabel = getOrderStatusMeta(status).label;
  const message = `Halo Kak ${customerName}, pesanan Chescoffe ${orderCode} saat ini berstatus: ${statusLabel}. Terima kasih sudah memesan di Chescoffe.`;
  return `https://wa.me/${encodeURIComponent(waPhone)}?text=${encodeURIComponent(message)}`;
}

/**
 * Builds a Google Maps coordinate link for courier/admin navigation.
 */
export function buildGoogleMapsLink(
  lat: number | null | undefined,
  lng: number | null | undefined
): string | null {
  if (
    typeof lat !== 'number' ||
    typeof lng !== 'number' ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return null;
  }
  return `https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)}`;
}

/**
 * Strictly validates image URLs for products (blocks javascript:, data:, file:, etc.).
 */
export function isSafeImageUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 500) return false;
  if (trimmed.startsWith('/images/')) {
    return !trimmed.includes('..') && /^\/images\/[a-zA-Z0-9._/-]+$/.test(trimmed);
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Generates a Firestore-safe lowercase slug matching ^[a-z0-9-]+$.
 */
export function slugifyProductName(name: string): string {
  const base = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);

  return base.length >= 2 ? base : `menu-${Date.now().toString(36)}`;
}

/**
 * Formats an epoch millisecond timestamp as WIB-style HH:mm + short date.
 */
export function formatOrderTimestamp(epochMs: number): string {
  if (!Number.isFinite(epochMs) || epochMs <= 0) return '--:--';
  const d = new Date(epochMs);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'Mei',
    'Jun',
    'Jul',
    'Agu',
    'Sep',
    'Okt',
    'Nov',
    'Des',
  ];
  return `${hh}:${mm} · ${day} ${months[d.getMonth()]}`;
}
