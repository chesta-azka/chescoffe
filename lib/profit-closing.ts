import {
  isUnpaidQrisOrder,
  normalizeToStandardStatus,
  type AdminOrderRecord,
} from './admin-utils';

export interface DailyClosingSummary {
  totalOmzetToday: number;
  netProfitToday: number;
  totalCourierTipToday: number;
  bestSellingMenuToday: {
    name: string;
    quantity: number;
  } | null;
  settledOrderCountToday: number;
}

export interface BusyHourBucket {
  id: '08-11' | '11-14' | '14-17' | '17-21';
  label: string;
  orderCount: number;
  percentage: number;
}

const EXCLUDED_PROFIT_STATUSES = new Set([
  'BELUM_BAYAR',
  'MENUNGGU',
  'EXPIRED',
  'DIBATALKAN',
  'STOK_HABIS_REFUND',
]);

export function computeDailyClosingSummary(
  orders: readonly AdminOrderRecord[],
  now: Date = new Date()
): DailyClosingSummary {
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime();
  const endOfToday = startOfToday + 24 * 60 * 60 * 1000;

  let totalOmzetToday = 0;
  let netProfitToday = 0;
  let totalCourierTipToday = 0;
  let settledOrderCountToday = 0;
  const menuQtyMap = new Map<string, { name: string; quantity: number }>();

  for (const order of orders) {
    if (order.created_at_ms < startOfToday || order.created_at_ms >= endOfToday) {
      continue;
    }
    if (isUnpaidQrisOrder(order)) continue;
    const normalized = normalizeToStandardStatus(order.status);
    if (EXCLUDED_PROFIT_STATUSES.has(normalized)) continue;

    settledOrderCountToday += 1;

    const rev = Number.isFinite(order.grand_total) ? order.grand_total : 0;
    const hpp =
      typeof order.totalHpp === 'number' && Number.isFinite(order.totalHpp)
        ? order.totalHpp
        : Math.round(order.subtotal * 0.42);
    const net =
      typeof order.estimatedProfit === 'number' &&
      Number.isFinite(order.estimatedProfit)
        ? order.estimatedProfit
        : rev - hpp - (order.shipping_subsidy_amount ?? 0);
    const tip =
      typeof order.courier_tip === 'number' && Number.isFinite(order.courier_tip)
        ? Math.max(0, order.courier_tip)
        : 0;

    totalOmzetToday += rev;
    netProfitToday += net;
    totalCourierTipToday += tip;

    for (const item of order.items_summary) {
      const name = item.product_name.trim();
      if (!name) continue;
      const qty = Math.max(1, Math.round(Number(item.quantity ?? 1)));
      const key = name.toLowerCase();
      const existing = menuQtyMap.get(key);
      if (existing) {
        existing.quantity += qty;
      } else {
        menuQtyMap.set(key, { name, quantity: qty });
      }
    }
  }

  let bestSellingMenuToday: { name: string; quantity: number } | null = null;
  for (const entry of menuQtyMap.values()) {
    if (
      !bestSellingMenuToday ||
      entry.quantity > bestSellingMenuToday.quantity
    ) {
      bestSellingMenuToday = entry;
    }
  }

  return {
    totalOmzetToday,
    netProfitToday,
    totalCourierTipToday,
    bestSellingMenuToday,
    settledOrderCountToday,
  };
}

/**
 * Groups completed (`SELESAI`) orders into local hour buckets:
 * 08-11, 11-14, 14-17, 17-21.
 */
export function computeBusyHoursHistogram(
  orders: readonly AdminOrderRecord[]
): BusyHourBucket[] {
  const buckets: Array<{
    id: BusyHourBucket['id'];
    label: string;
    orderCount: number;
  }> = [
    { id: '08-11', label: '08–11', orderCount: 0 },
    { id: '11-14', label: '11–14', orderCount: 0 },
    { id: '14-17', label: '14–17', orderCount: 0 },
    { id: '17-21', label: '17–21', orderCount: 0 },
  ];

  for (const order of orders) {
    if (normalizeToStandardStatus(order.status) !== 'SELESAI') continue;
    const hour = new Date(order.created_at_ms).getHours();
    if (hour >= 8 && hour < 11) {
      buckets[0].orderCount += 1;
    } else if (hour >= 11 && hour < 14) {
      buckets[1].orderCount += 1;
    } else if (hour >= 14 && hour < 17) {
      buckets[2].orderCount += 1;
    } else if (hour >= 17 && hour <= 21) {
      buckets[3].orderCount += 1;
    }
  }

  const maxCount = Math.max(1, ...buckets.map((b) => b.orderCount));

  return buckets.map((b) => ({
    ...b,
    percentage:
      b.orderCount > 0 ? Math.max(12, Math.round((b.orderCount / maxCount) * 100)) : 0,
  }));
}
