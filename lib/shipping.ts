export const OUTLET_LAT = -6.378635;
export const OUTLET_LNG = 106.633501;

export const MAX_DELIVERY_KM = 15.0;
export const INNER_ZONE_MAX_KM = 1.0;
export const INNER_ZONE_FLAT_FEE = 3000;
export const PER_KM_FEE = 5000;
export const HAVERSINE_ROAD_FACTOR = 1.3;

export interface Coordinates {
  lat: number;
  lng: number;
}

export interface RouteDistanceResult {
  distanceKm: number;
  durationMinutes: number | null;
  source: 'osrm' | 'haversine_fallback';
}

export interface ShippingCalculation {
  distanceKm: number;
  billableKm: number;
  inRange: boolean;
  shippingFee: number;
  zoneLabel: string;
  outOfRangeMessage: string | null;
}

export function isValidCoordinate(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

/**
 * Great-circle Haversine distance in kilometers between two lat/lng points.
 */
export function calculateHaversineDistanceKm(
  from: Coordinates,
  to: Coordinates
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const dLat = toRad(to.lat - from.lat);
  const dLng = toRad(to.lng - from.lng);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(from.lat)) *
      Math.cos(toRad(to.lat)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return earthRadiusKm * c;
}

/**
 * Estimates road distance using Haversine * 1.3 when OSRM is unavailable.
 */
export function estimateRoadDistanceFallbackKm(destination: Coordinates): number {
  const straightKm = calculateHaversineDistanceKm(
    { lat: OUTLET_LAT, lng: OUTLET_LNG },
    destination
  );
  return Math.round(straightKm * HAVERSINE_ROAD_FACTOR * 100) / 100;
}

/**
 * Fetches actual driving route distance in km from OSRM Public Routing API,
 * falling back to Haversine * 1.3 if OSRM times out or fails.
 */
export async function fetchRouteDistanceKm(
  destination: Coordinates,
  timeoutMs = 5000
): Promise<RouteDistanceResult> {
  if (!isValidCoordinate(destination.lat, destination.lng)) {
    throw new Error('Koordinat tujuan tidak valid.');
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${OUTLET_LNG},${OUTLET_LAT};${destination.lng},${destination.lat}?overview=false`;
    const response = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
      },
      cache: 'no-store',
    });

    if (!response.ok) {
      throw new Error(`OSRM HTTP ${response.status}`);
    }

    const data = (await response.json()) as {
      code?: string;
      routes?: Array<{ distance?: number; duration?: number }>;
    };

    const route = data.routes?.[0];
    if (
      data.code !== 'Ok' ||
      !route ||
      typeof route.distance !== 'number' ||
      !Number.isFinite(route.distance)
    ) {
      throw new Error('Invalid OSRM route payload');
    }

    const distanceKm = Math.round((route.distance / 1000) * 100) / 100;
    const durationMinutes =
      typeof route.duration === 'number' && Number.isFinite(route.duration)
        ? Math.max(1, Math.round(route.duration / 60))
        : null;

    return {
      distanceKm,
      durationMinutes,
      source: 'osrm',
    };
  } catch {
    const fallbackKm = estimateRoadDistanceFallbackKm(destination);
    return {
      distanceKm: fallbackKm,
      durationMinutes: Math.max(3, Math.round((fallbackKm / 22) * 60)),
      source: 'haversine_fallback',
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

export interface ShippingFeeConfig {
  innerZoneFlatFee?: number;
  perKmFee?: number;
  maxDeliveryKm?: number;
}

/**
 * Chescoffe official shipping fee rules:
 * - <= 1.0 km: Flat Rp 3.000 (Zona Dalam)
 * - > 1.0 km and <= 15.0 km: Math.ceil(distanceKm) * 5.000
 * - > 15.0 km: Out of delivery range
 */
export function calculateShippingCost(
  distanceKm: number,
  feeConfig?: ShippingFeeConfig
): ShippingCalculation {
  const maxKm =
    typeof feeConfig?.maxDeliveryKm === 'number' &&
    Number.isFinite(feeConfig.maxDeliveryKm) &&
    feeConfig.maxDeliveryKm > 0
      ? feeConfig.maxDeliveryKm
      : MAX_DELIVERY_KM;
  const innerFlat =
    typeof feeConfig?.innerZoneFlatFee === 'number' &&
    Number.isFinite(feeConfig.innerZoneFlatFee) &&
    feeConfig.innerZoneFlatFee >= 0
      ? Math.round(feeConfig.innerZoneFlatFee)
      : INNER_ZONE_FLAT_FEE;
  const perKm =
    typeof feeConfig?.perKmFee === 'number' &&
    Number.isFinite(feeConfig.perKmFee) &&
    feeConfig.perKmFee >= 0
      ? Math.round(feeConfig.perKmFee)
      : PER_KM_FEE;

  const safeDistance =
    Number.isFinite(distanceKm) && distanceKm >= 0
      ? Math.round(distanceKm * 100) / 100
      : 0;

  if (safeDistance > maxKm) {
    return {
      distanceKm: safeDistance,
      billableKm: Math.ceil(safeDistance),
      inRange: false,
      shippingFee: 0,
      zoneLabel: 'Di Luar Jangkauan',
      outOfRangeMessage: `Lokasi pengiriman (${safeDistance.toFixed(1)} km) melebihi batas maksimal ${maxKm.toFixed(0)} km dari outlet Chescoffe.`,
    };
  }

  if (safeDistance <= INNER_ZONE_MAX_KM) {
    return {
      distanceKm: safeDistance,
      billableKm: 1,
      inRange: true,
      shippingFee: innerFlat,
      zoneLabel: 'Zona Dalam (≤ 1 km)',
      outOfRangeMessage: null,
    };
  }

  const billableKm = Math.ceil(safeDistance);
  return {
    distanceKm: safeDistance,
    billableKm,
    inRange: true,
    shippingFee: billableKm * perKm,
    zoneLabel: `${billableKm} km × Rp ${perKm.toLocaleString('id-ID')}`,
    outOfRangeMessage: null,
  };
}

/**
 * Validates Indonesian WhatsApp phone format starting with 08... or 628...
 */
export function normalizeIndonesianPhone(input: string): string {
  return input.replace(/[\s\-().+]/g, '');
}

export function isValidIndonesianWhatsApp(input: string): boolean {
  const digits = normalizeIndonesianPhone(input);
  return /^(08|628)\d{8,12}$/.test(digits);
}

/**
 * Formats distance cleanly in km (e.g. 2.4 -> "2.4 km").
 */
export function formatDistanceKm(distanceKm: number): string {
  const safe = Number.isFinite(distanceKm) && distanceKm >= 0 ? distanceKm : 0;
  return `${safe.toFixed(1)} km`;
}

/**
 * Generates readable unique order code like "CHES-8492A".
 */
export function generateChescoffeOrderCode(): string {
  const digits = Math.floor(1000 + Math.random() * 9000);
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const suffix = letters[Math.floor(Math.random() * letters.length)];
  return `CHES-${digits}${suffix}`;
}
