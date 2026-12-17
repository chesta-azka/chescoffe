import {
  fetchRouteDistanceKm,
  OUTLET_LAT,
  OUTLET_LNG,
  type RouteDistanceResult,
} from '@/lib/shipping';
import { isSealedBottleVariant } from '@/lib/product-variants';
import type { ProductCategory, ProductVariantId } from '@/types';

export const MAX_DELIVERY_RANGE_KM = 20.0;
export const ZONE_1_MAX_KM = 8.0;
export const ZONE_1_FREE_SHIPPING_RADIUS_KM = 4.0;
export const ZONE_1_FREE_SHIPPING_MIN_SUBTOTAL = 35000;
export const ZONE_1_FLAT_FEE = 3000;
export const ZONE_2_MAX_KM = 15.0;
export const ZONE_3_MAX_KM = 20.0;
export const ZONE_3_MIN_SUBTOTAL = 100000;
export const PER_KM_BEYOND_4KM_RATE = 1900;
export const SEPARATE_ICE_MIN_DISTANCE_KM = 5.0;

export const DEFAULT_PICKUP_GATE = {
  name: 'Gerbang Utama Cluster Sukamulya',
  lat: OUTLET_LAT,
  lng: OUTLET_LNG,
};

export type DeliveryZoneId =
  | 'PICKUP'
  | 'ZONE_1'
  | 'ZONE_2'
  | 'ZONE_3'
  | 'OUT_OF_RANGE';

export type DeliveryBlockReason =
  | 'OUT_OF_RANGE'
  | 'CUP_NOT_ALLOWED'
  | 'MIN_SUBTOTAL_ZONE_3'
  | null;

export interface DeliveryRuleItemInput {
  variant_id?: ProductVariantId;
  category?: ProductCategory;
  quantity?: number;
}

export interface DeliveryEvaluation {
  fulfillmentType: 'delivery' | 'pickup';
  zone: DeliveryZoneId;
  zoneLabel: string;
  distanceKm: number;
  billableKm: number;
  inRange: boolean;
  canCheckout: boolean;
  shippingFee: number;
  baseShippingFee: number;
  freeShippingThresholdSubsidy: number;
  hasCupItem: boolean;
  separateIceEligible: boolean;
  sealedBottlesOnly: boolean;
  minSubtotalRequired: number;
  blockedReason: DeliveryBlockReason;
  blockingMessage: string | null;
  codAllowed: boolean;
}

export function roundToNearest500(amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return Math.round(amount / 500) * 500;
}

