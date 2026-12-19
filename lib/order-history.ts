import type { OrderStatus } from '@/types';
import { isValidOrderCodeFormat } from './tracking';
import { sanitizeTextInput } from './security';

export const ORDER_HISTORY_STORAGE_KEY = 'chescoffe_order_history';
export const MAX_ORDER_HISTORY_ITEMS = 15;

export const LAST_REORDER_STORAGE_KEY = 'chescoffe_last_reorder_v1';

export interface LastReorderItemSnapshot {
  product_id: string;
  product_name: string;
  product_image: string;
  category: 'Coffee' | 'Non-Coffee' | 'Literan';
  variant_id?: 'cup' | '250ml' | '1liter';
  variant_label?: string;
  base_price: number;
  temperature: 'Ice' | 'Hot';
  sugar_level: 'Normal Sugar' | 'Less Sugar' | 'No Sugar' | 'Normal';
  ice_level?: 'Normal' | 'Normal Ice' | 'Less Ice' | 'No Ice' | 'Pisah Es';
  selected_addon_ids: string[];
  note: string;
  quantity: number;
}

export interface LocalOrderHistoryEntry {
  orderCode: string;
  createdAt: string;
  totalAmount: number;
  itemSummary: string;
  paymentMethod: string;
  paymentStatus?: string;
  status: OrderStatus | string;
}

export function isCompletedOrderStatus(status: string | null | undefined): boolean {
  return (
    status === 'SELESAI' ||
    status === 'completed' ||
    status === 'DIBATALKAN' ||
    status === 'CANCELLED' ||
    status === 'cancelled' ||
    status === 'EXPIRED' ||
    status === 'STOK_HABIS_REFUND'
  );
}

export function isActiveOrderStatus(status: string | null | undefined): boolean {
  return !isCompletedOrderStatus(status);
}

export function sanitizeOrderHistoryEntry(
  raw: unknown
): LocalOrderHistoryEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  const rawCode =
    typeof obj.orderCode === 'string'
      ? obj.orderCode.trim().toUpperCase()
      : '';
  if (!isValidOrderCodeFormat(rawCode)) return null;

  const createdAt =
    typeof obj.createdAt === 'string' && !Number.isNaN(Date.parse(obj.createdAt))
      ? obj.createdAt
      : new Date().toISOString();

  const totalAmount =
    typeof obj.totalAmount === 'number' &&
    Number.isFinite(obj.totalAmount) &&
    obj.totalAmount >= 0
      ? Math.round(obj.totalAmount)
      : 0;

  const itemSummary = sanitizeTextInput(obj.itemSummary, 200) || 'Pesanan Chescoffe';
  const paymentMethod =
    typeof obj.paymentMethod === 'string' && obj.paymentMethod.trim()
      ? obj.paymentMethod.trim().toLowerCase().slice(0, 20)
      : 'qris';

  const status =
    typeof obj.status === 'string' && obj.status.trim()
      ? obj.status.trim().slice(0, 40)
      : 'MENUNGGU';

  const paymentStatus =
    typeof obj.paymentStatus === 'string' && obj.paymentStatus.trim()
      ? obj.paymentStatus.trim().toUpperCase().slice(0, 24)
      : undefined;

  return {
    orderCode: rawCode,
    createdAt,
    totalAmount,
    itemSummary,
    paymentMethod,
    ...(paymentStatus ? { paymentStatus } : {}),
    status,
  };
}

export function loadOrderHistoryFromStorage(
  storage: Pick<Storage, 'getItem'> | null | undefined = typeof window !== 'undefined'
    ? window.localStorage
    : null
): LocalOrderHistoryEntry[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(ORDER_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(sanitizeOrderHistoryEntry)
      .filter((entry): entry is LocalOrderHistoryEntry => entry !== null)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .slice(0, MAX_ORDER_HISTORY_ITEMS);
  } catch {
    return [];
  }
}

export function persistOrderHistoryList(
  entries: LocalOrderHistoryEntry[],
  storage: Pick<Storage, 'setItem'> | null | undefined = typeof window !== 'undefined'
    ? window.localStorage
    : null
): boolean {
  if (!storage) return false;
  try {
    const normalized = entries
      .map(sanitizeOrderHistoryEntry)
      .filter((entry): entry is LocalOrderHistoryEntry => entry !== null)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .slice(0, MAX_ORDER_HISTORY_ITEMS);
    storage.setItem(ORDER_HISTORY_STORAGE_KEY, JSON.stringify(normalized));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('chescoffe:order-history-updated'));
    }
    return true;
  } catch {
    return false;
  }
}

export function saveOrderHistoryEntry(
  entry: LocalOrderHistoryEntry,
  storage: Pick<Storage, 'getItem' | 'setItem'> | null | undefined = typeof window !== 'undefined'
    ? window.localStorage
    : null
): LocalOrderHistoryEntry[] {
  const sanitized = sanitizeOrderHistoryEntry(entry);
  const existing = loadOrderHistoryFromStorage(storage);
  if (!sanitized) return existing;

  const withoutDuplicate = existing.filter(
    (item) => item.orderCode !== sanitized.orderCode
  );
  const next = [sanitized, ...withoutDuplicate]
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, MAX_ORDER_HISTORY_ITEMS);

  persistOrderHistoryList(next, storage);
  return next;
}

