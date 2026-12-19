import type { OrderStatus, ProductVariantId } from '@/types';
import { normalizeIndonesianPhone } from '@/lib/shipping';

export interface AdminOrderItem {
  product_id: string;
  product_name: string;
  variant_id?: ProductVariantId;
  variant_label?: string;
  temperature: string;
  sugar_level: string;
  ice_level?: string;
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
  separate_ice?: boolean;
  delivery_address: string;
  delivery_landmark?: string;
  address_detail?: {
    street?: string;
    houseNumber?: string;
    rt?: string;
    rw?: string;
    kelurahan?: string;
    kecamatan?: string;
    city?: string;
    postalCode?: string;
    landmark?: string;
  } | null;
  delivery_lat?: number | null;
  delivery_lng?: number | null;
  distance_km?: number | null;
  item_count: number;
  subtotal: number;
  member_discount_rate: number;
  member_discount_amount: number;
  used_free_drink?: boolean;
  free_drink_discount_amount?: number;
  voucher_code?: string | null;
  voucher_discount_amount?: number;
  first_buyer_promo_amount?: number;
  shipping_subsidy_amount?: number;
  delivery_fee: number;
  grand_total: number;
  courier_tip?: number;
  totalHpp?: number;
  totalSubsidy?: number;
  estimatedProfit?: number;
  status: OrderStatus;
  payment_method: string;
  payment_status?: string;
  paymentStatus?: string;
  codExpiresAt?: number | null;
  arrivedAtGate?: boolean;
  courierArrivedAtGate?: boolean;
  isManualOrder?: boolean;
  deliveryProofPhoto?: string | null;
  loyalty_stamp_awarded?: boolean;
  stampAwarded?: boolean;
  items_summary: AdminOrderItem[];
  created_at_ms: number;
  updated_at_ms: number;
}

export function extractEpochMs(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : Date.now();
  }
  if (value && typeof value === 'object') {
    const maybeTs = value as {
      toMillis?: () => number;
      seconds?: unknown;
      _seconds?: unknown;
    };
    if (typeof maybeTs.toMillis === 'function') {
      const ms = maybeTs.toMillis();
      if (Number.isFinite(ms)) return ms;
    }
    if (typeof maybeTs.seconds === 'number') {
      return maybeTs.seconds * 1000;
    }
    if (typeof maybeTs._seconds === 'number') {
      return maybeTs._seconds * 1000;
    }
  }
  return Date.now();
}

