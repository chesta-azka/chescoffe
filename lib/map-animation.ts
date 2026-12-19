import {
  calculateHaversineDistanceKm,
  isValidCoordinate,
  type Coordinates,
} from '@/lib/shipping';

export type MapStyleMode = 'day' | 'night';

export const DYNAMIC_ROUTE_REFRESH_MS = 20_000;
export const DYNAMIC_ROUTE_DEVIATION_METERS = 50;

export function easeOutCubic(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return 1 - (1 - clamped) ** 3;
}

export function lerpCoordinates(
  from: Coordinates,
  to: Coordinates,
  rawProgress: number
): Coordinates {
  const t = easeOutCubic(rawProgress);
  return {
    lat: from.lat + (to.lat - from.lat) * t,
    lng: from.lng + (to.lng - from.lng) * t,
  };
}

export function normalizeAngleDegrees(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  return ((deg % 360) + 360) % 360;
}

/**
 * Interpolates between two compass bearings [0, 360) along the shortest angular arc.
 */
export function lerpAngleDegrees(
  fromDeg: number,
  toDeg: number,
  rawProgress: number
): number {
  const t = easeOutCubic(rawProgress);
  const start = normalizeAngleDegrees(fromDeg);
  const end = normalizeAngleDegrees(toDeg);
  let delta = end - start;
  if (delta > 180) delta -= 360;
  if (delta < -180) delta += 360;
  return normalizeAngleDegrees(start + delta * t);
}

/**
 * Computes clockwise compass bearing in degrees [0, 360) from `from` to `to`
 * using equirectangular projection suitable for local delivery distances.
 */
export function calculateBearingDegrees(
  from: Coordinates,
  to: Coordinates
): number {
  const dLat = to.lat - from.lat;
  const meanLatRad = ((from.lat + to.lat) / 2) * (Math.PI / 180);
  const dLng = (to.lng - from.lng) * Math.cos(meanLatRad);

  if (Math.abs(dLat) < 1e-8 && Math.abs(dLng) < 1e-8) {
    return 0;
  }

  const rad = Math.atan2(dLng, dLat);
  const deg = (rad * 180) / Math.PI;
  return ((deg % 360) + 360) % 360;
}

export function hasSignificantMovement(
  from: Coordinates,
  to: Coordinates,
  epsilonDegrees: number = 0.000015
): boolean {
  return (
    Math.abs(to.lat - from.lat) > epsilonDegrees ||
    Math.abs(to.lng - from.lng) > epsilonDegrees
  );
}

/**
 * Automatically selects Mapbox Day (`light-v11`) before 18:00 local time
 * and Night (`dark-v11`) from 18:00 onward until 05:59.
 */
export function resolveMapboxStyleMode(date: Date = new Date()): MapStyleMode {
  const hour = date.getHours();
  return hour >= 18 || hour < 6 ? 'night' : 'day';
}

export function getMapboxStyleUrl(mode: MapStyleMode): string {
  return mode === 'night'
    ? 'mapbox://styles/mapbox/dark-v11'
    : 'mapbox://styles/mapbox/light-v11';
}

/**
 * Determines whether the live courier->customer route polyline should be re-fetched:
 * - True on initial load (`lastOrigin === null` or `lastFetchAtMs === null`)
 * - True after 20 seconds (`DYNAMIC_ROUTE_REFRESH_MS`)
 * - True when courier has deviated > 50 meters from previous route origin
 */
export function shouldRefreshDynamicRoute(input: {
  lastOrigin: Coordinates | null;
  currentOrigin: Coordinates;
  lastFetchAtMs: number | null;
  nowMs: number;
  intervalMs?: number;
  deviationMeters?: number;
}): boolean {
  if (!isValidCoordinate(input.currentOrigin.lat, input.currentOrigin.lng)) {
    return false;
  }
  if (!input.lastOrigin || input.lastFetchAtMs === null) {
    return true;
  }
  const interval = input.intervalMs ?? DYNAMIC_ROUTE_REFRESH_MS;
  if (input.nowMs - input.lastFetchAtMs >= interval) {
    return true;
  }
  const deviationThreshold =
    input.deviationMeters ?? DYNAMIC_ROUTE_DEVIATION_METERS;
  const movedMeters =
    calculateHaversineDistanceKm(input.lastOrigin, input.currentOrigin) * 1000;
  return movedMeters > deviationThreshold;
}
