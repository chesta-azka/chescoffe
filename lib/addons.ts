import type {
  IceLevelOption,
  ProductOption,
  ProductVariantId,
  SugarLevelOption,
  TemperatureOption,
} from '@/types';

/**
 * Single source of truth for Chescoffe customization options, paid add-ons,
 * and Zona 1 free-shipping threshold (shared strictly between client & server).
 *
 * SECURITY: Server-side checkout MUST always resolve add-on prices exclusively
 * from PAID_ADDONS_MAP here and NEVER trust prices submitted by the browser.
 */
export const FREE_SHIPPING_THRESHOLD = 35000;

export const SUGAR_LEVEL_OPTIONS: readonly SugarLevelOption[] = [
  'Normal Sugar',
  'Less Sugar',
  'No Sugar',
];

export const ICE_LEVEL_OPTIONS: readonly IceLevelOption[] = [
  'Normal Ice',
  'Less Ice',
  'No Ice',
];

export const PAID_ADDONS: readonly ProductOption[] = [
  {
    id: 'extra_shot',
    label: 'Extra Espresso Shot',
    price_delta: 4000,
    type: 'addon',
    is_available: true,
  },
  {
    id: 'oat_milk',
    label: 'Ganti Oat Milk',
    price_delta: 5000,
    type: 'addon',
    is_available: true,
  },
  {
    id: 'cheese_foam',
    label: 'Extra Cream / Cheese Foam',
    price_delta: 4000,
    type: 'addon',
    is_available: true,
  },
];

const LEGACY_ADDON_ID_ALIASES: Readonly<Record<string, string>> = {
  'extra-espresso': 'extra_shot',
  'oat-milk': 'oat_milk',
  'cheese-foam': 'cheese_foam',
};

export const PAID_ADDONS_MAP: ReadonlyMap<string, ProductOption> = new Map(
  PAID_ADDONS.map((addon) => [addon.id, addon])
);

export function normalizeSugarLevel(raw: unknown): SugarLevelOption {
  if (typeof raw !== 'string') return 'Normal Sugar';
  const trimmed = raw.trim();
  if (trimmed === 'Less Sugar') return 'Less Sugar';
  if (trimmed === 'No Sugar') return 'No Sugar';
  if (trimmed === 'Normal' || trimmed === 'Normal Sugar') return 'Normal Sugar';
  return 'Normal Sugar';
}

export function normalizeIceLevel(
  raw: unknown,
  variantId: ProductVariantId = 'cup',
  temperature: TemperatureOption = 'Ice'
): IceLevelOption | undefined {
  // Ice level applies exclusively to iced Cup drinks
  if (variantId !== 'cup' || temperature === 'Hot') {
    return undefined;
  }
  if (typeof raw !== 'string') return 'Normal Ice';
  const trimmed = raw.trim();
  if (trimmed === 'Less Ice') return 'Less Ice';
  if (trimmed === 'No Ice') return 'No Ice';
  if (trimmed === 'Pisah Es') return 'Pisah Es';
  if (trimmed === 'Normal' || trimmed === 'Normal Ice') return 'Normal Ice';
  return 'Normal Ice';
}

/**
 * Resolves and prices add-ons strictly against the authoritative PAID_ADDONS list.
 * Unknown IDs, non-strings, and forged client prices are completely ignored.
 */
export function resolveServerAddons(rawAddonIds: unknown): {
  addons: ProductOption[];
  totalDelta: number;
} {
  if (!Array.isArray(rawAddonIds)) {
    return { addons: [], totalDelta: 0 };
  }

  const seen = new Set<string>();
  const addons: ProductOption[] = [];
  let totalDelta = 0;

  for (const rawEntry of rawAddonIds) {
    if (addons.length >= PAID_ADDONS.length) break;
    const rawId =
      typeof rawEntry === 'string'
        ? rawEntry.trim()
        : typeof rawEntry === 'object' &&
            rawEntry !== null &&
            typeof (rawEntry as { id?: unknown }).id === 'string'
          ? ((rawEntry as { id: string }).id).trim()
          : '';
    if (!rawId) continue;

    const canonicalId = LEGACY_ADDON_ID_ALIASES[rawId] ?? rawId;
    if (seen.has(canonicalId)) continue;

    const official = PAID_ADDONS_MAP.get(canonicalId);
    if (!official) continue;

    seen.add(canonicalId);
    addons.push({ ...official });
    totalDelta += official.price_delta;
  }

  return { addons, totalDelta };
}

export interface FreeShippingProgress {
  threshold: number;
  current: number;
  remaining: number;
  percent: number;
  unlocked: boolean;
}

export function calculateFreeShippingProgress(
  subtotal: number,
  threshold: number = FREE_SHIPPING_THRESHOLD
): FreeShippingProgress {
  const safeThreshold =
    Number.isFinite(threshold) && threshold > 0
      ? Math.round(threshold)
      : FREE_SHIPPING_THRESHOLD;
  const safeCurrent =
    Number.isFinite(subtotal) && subtotal > 0 ? Math.round(subtotal) : 0;
  const remaining = Math.max(0, safeThreshold - safeCurrent);
  const unlocked = safeCurrent >= safeThreshold;
  const percent = unlocked
    ? 100
    : Math.min(100, Math.max(0, Math.round((safeCurrent / safeThreshold) * 100)));

  return {
    threshold: safeThreshold,
    current: safeCurrent,
    remaining,
    percent,
    unlocked,
  };
}