export function evaluateDeliveryRules(params: {
  fulfillmentType: 'delivery' | 'pickup';
  distanceKm: number;
  subtotal: number;
  items: readonly DeliveryRuleItemInput[];
}): DeliveryEvaluation {
  const safeDistance =
    Number.isFinite(params.distanceKm) && params.distanceKm >= 0
      ? Math.round(params.distanceKm * 100) / 100
      : 0;
  const safeSubtotal =
    Number.isFinite(params.subtotal) && params.subtotal >= 0
      ? Math.round(params.subtotal)
      : 0;

  const hasCupItem = params.items.some(
    (item) => !isSealedBottleVariant(item.variant_id, item.category)
  );

  // Pick-Up Gerbang Cluster: Always Rp 0, all variants allowed, QRIS only
  if (params.fulfillmentType === 'pickup') {
    return {
      fulfillmentType: 'pickup',
      zone: 'PICKUP',
      zoneLabel: 'Ambil di Gerbang Cluster (Gratis Ongkir)',
      distanceKm: 0,
      billableKm: 0,
      inRange: true,
      canCheckout: true,
      shippingFee: 0,
      baseShippingFee: 0,
      freeShippingThresholdSubsidy: 0,
      hasCupItem,
      separateIceEligible: false,
      sealedBottlesOnly: false,
      minSubtotalRequired: 0,
      blockedReason: null,
      blockingMessage: null,
      codAllowed: false,
    };
  }

  // > 20 km: Out of range
  if (safeDistance > MAX_DELIVERY_RANGE_KM) {
    return {
      fulfillmentType: 'delivery',
      zone: 'OUT_OF_RANGE',
      zoneLabel: 'Di Luar Jangkauan (> 20 km)',
      distanceKm: safeDistance,
      billableKm: Math.ceil(safeDistance),
      inRange: false,
      canCheckout: false,
      shippingFee: 0,
      baseShippingFee: 0,
      freeShippingThresholdSubsidy: 0,
      hasCupItem,
      separateIceEligible: false,
      sealedBottlesOnly: true,
      minSubtotalRequired: 0,
      blockedReason: 'OUT_OF_RANGE',
      blockingMessage:
        'Maaf, alamat di luar jangkauan pengantaran (maks. 20 km). Anda tetap bisa memilih opsi Ambil di Gerbang.',
      codAllowed: true,
    };
  }

  // Zona 1: 0 - 8 km
  if (safeDistance <= ZONE_1_MAX_KM) {
    let baseShippingFee = 0;
    let shippingFee = 0;
    let freeShippingThresholdSubsidy = 0;
    let zoneLabel = 'Zona 1 (0–8 km)';

    if (safeDistance <= ZONE_1_FREE_SHIPPING_RADIUS_KM) {
      baseShippingFee = ZONE_1_FLAT_FEE;
      if (safeSubtotal >= ZONE_1_FREE_SHIPPING_MIN_SUBTOTAL) {
        shippingFee = 0;
        freeShippingThresholdSubsidy = ZONE_1_FLAT_FEE;
        zoneLabel = 'Zona 1 (≤ 4 km · Gratis Ongkir min. Rp 35rb)';
      } else {
        shippingFee = ZONE_1_FLAT_FEE;
        zoneLabel = 'Zona 1 (≤ 4 km · Flat Rp 3.000)';
      }
    } else {
      const extraKm = Math.max(1, Math.ceil(safeDistance - 4));
      baseShippingFee = roundToNearest500(extraKm * PER_KM_BEYOND_4KM_RATE);
      shippingFee = baseShippingFee;
      zoneLabel = `Zona 1 (${safeDistance.toFixed(1)} km · 4.1–8 km)`;
    }

    return {
      fulfillmentType: 'delivery',
      zone: 'ZONE_1',
      zoneLabel,
      distanceKm: safeDistance,
      billableKm: Math.max(1, Math.ceil(safeDistance)),
      inRange: true,
      canCheckout: true,
      shippingFee,
      baseShippingFee,
      freeShippingThresholdSubsidy,
      hasCupItem,
      separateIceEligible:
        safeDistance > SEPARATE_ICE_MIN_DISTANCE_KM && hasCupItem,
      sealedBottlesOnly: false,
      minSubtotalRequired: 0,
      blockedReason: null,
      blockingMessage: null,
      codAllowed: true,
    };
  }

  // Beyond 8 km: formula roundToNearest500(Math.ceil(distanceKm - 4) * 1900)
  const extraKm = Math.max(1, Math.ceil(safeDistance - 4));
  const fee = roundToNearest500(extraKm * PER_KM_BEYOND_4KM_RATE);

  // Zona 2: 8.1 - 15 km (Sealed Bottles Only)
  if (safeDistance <= ZONE_2_MAX_KM) {
    const blockedByCup = hasCupItem;
    return {
      fulfillmentType: 'delivery',
      zone: 'ZONE_2',
      zoneLabel: `Zona 2 (${safeDistance.toFixed(1)} km · Botol Segel)`,
      distanceKm: safeDistance,
      billableKm: Math.ceil(safeDistance),
      inRange: true,
      canCheckout: !blockedByCup,
      shippingFee: fee,
      baseShippingFee: fee,
      freeShippingThresholdSubsidy: 0,
      hasCupItem,
      separateIceEligible: false,
      sealedBottlesOnly: true,
      minSubtotalRequired: 0,
      blockedReason: blockedByCup ? 'CUP_NOT_ALLOWED' : null,
      blockingMessage: blockedByCup
        ? 'Menu Cup hanya tersedia maks. 8 km agar kesegaran terjaga. Ganti ke ukuran 250ml / 1 Liter yuk!'
        : null,
      codAllowed: true,
    };
  }

  // Zona 3: 15.1 - 20 km (Sealed Bottles Only + Min Subtotal Rp 100.000)
  if (hasCupItem) {
    return {
      fulfillmentType: 'delivery',
      zone: 'ZONE_3',
      zoneLabel: `Zona 3 (${safeDistance.toFixed(1)} km · Borongan Botol)`,
      distanceKm: safeDistance,
      billableKm: Math.ceil(safeDistance),
      inRange: true,
      canCheckout: false,
      shippingFee: fee,
      baseShippingFee: fee,
      freeShippingThresholdSubsidy: 0,
      hasCupItem,
      separateIceEligible: false,
      sealedBottlesOnly: true,
      minSubtotalRequired: ZONE_3_MIN_SUBTOTAL,
      blockedReason: 'CUP_NOT_ALLOWED',
      blockingMessage:
        'Menu Cup hanya tersedia maks. 8 km agar kesegaran terjaga. Ganti ke ukuran 250ml / 1 Liter yuk!',
      codAllowed: true,
    };
  }

  const belowMinSubtotal = safeSubtotal < ZONE_3_MIN_SUBTOTAL;
  return {
    fulfillmentType: 'delivery',
    zone: 'ZONE_3',
    zoneLabel: `Zona 3 (${safeDistance.toFixed(1)} km · Min. Rp 100rb)`,
    distanceKm: safeDistance,
    billableKm: Math.ceil(safeDistance),
    inRange: true,
    canCheckout: !belowMinSubtotal,
    shippingFee: fee,
    baseShippingFee: fee,
    freeShippingThresholdSubsidy: 0,
    hasCupItem,
    separateIceEligible: false,
    sealedBottlesOnly: true,
    minSubtotalRequired: ZONE_3_MIN_SUBTOTAL,
    blockedReason: belowMinSubtotal ? 'MIN_SUBTOTAL_ZONE_3' : null,
    blockingMessage: belowMinSubtotal
      ? 'Untuk jarak 15–20 km, minimal belanja Rp 100.000 agar pengantaran tetap optimal.'
      : null,
    codAllowed: true,
  };
}

export async function evaluateRealRoadDeliveryRules(params: {
  fulfillmentType: 'delivery' | 'pickup';
  lat: number;
  lng: number;
  subtotal: number;
  items: readonly DeliveryRuleItemInput[];
  timeoutMs?: number;
}): Promise<{
  route: RouteDistanceResult;
  evaluation: DeliveryEvaluation;
}> {
  if (params.fulfillmentType === 'pickup') {
    const evaluation = evaluateDeliveryRules({
      fulfillmentType: 'pickup',
      distanceKm: 0,
      subtotal: params.subtotal,
      items: params.items,
    });
    return {
      route: {
        distanceKm: 0,
        durationMinutes: 0,
        durationSeconds: 0,
        source: 'haversine_fallback',
      },
      evaluation,
    };
  }

  const route = await fetchRouteDistanceKm(
    { lat: params.lat, lng: params.lng },
    params.timeoutMs ?? 4000
  );
  const evaluation = evaluateDeliveryRules({
    fulfillmentType: 'delivery',
    distanceKm: route.distanceKm,
    subtotal: params.subtotal,
    items: params.items,
  });

  return { route, evaluation };
}
