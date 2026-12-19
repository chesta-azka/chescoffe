import {
  normalizeToStandardStatus,
  toWhatsAppNumber,
  type AdminOrderRecord,
} from './admin-utils';

export interface KitchenSummaryEntry {
  key: string;
  label: string;
  quantity: number;
}

export interface KitchenSummaryResult {
  activeOrderCount: number;
  totalCupCount: number;
  entries: KitchenSummaryEntry[];
  formattedText: string;
}

export function isKitchenPrepStatus(status: AdminOrderRecord['status'] | string): boolean {
  const normalized = normalizeToStandardStatus(status);
  return (
    normalized === 'MENUNGGU' ||
    normalized === 'DITERIMA' ||
    normalized === 'DIBUAT'
  );
}

/**
 * Aggregates items across active prep orders (MENUNGGU, DITERIMA, DIBUAT)
 * so the kitchen has an instant single-line breakdown without opening cards.
 */
export function buildKitchenSummary(
  orders: readonly AdminOrderRecord[]
): KitchenSummaryResult {
  const counts = new Map<string, { label: string; quantity: number }>();
  let activeOrderCount = 0;
  let totalCupCount = 0;

  for (const order of orders) {
    if (!isKitchenPrepStatus(order.status)) continue;
    activeOrderCount += 1;

    for (const item of order.items_summary) {
      const qty = Math.max(1, Math.round(Number(item.quantity ?? 1)));
      totalCupCount += qty;

      const modifiers: string[] = [];
      if (item.variant_label && item.variant_id && item.variant_id !== 'cup') {
        modifiers.push(item.variant_label);
      }
      if (item.temperature && item.temperature !== 'Ice') {
        modifiers.push(item.temperature);
      }
      if (item.sugar_level && item.sugar_level !== 'Normal Sugar' && item.sugar_level !== 'Normal') {
        modifiers.push(item.sugar_level);
      }
      if (Array.isArray(item.selected_addons) && item.selected_addons.length > 0) {
        for (const addon of item.selected_addons) {
          if (addon?.label) modifiers.push(addon.label);
        }
      }

      const modText = modifiers.length > 0 ? ` (${modifiers.join(', ')})` : '';
      const label = `${item.product_name}${modText}`;
      const key = label.toLowerCase();

      const existing = counts.get(key);
      if (existing) {
        existing.quantity += qty;
      } else {
        counts.set(key, { label, quantity: qty });
      }
    }
  }

  const entries: KitchenSummaryEntry[] = Array.from(counts.entries())
    .map(([key, val]) => ({
      key,
      label: val.label,
      quantity: val.quantity,
    }))
    .sort((a, b) => {
      if (b.quantity !== a.quantity) return b.quantity - a.quantity;
      return a.label.localeCompare(b.label);
    });

  const formattedText = entries
    .map((entry) => `${entry.quantity}x ${entry.label}`)
    .join(' · ');

  return {
    activeOrderCount,
    totalCupCount,
    entries,
    formattedText,
  };
}

/**
 * Builds a polite 1-click WhatsApp link to notify a customer about out-of-stock
 * flavor replacement or refund options.
 */
export function buildReplaceRefundWhatsAppUrl(
  rawPhone: string,
  orderCode: string,
  customerName: string,
  itemNames: readonly string[]
): string {
  const waPhone = toWhatsAppNumber(rawPhone);
  const safeName = customerName.trim() || 'Kak';
  const menuText =
    itemNames.length > 0
      ? itemNames.slice(0, 3).join(', ')
      : 'menu pesanan Kakak';
  const message = `Halo Kak ${safeName}, mohon maaf untuk pesanan Chescoffe ${orderCode} (${menuText}), stok bahan varian tersebut sedang habis di kedai. Apakah Kakak berkenan ganti ke varian rasa lain yang tersedia, atau kami proses refund penuh ya? Terima kasih atas pengertiannya.`;
  return `https://wa.me/${encodeURIComponent(waPhone)}?text=${encodeURIComponent(message)}`;
}