export function mapRawOrderToAdminRecord(
  id: string,
  data: Record<string, unknown>
): AdminOrderRecord {
  const rawItems = Array.isArray(data.items_summary)
    ? data.items_summary
    : Array.isArray(data.items)
      ? data.items
      : [];

  const items: AdminOrderItem[] = rawItems.map((raw) => {
    const entry = (raw && typeof raw === 'object' ? raw : {}) as Record<
      string,
      unknown
    >;
    return {
      product_id: String(entry.product_id ?? ''),
      product_name: String(entry.product_name ?? 'Menu Chescoffe'),
      variant_id:
        entry.variant_id === 'cup' ||
        entry.variant_id === '250ml' ||
        entry.variant_id === '1liter'
          ? entry.variant_id
          : undefined,
      variant_label:
        typeof entry.variant_label === 'string'
          ? entry.variant_label
          : undefined,
      temperature: String(entry.temperature ?? 'Ice'),
      sugar_level: String(entry.sugar_level ?? 'Normal Sugar'),
      ice_level:
        typeof entry.ice_level === 'string' && entry.ice_level.trim()
          ? entry.ice_level.trim()
          : undefined,
      selected_addons: Array.isArray(entry.selected_addons)
        ? (entry.selected_addons as AdminOrderItem['selected_addons'])
        : [],
      note: typeof entry.note === 'string' ? entry.note : '',
      quantity: Number(entry.quantity ?? 1),
      unit_price: Number(entry.unit_price ?? 0),
      line_total: Number(entry.line_total ?? 0),
    };
  });

  const rawAddressDetail =
    data.address_detail &&
    typeof data.address_detail === 'object' &&
    !Array.isArray(data.address_detail)
      ? (data.address_detail as AdminOrderRecord['address_detail'])
      : null;

  return {
    id,
    order_code: String(data.order_code ?? id),
    user_id: typeof data.user_id === 'string' ? data.user_id : null,
    customer_uid: String(data.customer_uid ?? 'guest'),
    customer_name: String(data.customer_name ?? 'Pelanggan'),
    customer_phone: String(data.customer_phone ?? ''),
    customer_email:
      typeof data.customer_email === 'string' ? data.customer_email : null,
    is_member: Boolean(data.is_member),
    fulfillment_type:
      data.fulfillment_type === 'pickup' ? 'pickup' : 'delivery',
    separate_ice: Boolean(data.separate_ice),
    delivery_address: String(data.delivery_address ?? ''),
    delivery_landmark:
      typeof data.delivery_landmark === 'string'
        ? data.delivery_landmark
        : undefined,
    address_detail: rawAddressDetail,
    delivery_lat:
      typeof data.delivery_lat === 'number' ? data.delivery_lat : null,
    delivery_lng:
      typeof data.delivery_lng === 'number' ? data.delivery_lng : null,
    distance_km: typeof data.distance_km === 'number' ? data.distance_km : null,
    item_count: Number(data.item_count ?? items.length),
    subtotal: Number(data.subtotal ?? 0),
    member_discount_rate: Number(data.member_discount_rate ?? 0),
    member_discount_amount: Number(data.member_discount_amount ?? 0),
    used_free_drink: Boolean(data.used_free_drink),
    free_drink_discount_amount: Number(data.free_drink_discount_amount ?? 0),
    voucher_code:
      typeof data.voucher_code === 'string' ? data.voucher_code : null,
    voucher_discount_amount: Number(data.voucher_discount_amount ?? 0),
    first_buyer_promo_amount: Number(data.first_buyer_promo_amount ?? 0),
    shipping_subsidy_amount: Number(data.shipping_subsidy_amount ?? 0),
    delivery_fee: Number(data.delivery_fee ?? 0),
    grand_total: Number(data.grand_total ?? 0),
    courier_tip:
      typeof data.courier_tip === 'number'
        ? data.courier_tip
        : typeof data.courierTip === 'number'
          ? data.courierTip
          : typeof data.tip_amount === 'number'
            ? data.tip_amount
            : 0,
    totalHpp: typeof data.totalHpp === 'number' ? data.totalHpp : undefined,
    totalSubsidy:
      typeof data.totalSubsidy === 'number' ? data.totalSubsidy : undefined,
    estimatedProfit:
      typeof data.estimatedProfit === 'number'
        ? data.estimatedProfit
        : undefined,
    status: (data.status as OrderStatus) ?? 'MENUNGGU',
    payment_method: String(data.payment_method ?? 'qris'),
    payment_status:
      typeof data.payment_status === 'string'
        ? data.payment_status
        : typeof data.paymentStatus === 'string'
          ? data.paymentStatus
          : undefined,
    paymentStatus:
      typeof data.paymentStatus === 'string'
        ? data.paymentStatus
        : typeof data.payment_status === 'string'
          ? data.payment_status
          : undefined,
    codExpiresAt:
      typeof data.codExpiresAt === 'number' ? data.codExpiresAt : null,
    arrivedAtGate: Boolean(data.arrivedAtGate ?? data.courierArrivedAtGate),
    courierArrivedAtGate: Boolean(data.courierArrivedAtGate ?? data.arrivedAtGate),
    isManualOrder: Boolean(data.isManualOrder),
    deliveryProofPhoto:
      typeof data.deliveryProofPhoto === 'string'
        ? data.deliveryProofPhoto
        : null,
    loyalty_stamp_awarded: Boolean(
      data.loyalty_stamp_awarded ?? data.stampAwarded
    ),
    stampAwarded: Boolean(data.stampAwarded ?? data.loyalty_stamp_awarded),
    items_summary: items,
    created_at_ms: extractEpochMs(
      data.created_at_ms ?? data.created_at ?? data.createdAt ?? data.updated_at
    ),
    updated_at_ms: extractEpochMs(
      data.updated_at_ms ?? data.updated_at ?? data.updatedAt ?? data.created_at
    ),
  };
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
  | 'SIAP_ANTAR'
  | 'SIAP_DIAMBIL'
  | 'DITERIMA_KURIR'
  | 'KURIR_JALAN'
  | 'SELESAI';

export const STANDARD_ORDER_STATUS_FLOW: readonly StandardOrderStatus[] = [
  'MENUNGGU',
  'DITERIMA',
  'DIBUAT',
  'SIAP_ANTAR',
  'KURIR_JALAN',
  'SELESAI',
] as const;

export interface NextStatusAction {
  nextStatus: StandardOrderStatus;
  label: string;
}

export type ExtendedStandardStatus =
  | StandardOrderStatus
  | 'BELUM_BAYAR'
  | 'PENDING_COD'
  | 'CONFIRMED_COD'
  | 'DIBATALKAN'
  | 'EXPIRED'
  | 'PERLU_CEK_ADMIN'
  | 'STOK_HABIS_REFUND';

export function normalizeToStandardStatus(
  status: OrderStatus | string
): ExtendedStandardStatus {
  switch (status) {
    case 'BELUM_BAYAR':
    case 'MENUNGGU_PEMBAYARAN':
    case 'pending_payment':
      return 'BELUM_BAYAR';
    case 'PENDING_COD':
      return 'PENDING_COD';
    case 'CONFIRMED_COD':
      return 'CONFIRMED_COD';
    case 'MENUNGGU':
      return 'MENUNGGU';
    case 'PAID':
    case 'DITERIMA':
    case 'PESANAN_MASUK':
    case 'confirmed':
      return 'DITERIMA';
    case 'DIBUAT':
    case 'LAGI_DIPACK':
    case 'SEDANG_DIRACIK':
    case 'brewing':
      return 'DIBUAT';
    case 'SIAP_ANTAR':
      return 'SIAP_ANTAR';
    case 'SIAP_DIAMBIL':
      return 'SIAP_DIAMBIL';
    case 'DITERIMA_KURIR':
    case 'ready_for_pickup':
      return 'SIAP_ANTAR';
    case 'KURIR_JALAN':
    case 'DIANTAR_KURIR':
    case 'on_delivery':
      return 'KURIR_JALAN';
    case 'SELESAI':
    case 'completed':
      return 'SELESAI';
    case 'EXPIRED':
      return 'EXPIRED';
    case 'PERLU_CEK_ADMIN':
      return 'PERLU_CEK_ADMIN';
    case 'STOK_HABIS_REFUND':
      return 'STOK_HABIS_REFUND';
    case 'DIBATALKAN':
    case 'CANCELLED':
    case 'cancelled':
      return 'DIBATALKAN';
    default:
      return 'MENUNGGU';
  }
}

export function isActiveAdminOrderStatus(status: OrderStatus | string): boolean {
  const normalized = normalizeToStandardStatus(status);
  return (
    normalized === 'PENDING_COD' ||
    normalized === 'CONFIRMED_COD' ||
    normalized === 'MENUNGGU' ||
    normalized === 'DITERIMA' ||
    normalized === 'DIBUAT' ||
    normalized === 'SIAP_ANTAR' ||
    normalized === 'SIAP_DIAMBIL' ||
    normalized === 'DITERIMA_KURIR' ||
    normalized === 'KURIR_JALAN' ||
    normalized === 'PERLU_CEK_ADMIN'
  );
}

export function getNextOrderStatusAction(
  status: OrderStatus | string,
  fulfillmentType: 'pickup' | 'delivery' = 'delivery'
): NextStatusAction | null {
  const normalized = normalizeToStandardStatus(status);
  switch (normalized) {
    case 'MENUNGGU':
    case 'DITERIMA':
    case 'CONFIRMED_COD':
    case 'PERLU_CEK_ADMIN':
      return { nextStatus: 'DIBUAT', label: 'Terima & Racik' };
    case 'DIBUAT':
      return fulfillmentType === 'pickup'
        ? { nextStatus: 'SIAP_DIAMBIL', label: 'Siap Diambil di Gerbang' }
        : { nextStatus: 'SIAP_ANTAR', label: 'Packing / Siap' };
    case 'SIAP_DIAMBIL':
      return { nextStatus: 'SELESAI', label: 'Selesai (Sudah Diambil)' };
    case 'SIAP_ANTAR':
    case 'DITERIMA_KURIR':
      return { nextStatus: 'KURIR_JALAN', label: 'Mulai Antar (GPS ON)' };
    case 'KURIR_JALAN':
      return { nextStatus: 'SELESAI', label: 'Selesai' };
    default:
      return null;
  }
}

const PAID_OR_ACTIVE_STATUSES: ReadonlySet<string> = new Set([
  'PAID',
  'CONFIRMED_COD',
  'DITERIMA',
  'DIBUAT',
  'SIAP_ANTAR',
  'SIAP_DIAMBIL',
  'DITERIMA_KURIR',
  'KURIR_JALAN',
  'SELESAI',
  'PERLU_CEK_ADMIN',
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

export function isUnpaidQrisOrder(
  order: Pick<
    AdminOrderRecord,
    'status' | 'payment_method' | 'payment_status' | 'paymentStatus'
  >
): boolean {
  const statusUpper = String(order.status ?? '').toUpperCase();
  if (statusUpper === 'PENDING_COD') {
    return false;
  }
  if (
    statusUpper === 'BELUM_BAYAR' ||
    statusUpper === 'MENUNGGU_PEMBAYARAN' ||
    statusUpper === 'PENDING_PAYMENT'
  ) {
    return true;
  }

  const methodLower = String(order.payment_method ?? '').toLowerCase();
  const paymentStatusUpper = String(
    order.payment_status ?? order.paymentStatus ?? ''
  ).toUpperCase();

  if (
    methodLower === 'qris' &&
    paymentStatusUpper === 'UNPAID' &&
    !PAID_OR_ACTIVE_STATUSES.has(order.status) &&
    statusUpper !== 'EXPIRED' &&
    statusUpper !== 'DIBATALKAN' &&
    statusUpper !== 'CANCELLED'
  ) {
    return true;
  }

  return false;
}

export function getOrderStatusMeta(status: OrderStatus | string): OrderStatusMeta {
  switch (normalizeToStandardStatus(status)) {
    case 'BELUM_BAYAR':
      return {
        label: 'Belum Bayar',
        textClass: 'text-[#B45309]',
        bgClass: 'bg-amber-50',
        borderClass: 'border-amber-600/30',
        dotClass: 'bg-[#B45309]',
      };
    case 'PENDING_COD':
      return {
        label: 'Konfirmasi WA COD',
        textClass: 'text-[#B45309]',
        bgClass: 'bg-amber-50',
        borderClass: 'border-amber-600/30',
        dotClass: 'bg-[#B45309]',
      };
    case 'CONFIRMED_COD':
      return {
        label: 'COD Terkonfirmasi',
        textClass: 'text-[#003D29]',
        bgClass: 'bg-[#E6F2EE]',
        borderClass: 'border-[#003D29]/25',
        dotClass: 'bg-[#003D29]',
      };
    case 'MENUNGGU':
      return {
        label: 'Menunggu',
        textClass: 'text-[#4B5563]',
        bgClass: 'bg-[#F5F7F6]',
        borderClass: 'border-black/10',
        dotClass: 'bg-[#9CA3AF]',
      };
    case 'DITERIMA':
      return {
        label: 'Pesanan Diterima',
        textClass: 'text-[#003D29]',
        bgClass: 'bg-[#E6F2EE]',
        borderClass: 'border-[#003D29]/25',
        dotClass: 'bg-[#003D29]',
      };
    case 'DIBUAT':
      return {
        label: 'Sedang Dibuat',
        textClass: 'text-[#0A1410]',
        bgClass: 'bg-[#F5F7F6]',
        borderClass: 'border-[#0A1410]/20',
        dotClass: 'bg-[#0A1410]',
      };
    case 'SIAP_DIAMBIL':
      return {
        label: 'Siap Diambil',
        textClass: 'text-[#003D29]',
        bgClass: 'bg-[#E6F2EE]',
        borderClass: 'border-[#003D29]/35',
        dotClass: 'bg-[#003D29]',
      };
    case 'SIAP_ANTAR':
    case 'DITERIMA_KURIR':
      return {
        label: 'Siap Antar',
        textClass: 'text-[#002B1D]',
        bgClass: 'bg-[#E6F2EE]',
        borderClass: 'border-[#002B1D]/30',
        dotClass: 'bg-[#002B1D]',
      };
    case 'KURIR_JALAN':
      return {
        label: 'Kurir di Jalan',
        textClass: 'text-[#003D29]',
        bgClass: 'bg-[#E6F2EE]',
        borderClass: 'border-[#003D29]/40',
        dotClass: 'bg-[#003D29]',
      };
    case 'SELESAI':
      return {
        label: 'Selesai',
        textClass: 'text-[#003D29]',
        bgClass: 'bg-[#E6F2EE]',
        borderClass: 'border-[#003D29]/30',
        dotClass: 'bg-[#003D29]',
      };
    case 'PERLU_CEK_ADMIN':
      return {
        label: 'Perlu Cek Admin',
        textClass: 'text-[#B45309]',
        bgClass: 'bg-amber-50',
        borderClass: 'border-amber-600/30',
        dotClass: 'bg-[#B45309]',
      };
    case 'STOK_HABIS_REFUND':
      return {
        label: 'Stok Habis (Refund)',
        textClass: 'text-[#B91C1C]',
        bgClass: 'bg-red-50',
        borderClass: 'border-[#B91C1C]/30',
        dotClass: 'bg-[#B91C1C]',
      };
    case 'EXPIRED':
      return {
        label: 'Kedaluwarsa',
        textClass: 'text-[#6B7280]',
        bgClass: 'bg-[#F5F7F6]',
        borderClass: 'border-black/10',
        dotClass: 'bg-[#6B7280]',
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
  return (
    normalized === 'DITERIMA' ||
    normalized === 'CONFIRMED_COD' ||
    normalized === 'MENUNGGU' ||
    normalized === 'PERLU_CEK_ADMIN'
  );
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
    if (normalized === 'PERLU_CEK_ADMIN') return 0;
    if (normalized === 'DITERIMA' || normalized === 'CONFIRMED_COD') return 1;
    if (normalized === 'PENDING_COD') return 2;
    if (normalized === 'MENUNGGU') return 2;
    if (normalized === 'DIBUAT') return 3;
    if (normalized === 'SIAP_ANTAR') return 4;
    if (normalized === 'SIAP_DIAMBIL') return 4;
    if (normalized === 'DITERIMA_KURIR') return 4;
    if (normalized === 'KURIR_JALAN') return 5;
    if (normalized === 'STOK_HABIS_REFUND') return 6;
    if (normalized === 'SELESAI') return 7;
    return 8;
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
    if (isUnpaidQrisOrder(order)) {
      continue;
    }
    const normalized = normalizeToStandardStatus(order.status);
    if (normalized === 'KURIR_JALAN' || normalized === 'DITERIMA_KURIR') {
      onDeliveryCount += 1;
    }

    if (
      normalized === 'DITERIMA' ||
      normalized === 'CONFIRMED_COD' ||
      normalized === 'DIBUAT'
    ) {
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

export type ProfitPeriod = 'today' | '7d' | '30d';

export interface ProfitDashboardSummary {
  period: ProfitPeriod;
  orderCount: number;
  totalRevenue: number;
  totalHpp: number;
  totalSubsidy: number;
  totalCostAndSubsidy: number;
  estimatedNetProfit: number;
  marginPercent: number;
  includedOrders: AdminOrderRecord[];
}

export function isUrgentOrderStatus(status: OrderStatus | string): boolean {
  const normalized = normalizeToStandardStatus(status);
  return (
    normalized === 'PERLU_CEK_ADMIN' || normalized === 'STOK_HABIS_REFUND'
  );
}

/**
 * Pure profit analytics aggregator for Admin Profit Tab across Hari Ini, 7 Hari, & 30 Hari.
 * Includes only paid/active/completed orders (excludes MENUNGGU, EXPIRED, DIBATALKAN, STOK_HABIS_REFUND).
 */
export function computeProfitDashboardMetrics(
  orders: readonly AdminOrderRecord[],
  period: ProfitPeriod,
  now: Date = new Date()
): ProfitDashboardSummary {
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime();

  let windowStartMs = startOfToday;
  if (period === '7d') {
    windowStartMs = startOfToday - 6 * 24 * 60 * 60 * 1000;
  } else if (period === '30d') {
    windowStartMs = startOfToday - 29 * 24 * 60 * 60 * 1000;
  }

  let totalRevenue = 0;
  let totalHpp = 0;
  let totalSubsidy = 0;
  let estimatedNetProfit = 0;
  const includedOrders: AdminOrderRecord[] = [];

  for (const order of orders) {
    if (order.created_at_ms < windowStartMs) continue;
    if (isUnpaidQrisOrder(order)) continue;
    const normalized = normalizeToStandardStatus(order.status);
    if (
      normalized === 'BELUM_BAYAR' ||
      normalized === 'PENDING_COD' ||
      normalized === 'MENUNGGU' ||
      normalized === 'EXPIRED' ||
      normalized === 'DIBATALKAN' ||
      normalized === 'STOK_HABIS_REFUND'
    ) {
      continue;
    }

    const rev = Number.isFinite(order.grand_total) ? order.grand_total : 0;
    const hpp =
      typeof order.totalHpp === 'number' && Number.isFinite(order.totalHpp)
        ? order.totalHpp
        : Math.round(order.subtotal * 0.42);
    const subsidy =
      typeof order.totalSubsidy === 'number' &&
      Number.isFinite(order.totalSubsidy)
        ? order.totalSubsidy
        : (order.member_discount_amount ?? 0) +
          (order.free_drink_discount_amount ?? 0) +
          (order.voucher_discount_amount ?? 0) +
          (order.first_buyer_promo_amount ?? 0) +
          (order.shipping_subsidy_amount ?? 0);

    const net =
      typeof order.estimatedProfit === 'number' &&
      Number.isFinite(order.estimatedProfit)
        ? order.estimatedProfit
        : rev - hpp - (order.shipping_subsidy_amount ?? 0);

    totalRevenue += rev;
    totalHpp += hpp;
    totalSubsidy += subsidy;
    estimatedNetProfit += net;
    includedOrders.push(order);
  }

  includedOrders.sort((a, b) => b.created_at_ms - a.created_at_ms);

  const totalCostAndSubsidy = totalHpp + totalSubsidy;
  const marginPercent =
    totalRevenue > 0 ? Math.round((estimatedNetProfit / totalRevenue) * 100) : 0;

  return {
    period,
    orderCount: includedOrders.length,
    totalRevenue,
    totalHpp,
    totalSubsidy,
    totalCostAndSubsidy,
    estimatedNetProfit,
    marginPercent,
    includedOrders,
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
