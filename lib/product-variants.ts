import type {
  AdminProduct,
  AdminProductVariant,
  Product,
  ProductCategory,
  ProductVariant,
  ProductVariantId,
  ProductVariantType,
} from '@/types';

export const VARIANT_IDS: readonly ProductVariantId[] = [
  'cup',
  '250ml',
  '1liter',
] as const;

export const VARIANT_META: Record<
  ProductVariantId,
  { type: ProductVariantType; defaultLabel: string; shortLabel: string }
> = {
  cup: {
    type: 'CUP',
    defaultLabel: 'Cup',
    shortLabel: 'Cup',
  },
  '250ml': {
    type: 'BOTTLE_250',
    defaultLabel: 'Botol 250ml',
    shortLabel: '250ml',
  },
  '1liter': {
    type: 'LITER_1',
    defaultLabel: '1 Liter — Paling Hemat',
    shortLabel: '1 Liter',
  },
};

const COMPLEMENTARY_GALLERY_IMAGES = [
  '/images/hero-editorial-coffee.jpg',
  '/images/coffee-aren-latte.jpg',
  '/images/coffee-spanish-latte.jpg',
  '/images/coffee-cold-brew.jpg',
];

/**
 * Strips all non-digit characters so numeric text inputs (type="text" inputMode="numeric")
 * keep raw digit strings cleanly without cursor jumps.
 */
export function sanitizeNumericDigits(raw: string): string {
  return raw.replace(/\D/g, '');
}

/**
 * Parses a raw digit string into a free non-negative integer price (>= 0).
 * Returns null if blank, negative, NaN, or exceeds Rp 100.000.000.
 */
export function parseFreePriceString(raw: string): number | null {
  const cleaned = sanitizeNumericDigits(raw);
  if (!cleaned) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0 || num > 100_000_000) return null;
  return Math.round(num);
}