export function updateOrderHistoryStatus(
  orderCode: string,
  nextStatus: OrderStatus | string,
  storage: Pick<Storage, 'getItem' | 'setItem'> | null | undefined = typeof window !== 'undefined'
    ? window.localStorage
    : null
): LocalOrderHistoryEntry[] {
  const existing = loadOrderHistoryFromStorage(storage);
  const normalizedCode = orderCode.trim().toUpperCase();
  const next = existing.map((entry) =>
    entry.orderCode === normalizedCode
      ? { ...entry, status: nextStatus }
      : entry
  );
  persistOrderHistoryList(next, storage);
  return next;
}

export function removeOrderHistoryEntry(
  orderCode: string,
  storage: Pick<Storage, 'getItem' | 'setItem'> | null | undefined = typeof window !== 'undefined'
    ? window.localStorage
    : null
): LocalOrderHistoryEntry[] {
  const existing = loadOrderHistoryFromStorage(storage);
  const normalizedCode = orderCode.trim().toUpperCase();
  const next = existing.filter((entry) => entry.orderCode !== normalizedCode);
  persistOrderHistoryList(next, storage);
  return next;
}

export function mergeOrderHistories(
  localEntries: LocalOrderHistoryEntry[],
  cloudEntries: LocalOrderHistoryEntry[]
): LocalOrderHistoryEntry[] {
  const byCode = new Map<string, LocalOrderHistoryEntry>();

  for (const localItem of localEntries) {
    const clean = sanitizeOrderHistoryEntry(localItem);
    if (clean) byCode.set(clean.orderCode, clean);
  }

  for (const cloudItem of cloudEntries) {
    const clean = sanitizeOrderHistoryEntry(cloudItem);
    if (clean) {
      byCode.set(clean.orderCode, clean);
    }
  }

  return Array.from(byCode.values())
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, MAX_ORDER_HISTORY_ITEMS);
}

export function buildOrderItemSummaryText(
  items: ReadonlyArray<{ product_name: string; quantity: number }>
): string {
  if (!Array.isArray(items) || items.length === 0) {
    return 'Pesanan Chescoffe';
  }
  const parts = items
    .slice(0, 3)
    .map((item) => `${item.quantity}x ${item.product_name}`);
  const extraCount = items.length - parts.length;
  const base = parts.join(', ');
  return sanitizeTextInput(
    extraCount > 0 ? `${base} +${extraCount} lainnya` : base,
    200
  );
}

export function saveLastReorderItems(
  items: ReadonlyArray<{
    product_id: string;
    product_name: string;
    product_image?: string;
    category?: string;
    variant_id?: string;
    variant_label?: string;
    base_price: number;
    temperature: string;
    sugar_level: string;
    ice_level?: string;
    selected_addons?: ReadonlyArray<{ id: string }>;
    note?: string;
    quantity: number;
  }>,
  storage: Pick<Storage, 'setItem'> | null | undefined = typeof window !== 'undefined'
    ? window.localStorage
    : null
): boolean {
  if (!storage || !Array.isArray(items) || items.length === 0) return false;
  try {
    const snapshots: LastReorderItemSnapshot[] = items
      .filter((item) => item && typeof item.product_id === 'string' && item.quantity > 0)
      .slice(0, 20)
      .map((item) => ({
        product_id: item.product_id,
        product_name: sanitizeTextInput(item.product_name, 100) || 'Menu Chescoffe',
        product_image: typeof item.product_image === 'string' ? item.product_image.slice(0, 500) : '',
        category:
          item.category === 'Non-Coffee' || item.category === 'Literan'
            ? item.category
            : 'Coffee',
        variant_id:
          item.variant_id === 'cup' || item.variant_id === '250ml' || item.variant_id === '1liter'
            ? item.variant_id
            : undefined,
        variant_label:
          typeof item.variant_label === 'string' ? item.variant_label.slice(0, 60) : undefined,
        base_price: Math.max(0, Math.round(Number(item.base_price ?? 0))),
        temperature: item.temperature === 'Hot' ? 'Hot' : 'Ice',
        sugar_level:
          item.sugar_level === 'Less Sugar' || item.sugar_level === 'No Sugar'
            ? item.sugar_level
            : 'Normal Sugar',
        ice_level:
          item.ice_level === 'Less Ice' ||
          item.ice_level === 'No Ice' ||
          item.ice_level === 'Pisah Es' ||
          item.ice_level === 'Normal Ice'
            ? item.ice_level
            : undefined,
        selected_addon_ids: Array.isArray(item.selected_addons)
          ? item.selected_addons
              .map((a: { id: string }) => String(a.id))
              .filter(Boolean)
              .slice(0, 5)
          : [],
        note: sanitizeTextInput(item.note ?? '', 140),
        quantity: Math.max(1, Math.min(99, Math.round(Number(item.quantity ?? 1)))),
      }));

    if (snapshots.length === 0) return false;
    storage.setItem(LAST_REORDER_STORAGE_KEY, JSON.stringify(snapshots));
    return true;
  } catch {
    return false;
  }
}

export function loadLastReorderItems(
  storage: Pick<Storage, 'getItem'> | null | undefined = typeof window !== 'undefined'
    ? window.localStorage
    : null
): LastReorderItemSnapshot[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(LAST_REORDER_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is LastReorderItemSnapshot =>
        Boolean(entry) &&
        typeof entry === 'object' &&
        typeof (entry as LastReorderItemSnapshot).product_id === 'string' &&
        typeof (entry as LastReorderItemSnapshot).quantity === 'number' &&
        (entry as LastReorderItemSnapshot).quantity > 0
    );
  } catch {
    return [];
  }
}
