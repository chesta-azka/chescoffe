import {
  calculateHaversineDistanceKm,
  isValidCoordinate,
  type Coordinates,
} from '@/lib/shipping';
import { calculateBearingDegrees } from '@/lib/map-animation';
import { roundCoordinate } from '@/lib/tracking';

export const MAX_ACCEPTED_GPS_ACCURACY_METERS = 40;
export const MIN_COURIER_MOVEMENT_METERS = 3;
export const COURIER_REALTIME_MIN_MOVEMENT_METERS = 2;
export const COURIER_REALTIME_THROTTLE_MS = 1800;
export const NEARBY_ALARM_RADIUS_METERS = 200;

export interface RawCourierGpsSample {
  lat: number;
  lng: number;
  heading?: number | null;
  speed?: number | null;
  accuracy?: number | null;
  updatedAt?: number;
}

export interface SanitizedCourierGpsPoint {
  lat: number;
  lng: number;
  heading: number | null;
  speed: number | null;
  accuracy: number | null;
  updatedAt: number;
}

export type GpsFilterDecision =
  | {
      accepted: true;
      point: SanitizedCourierGpsPoint;
      distanceMeters: number | null;
    }
  | {
      accepted: false;
      reason: 'invalid_coords' | 'low_accuracy' | 'jitter_under_3m';
      accuracy: number | null;
      distanceMeters: number | null;
    };

/**
 * Pure jitter & accuracy filter for courier live GPS telemetry:
 * - Rejects invalid lat/lng coordinates.
 * - Rejects noisy readings when `accuracy > 40` meters.
 * - After the initial starting point (`prev !== null`), rejects tiny jitter jumps `< minMovementMeters`.
 * - Computes clockwise bearing from `prevAccepted` to `sample` when `sample.heading` is null/NaN.
 */
export function shouldAcceptCourierGpsPoint(
  prevAccepted: Coordinates | null,
  sample: RawCourierGpsSample,
  options?: {
    maxAccuracyMeters?: number;
    minMovementMeters?: number;
  }
): GpsFilterDecision {
  const maxAccuracy =
    options?.maxAccuracyMeters ?? MAX_ACCEPTED_GPS_ACCURACY_METERS;
  const minMovement =
    options?.minMovementMeters ?? MIN_COURIER_MOVEMENT_METERS;

  const rawAccuracy =
    typeof sample.accuracy === 'number' &&
    Number.isFinite(sample.accuracy) &&
    sample.accuracy >= 0
      ? Math.round(sample.accuracy * 10) / 10
      : null;

  if (!isValidCoordinate(sample.lat, sample.lng)) {
    return {
      accepted: false,
      reason: 'invalid_coords',
      accuracy: rawAccuracy,
      distanceMeters: null,
    };
  }

  if (rawAccuracy !== null && rawAccuracy > maxAccuracy) {
    return {
      accepted: false,
      reason: 'low_accuracy',
      accuracy: rawAccuracy,
      distanceMeters: null,
    };
  }

  const distanceMeters =
    prevAccepted && isValidCoordinate(prevAccepted.lat, prevAccepted.lng)
      ? calculateHaversineDistanceKm(prevAccepted, {
          lat: sample.lat,
          lng: sample.lng,
        }) * 1000
      : null;

  if (distanceMeters !== null && distanceMeters < minMovement) {
    return {
      accepted: false,
      reason: 'jitter_under_3m',
      accuracy: rawAccuracy,
      distanceMeters: Math.round(distanceMeters * 10) / 10,
    };
  }

  let heading: number | null =
    typeof sample.heading === 'number' && Number.isFinite(sample.heading)
      ? ((Math.round(sample.heading) % 360) + 360) % 360
      : null;

  if (
    heading === null &&
    prevAccepted &&
    isValidCoordinate(prevAccepted.lat, prevAccepted.lng) &&
    distanceMeters !== null &&
    distanceMeters >= minMovement
  ) {
    const computedBearing = calculateBearingDegrees(prevAccepted, {
      lat: sample.lat,
      lng: sample.lng,
    });
    heading = ((Math.round(computedBearing) % 360) + 360) % 360;
  }

  const speed =
    typeof sample.speed === 'number' &&
    Number.isFinite(sample.speed) &&
    sample.speed >= 0
      ? Math.round(sample.speed * 100) / 100
      : null;

  return {
    accepted: true,
    distanceMeters:
      distanceMeters !== null ? Math.round(distanceMeters * 10) / 10 : null,
    point: {
      lat: roundCoordinate(sample.lat, 5),
      lng: roundCoordinate(sample.lng, 5),
      heading,
      speed,
      accuracy: rawAccuracy,
      updatedAt:
        typeof sample.updatedAt === 'number' && Number.isFinite(sample.updatedAt)
          ? Math.round(sample.updatedAt)
          : Date.now(),
    },
  };
}

export interface NearbyAlarmEvaluation {
  withinRadius: boolean;
  distanceMeters: number | null;
}

/**
 * Evaluates whether the courier is within `< 200` meters of the buyer's pin.
 */
export function evaluateNearbyAlarmRadius(
  courier: Coordinates | null | undefined,
  customer: Coordinates | null | undefined,
  thresholdMeters: number = NEARBY_ALARM_RADIUS_METERS
): NearbyAlarmEvaluation {
  if (
    !courier ||
    !customer ||
    !isValidCoordinate(courier.lat, courier.lng) ||
    !isValidCoordinate(customer.lat, customer.lng)
  ) {
    return { withinRadius: false, distanceMeters: null };
  }

  const meters = Math.round(calculateHaversineDistanceKm(courier, customer) * 1000);
  return {
    withinRadius: Number.isFinite(meters) && meters < thresholdMeters,
    distanceMeters: Number.isFinite(meters) ? meters : null,
  };
}
