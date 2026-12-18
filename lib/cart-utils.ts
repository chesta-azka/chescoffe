import type {
  CartItem,
  IceLevelOption,
  Product,
  ProductOption,
  ProductVariant,
  ProductVariantId,
  SugarLevelOption,
  TemperatureOption,
} from '@/types';
import { getDefaultVariantForProduct, inferVariantId, VARIANT_META } from '@/lib/product-variants';
import {
  normalizeIceLevel,
  normalizeSugarLevel,
  PAID_ADDONS,
} from '@/lib/addons';

export const MEMBER_DISCOUNT_RATE = 0.1;

export const DEFAULT_ADDONS: ProductOption[] = PAID_ADDONS.map((addon) => ({
  ...addon,
}));

export interface CartPricingSummary {
  itemCount: number;
  subtotal: number;
  discountRate: number;
  discountAmount: number;
  finalTotal: number;
}

/**
 * Formats integer IDR currency with Indonesian dot thousands separator.
 * Example: 28000 -> "Rp 28.000"
 */
export function formatRupiah(amount: number): string {
  const safeAmount = Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0;
  const formatted = safeAmount.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `Rp ${formatted}`;
}

/**
 * Formats compact addon delta. Example: 5000 -> "+5.000"
 */
export function formatPriceDelta(delta: number): string {
  const safeDelta = Number.isFinite(delta) ? Math.max(0, Math.round(delta)) : 0;
  const formatted = safeDelta.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `+${formatted}`;
}

/**
 * Calculates unit price for a customized drink (base price + sum of selected add-ons).
 */
export function calculateUnitPrice(
  basePrice: number,
  selectedAddons: Pick<ProductOption, 'price_delta'>[]
): number {
  const addonTotal = selectedAddons.reduce(
    (sum, addon) => sum + Math.max(0, Math.round(addon.price_delta)),
    0
  );
  return Math.max(0, Math.round(basePrice)) + addonTotal;
}

/**
 * Generates a deterministic cart item key so identical customizations merge cleanly.
 */
export function createCartItemKey(params: {
  productId: string;
  variantId?: ProductVariantId;
  temperature: TemperatureOption;
  sugarLevel: SugarLevelOption;
  iceLevel?: IceLevelOption;
  selectedAddons: Pick<ProductOption, 'id'>[];
  note: string;
}): string {
  const addonIds = [...params.selectedAddons]
    .map((addon) => addon.id)
    .sort()
    .join(',');
  const normalizedNote = params.note.trim().toLowerCase();
  const variantKey = params.variantId ?? 'cup';
  const normalizedSugar = normalizeSugarLevel(params.sugarLevel);
  const iceKey = params.iceLevel ?? '';
  return `${params.productId}::${variantKey}::${params.temperature}::${normalizedSugar}::${iceKey}::${addonIds}::${normalizedNote}`;
}

/**
 * Builds a validated CartItem from a Product and user customization selections.
 */