function isValidImagePath(url: string): boolean {
  const trimmed = url.trim();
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
 * Ensures every product exposes 2 to 4 sanitized image URLs so the
 * Swipeable Image Gallery always works cleanly even on legacy single-photo products.
 */
export function normalizeProductImages(
  rawImages: unknown,
  fallbackPrimaryUrl?: string
): string[] {
  const candidates: string[] = [];
  if (Array.isArray(rawImages)) {
    for (const entry of rawImages) {
      if (typeof entry === 'string' && isValidImagePath(entry)) {
        const clean = entry.trim();
        if (!candidates.includes(clean)) {
          candidates.push(clean);
        }
      }
      if (candidates.length >= 4) break;
    }
  }

  const primary =
    typeof fallbackPrimaryUrl === 'string' && isValidImagePath(fallbackPrimaryUrl)
      ? fallbackPrimaryUrl.trim()
      : '/images/coffee-aren-latte.jpg';

  if (!candidates.includes(primary)) {
    candidates.unshift(primary);
  }

  for (const extra of COMPLEMENTARY_GALLERY_IMAGES) {
    if (candidates.length >= 2) break;
    if (!candidates.includes(extra)) {
      candidates.push(extra);
    }
  }

  return candidates.slice(0, 4);
}

/**
 * Generates sensible default 3-size variants (Cup, Botol 250ml, 1 Liter)
 * for legacy products that only define base_price & stock.
 */
export function buildDefaultVariantsForProduct(params: {
  category: ProductCategory;
  basePrice: number;
  stock: number;
  isAvailable: boolean;
}): ProductVariant[] {
  const safeBase = Math.max(0, Math.round(params.basePrice || 0));
  const safeStock = Math.max(0, Math.round(params.stock || 0));
  const available = params.isAvailable && safeStock > 0;

  if (params.category === 'Literan') {
    const price1L = safeBase > 0 ? safeBase : 98000;
    const price250 = Math.max(25000, Math.round((price1L * 0.36) / 1000) * 1000);
    return [
      {
        id: 'cup',
        type: 'CUP',
        label: VARIANT_META.cup.defaultLabel,
        price: Math.max(20000, Math.round((price1L * 0.28) / 1000) * 1000),
        compareAtPrice: null,
        stock: 0,
        isAvailable: false,
      },
      {
        id: '250ml',
        type: 'BOTTLE_250',
        label: VARIANT_META['250ml'].defaultLabel,
        price: price250,
        compareAtPrice: price250 + 4000,
        stock: available ? Math.max(5, Math.min(25, safeStock)) : 0,
        isAvailable: available,
      },
      {
        id: '1liter',
        type: 'LITER_1',
        label: VARIANT_META['1liter'].defaultLabel,
        price: price1L,
        compareAtPrice: Math.round((price1L * 1.15) / 1000) * 1000,
        stock: safeStock,
        isAvailable: available,
      },
    ];
  }

  const cupPrice = safeBase > 0 ? safeBase : 28000;
  const bottle250Price = Math.round((cupPrice * 1.4) / 1000) * 1000;
  const liter1Price = Math.round((cupPrice * 3.2) / 1000) * 1000;

  return [
    {
      id: 'cup',
      type: 'CUP',
      label: VARIANT_META.cup.defaultLabel,
      price: cupPrice,
      compareAtPrice: null,
      stock: safeStock,
      isAvailable: available,
    },
    {
      id: '250ml',
      type: 'BOTTLE_250',
      label: VARIANT_META['250ml'].defaultLabel,
      price: bottle250Price,
      compareAtPrice: Math.round((cupPrice * 1.6) / 1000) * 1000,
      stock: available ? Math.max(1, Math.min(30, safeStock)) : 0,
      isAvailable: available,
    },
    {
      id: '1liter',
      type: 'LITER_1',
      label: VARIANT_META['1liter'].defaultLabel,
      price: liter1Price,
      compareAtPrice: Math.round((cupPrice * 3.8) / 1000) * 1000,
      stock: available ? Math.max(1, Math.min(15, safeStock)) : 0,
      isAvailable: available,
    },
  ];
}

export function inferVariantId(
  rawId: unknown,
  category?: ProductCategory
): ProductVariantId {
  if (rawId === 'cup' || rawId === '250ml' || rawId === '1liter') {
    return rawId;
  }
  if (typeof rawId === 'string') {
    const upper = rawId.trim().toUpperCase();
    if (upper === 'CUP') return 'cup';
    if (upper === 'BOTTLE_250' || upper === '250ML') return '250ml';
    if (upper === 'LITER_1' || upper === '1LITER' || upper === '1L') {
      return '1liter';
    }
  }
  return category === 'Literan' ? '1liter' : 'cup';
}

export function isSealedBottleVariant(
  variantId: ProductVariantId | undefined,
  category?: ProductCategory
): boolean {
  const resolved = inferVariantId(variantId, category);
  return resolved === '250ml' || resolved === '1liter';
}

/**
 * Strips any `hpp` field from a variant object via explicit field allowlisting.
 */
export function stripVariantHpp(variant: Partial<AdminProductVariant>): ProductVariant {
  const id = inferVariantId(variant.id ?? variant.type);
  const meta = VARIANT_META[id];
  const price =
    typeof variant.price === 'number' && Number.isFinite(variant.price)
      ? Math.max(0, Math.round(variant.price))
      : 0;
  const compareAt =
    typeof variant.compareAtPrice === 'number' &&
    Number.isFinite(variant.compareAtPrice) &&
    variant.compareAtPrice > price
      ? Math.round(variant.compareAtPrice)
      : null;
  const stock =
    typeof variant.stock === 'number' && Number.isFinite(variant.stock)
      ? Math.max(0, Math.round(variant.stock))
      : 0;

  return {
    id,
    type: meta.type,
    label:
      typeof variant.label === 'string' && variant.label.trim()
        ? variant.label.trim().slice(0, 60)
        : meta.defaultLabel,
    price,
    compareAtPrice: compareAt,
    stock,
    isAvailable: Boolean(variant.isAvailable) && stock > 0,
  };
}

export function normalizePublicVariants(
  rawVariants: unknown,
  fallback: {
    category: ProductCategory;
    basePrice: number;
    stock: number;
    isAvailable: boolean;
  }
): ProductVariant[] {
  if (!Array.isArray(rawVariants) || rawVariants.length === 0) {
    return buildDefaultVariantsForProduct(fallback);
  }

  const byId = new Map<ProductVariantId, ProductVariant>();
  for (const entry of rawVariants) {
    if (!entry || typeof entry !== 'object') continue;
    const cleaned = stripVariantHpp(entry as Partial<AdminProductVariant>);
    byId.set(cleaned.id, cleaned);
  }

  if (byId.size === 0) {
    return buildDefaultVariantsForProduct(fallback);
  }

  const defaults = buildDefaultVariantsForProduct(fallback);
  return VARIANT_IDS.map((vid) => {
    const existing = byId.get(vid);
    if (existing) return existing;
    const def = defaults.find((d) => d.id === vid)!;
    return { ...def, stock: 0, isAvailable: false };
  });
}

/**
 * Strips all secret HPP fields from a product before sending to buyers/public APIs.
 */
export function stripProductHpp(
  product:
    | Product
    | AdminProduct
    | (Partial<Omit<Product, 'variants'>> & {
        id: string;
        variants?: Array<Partial<AdminProductVariant>>;
      })
): Product {
  const category: ProductCategory =
    product.category === 'Coffee' ||
    product.category === 'Non-Coffee' ||
    product.category === 'Literan'
      ? product.category
      : 'Coffee';
  const basePrice =
    typeof product.base_price === 'number' && Number.isFinite(product.base_price)
      ? Math.max(0, Math.round(product.base_price))
      : 0;
  const fallbackStock =
    typeof product.stock === 'number' && Number.isFinite(product.stock)
      ? Math.max(0, Math.round(product.stock))
      : product.is_available === false
        ? 0
        : 50;
  const isAvailable = product.is_available !== false;

  const images = normalizeProductImages(product.images, product.image_url);
  const variants = normalizePublicVariants(product.variants, {
    category,
    basePrice,
    stock: fallbackStock,
    isAvailable,
  });

  const activeVariants = variants.filter((v) => v.isAvailable && v.stock > 0);
  const totalVariantStock = variants.reduce((sum, v) => sum + v.stock, 0);
  const lowestPrice =
    activeVariants.length > 0
      ? Math.min(...activeVariants.map((v) => v.price))
      : variants[0]?.price ?? basePrice;

  return {
    id: product.id,
    name: product.name ?? 'Menu Chescoffe',
    slug: product.slug ?? product.id,
    description: product.description ?? '',
    category,
    base_price: lowestPrice,
    image_url: images[0],
    images,
    variants,
    is_available: activeVariants.length > 0 && isAvailable,
    stock: totalVariantStock,
    is_featured: Boolean(product.is_featured),
    sort_order: Number(product.sort_order ?? 99),
    allowed_temperatures:
      Array.isArray(product.allowed_temperatures) &&
      product.allowed_temperatures.length > 0
        ? product.allowed_temperatures
        : ['Ice', 'Hot'],
    allowed_sugar_levels:
      Array.isArray(product.allowed_sugar_levels) &&
      product.allowed_sugar_levels.length > 0
        ? product.allowed_sugar_levels
        : ['Normal', 'Less Sugar', 'No Sugar'],
    addons: Array.isArray(product.addons) ? product.addons : [],
    ...(product.created_at ? { created_at: product.created_at } : {}),
    ...(product.updated_at ? { updated_at: product.updated_at } : {}),
  };
}

export function calculateDiscountPercent(
  price: number,
  compareAtPrice?: number | null
): number | null {
  if (
    typeof compareAtPrice !== 'number' ||
    !Number.isFinite(compareAtPrice) ||
    !Number.isFinite(price) ||
    compareAtPrice <= price ||
    compareAtPrice <= 0
  ) {
    return null;
  }
  const pct = Math.round(((compareAtPrice - price) / compareAtPrice) * 100);
  return pct >= 1 && pct <= 99 ? pct : null;
}

export function calculateVariantMargin(
  price: number,
  hpp: number
): { profit: number; marginPercent: number } {
  const safePrice = Number.isFinite(price) ? Math.max(0, Math.round(price)) : 0;
  const safeHpp = Number.isFinite(hpp) ? Math.max(0, Math.round(hpp)) : 0;
  const profit = safePrice - safeHpp;
  const marginPercent =
    safePrice > 0 ? Math.round((profit / safePrice) * 100) : 0;
  return { profit, marginPercent };
}

export function getDefaultVariantForProduct(product: Product): ProductVariant {
  const variants = normalizePublicVariants(product.variants, {
    category: product.category,
    basePrice: product.base_price,
    stock: product.stock ?? 50,
    isAvailable: product.is_available,
  });
  return (
    variants.find((v) => v.isAvailable && v.stock > 0) ??
    variants[0]
  );
}

export function getLowestAvailableVariantPrice(product: Product): number {
  const variants = normalizePublicVariants(product.variants, {
    category: product.category,
    basePrice: product.base_price,
    stock: product.stock ?? 50,
    isAvailable: product.is_available,
  });
  const active = variants.filter((v) => v.isAvailable && v.stock > 0);
  if (active.length > 0) {
    return Math.min(...active.map((v) => v.price));
  }
  return product.base_price;
}

export function getBestVariantDiscountPercent(product: Product): number | null {
  const variants = normalizePublicVariants(product.variants, {
    category: product.category,
    basePrice: product.base_price,
    stock: product.stock ?? 50,
    isAvailable: product.is_available,
  });
  let best = 0;
  for (const v of variants) {
    if (!v.isAvailable || v.stock <= 0) continue;
    const pct = calculateDiscountPercent(v.price, v.compareAtPrice);
    if (pct && pct > best) best = pct;
  }
  return best > 0 ? best : null;
}

export function buildDefaultHppMap(
  variants: ProductVariant[]
): Record<ProductVariantId, number> {
  const map: Record<ProductVariantId, number> = {
    cup: 0,
    '250ml': 0,
    '1liter': 0,
  };
  for (const v of variants) {
    map[v.id] = Math.round(v.price * 0.42);
  }
  return map;
}

export function parseAdminVariantsPayload(
  rawVariants: unknown
):
  | {
      ok: true;
      publicVariants: ProductVariant[];
      hppByVariant: Record<ProductVariantId, number>;
      totalStock: number;
      lowestAvailablePrice: number;
    }
  | { ok: false; error: string } {
  if (!Array.isArray(rawVariants) || rawVariants.length === 0) {
    return { ok: false, error: 'Minimal 1 varian ukuran harus diisi.' };
  }

  const byId = new Map<
    ProductVariantId,
    { variant: ProductVariant; hpp: number }
  >();

  for (const entry of rawVariants) {
    if (!entry || typeof entry !== 'object') continue;
    const raw = entry as Record<string, unknown>;
    const id = inferVariantId(raw.id ?? raw.type);
    const meta = VARIANT_META[id];

    const price = Number(raw.price ?? 0);
    if (!Number.isFinite(price) || price < 0 || price > 10000000) {
      return {
        ok: false,
        error: `Harga jual varian ${meta.shortLabel} tidak valid.`,
      };
    }

    const hpp = Number(raw.hpp ?? 0);
    if (!Number.isFinite(hpp) || hpp < 0 || hpp > 10000000) {
      return {
        ok: false,
        error: `Harga modal (HPP) varian ${meta.shortLabel} tidak valid.`,
      };
    }

    const stock = Number(raw.stock ?? 0);
    if (
      !Number.isFinite(stock) ||
      !Number.isInteger(stock) ||
      stock < 0 ||
      stock > 10000
    ) {
      return {
        ok: false,
        error: `Stok varian ${meta.shortLabel} harus bilangan bulat 0–10000.`,
      };
    }

    const rawCompareAt =
      raw.compareAtPrice !== undefined &&
      raw.compareAtPrice !== null &&
      raw.compareAtPrice !== ''
        ? Number(raw.compareAtPrice)
        : null;
    if (
      rawCompareAt !== null &&
      (!Number.isFinite(rawCompareAt) || rawCompareAt < 0 || rawCompareAt > 10000000)
    ) {
      return {
        ok: false,
        error: `Harga coret varian ${meta.shortLabel} tidak valid.`,
      };
    }

    const roundedPrice = Math.round(price);
    const compareAtPrice =
      rawCompareAt !== null && Math.round(rawCompareAt) > roundedPrice
        ? Math.round(rawCompareAt)
        : null;
    const roundedStock = Math.round(stock);
    const isAvailable =
      typeof raw.isAvailable === 'boolean'
        ? raw.isAvailable && roundedStock > 0
        : roundedStock > 0;

    const label =
      typeof raw.label === 'string' && raw.label.trim()
        ? raw.label.trim().slice(0, 60)
        : meta.defaultLabel;

    byId.set(id, {
      variant: {
        id,
        type: meta.type,
        label,
        price: roundedPrice,
        compareAtPrice,
        stock: roundedStock,
        isAvailable,
      },
      hpp: Math.round(hpp),
    });
  }

  const publicVariants: ProductVariant[] = VARIANT_IDS.map((vid) => {
    const found = byId.get(vid);
    if (found) return found.variant;
    const meta = VARIANT_META[vid];
    return {
      id: vid,
      type: meta.type,
      label: meta.defaultLabel,
      price: 0,
      compareAtPrice: null,
      stock: 0,
      isAvailable: false,
    };
  });

  const hppByVariant: Record<ProductVariantId, number> = {
    cup: byId.get('cup')?.hpp ?? 0,
    '250ml': byId.get('250ml')?.hpp ?? 0,
    '1liter': byId.get('1liter')?.hpp ?? 0,
  };

  const totalStock = publicVariants.reduce((sum, v) => sum + v.stock, 0);
  const activeVariants = publicVariants.filter(
    (v) => v.isAvailable && v.stock > 0 && v.price >= 0
  );
  const lowestAvailablePrice =
    activeVariants.length > 0
      ? Math.min(...activeVariants.map((v) => v.price))
      : Math.min(...publicVariants.map((v) => v.price));

  return {
    ok: true,
    publicVariants,
    hppByVariant,
    totalStock,
    lowestAvailablePrice,
  };
}