export function buildCartItem(params: {
  product: Product;
  variant?: ProductVariant;
  variantId?: ProductVariantId;
  temperature: TemperatureOption;
  sugarLevel: SugarLevelOption;
  iceLevel?: IceLevelOption;
  selectedAddons: ProductOption[];
  note: string;
  quantity?: number;
}): CartItem {
  const quantity = Math.max(1, Math.min(99, Math.round(params.quantity ?? 1)));
  const cleanedNote = params.note.trim().slice(0, 140);
  const sortedAddons = [...params.selectedAddons].sort((a, b) =>
    a.id.localeCompare(b.id)
  );

  const resolvedVariant =
    params.variant ??
    (params.variantId && Array.isArray(params.product.variants)
      ? params.product.variants.find((v) => v.id === params.variantId)
      : undefined) ??
    (Array.isArray(params.product.variants) && params.product.variants.length > 0
      ? getDefaultVariantForProduct(params.product)
      : undefined);

  const variantId =
    resolvedVariant?.id ??
    inferVariantId(params.variantId, params.product.category);
  const variantMeta = VARIANT_META[variantId];
  const basePrice =
    resolvedVariant && Number.isFinite(resolvedVariant.price) && resolvedVariant.price > 0
      ? resolvedVariant.price
      : params.product.base_price;

  const normalizedSugar = normalizeSugarLevel(params.sugarLevel);
  const resolvedIce = normalizeIceLevel(
    params.iceLevel,
    variantId,
    params.temperature
  );
  const unitPrice = calculateUnitPrice(basePrice, sortedAddons);

  return {
    cart_item_id: createCartItemKey({
      productId: params.product.id,
      variantId,
      temperature: params.temperature,
      sugarLevel: normalizedSugar,
      iceLevel: resolvedIce,
      selectedAddons: sortedAddons,
      note: cleanedNote,
    }),
    product_id: params.product.id,
    product_name: params.product.name,
    product_image: params.product.images?.[0] || params.product.image_url,
    category: params.product.category,
    variant_id: variantId,
    variant_type: resolvedVariant?.type ?? variantMeta.type,
    variant_label: resolvedVariant?.label ?? variantMeta.defaultLabel,
    base_price: basePrice,
    temperature: params.temperature,
    sugar_level: normalizedSugar,
    ...(resolvedIce ? { ice_level: resolvedIce } : {}),
    selected_addons: sortedAddons,
    note: cleanedNote,
    quantity,
    unit_price: unitPrice,
    line_total: unitPrice * quantity,
  };
}

/**
 * Adds or merges an item into an existing cart array immutably.
 */
export function mergeCartItem(items: CartItem[], incomingItem: CartItem): CartItem[] {
  const existingIndex = items.findIndex(
    (item) => item.cart_item_id === incomingItem.cart_item_id
  );

  if (existingIndex === -1) {
    return [...items, incomingItem];
  }

  return items.map((item, idx) => {
    if (idx !== existingIndex) return item;
    const nextQty = Math.min(99, item.quantity + incomingItem.quantity);
    return {
      ...item,
      quantity: nextQty,
      line_total: item.unit_price * nextQty,
    };
  });
}

/**
 * Updates quantity for a cart item; removes the item if quantity <= 0.
 */
export function updateCartItemQuantity(
  items: CartItem[],
  cartItemId: string,
  nextQuantity: number
): CartItem[] {
  if (nextQuantity <= 0) {
    return items.filter((item) => item.cart_item_id !== cartItemId);
  }

  const clamped = Math.min(99, Math.round(nextQuantity));
  return items.map((item) =>
    item.cart_item_id === cartItemId
      ? {
          ...item,
          quantity: clamped,
          line_total: item.unit_price * clamped,
        }
      : item
  );
}

/**
 * Computes cart totals with automatic 10% Member discount when authenticated.
 */
export function calculateCartPricing(
  items: CartItem[],
  isMember: boolean,
  customMemberRate: number = MEMBER_DISCOUNT_RATE
): CartPricingSummary {
  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = items.reduce((sum, item) => sum + item.unit_price * item.quantity, 0);
  const discountRate = isMember ? customMemberRate : 0;
  const discountAmount = isMember ? Math.round(subtotal * discountRate) : 0;
  const finalTotal = Math.max(0, subtotal - discountAmount);

  return {
    itemCount,
    subtotal,
    discountRate,
    discountAmount,
    finalTotal,
  };
}

/**
 * Generates a short readable order code like "CHS-4821".
 */
export function generateOrderCode(): string {
  const num = Math.floor(1000 + Math.random() * 9000);
  return `CHS-${num}`;
}

/**
 * Formats a concise human-readable summary of drink customization options.
 */
export function formatItemOptionsSummary(
  item: Pick<
    CartItem,
    'variant_label' | 'temperature' | 'sugar_level' | 'ice_level' | 'selected_addons'
  >
): string {
  const parts: string[] = [];
  if (item.variant_label) {
    parts.push(item.variant_label);
  }
  parts.push(item.temperature, normalizeSugarLevel(item.sugar_level));
  if (item.ice_level) {
    parts.push(item.ice_level);
  }
  if (item.selected_addons.length > 0) {
    parts.push(item.selected_addons.map((addon) => addon.label).join(', '));
  }
  return parts.join(' · ');
}
