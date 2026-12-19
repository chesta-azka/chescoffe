import {
  calculateHaversineDistanceKm,
  isValidCoordinate,
  type Coordinates,
} from '@/lib/shipping';
import { toWhatsAppNumber } from '@/lib/admin-utils';
import { LOYALTY_TARGET_STAMPS } from '@/lib/loyalty';
import {
  convertImageFileToWebp,
  isCloudinaryConfigured,
  optimizeCloudinaryUrl,
  uploadWebpToCloudinary,
} from '@/lib/imageToWebp';

export const DELIVERY_GEOFENCE_RADIUS_METERS = 100;

export interface GeofenceEvaluation {
  hasFix: boolean;
  distanceMeters: number | null;
  withinRadius: boolean;
  radiusMeters: number;
}

export interface LoyaltyCompletionUpdate {
  nextStamps: number;
  nextFreeDrinksAvailable: number;
  earnedFreeDrink: boolean;
}

/**
 * Calculates straight-line Haversine distance in whole meters between two coordinates.
 */
export function calculateDistanceMeters(
  origin: Coordinates,
  destination: Coordinates
): number {
  if (
    !isValidCoordinate(origin.lat, origin.lng) ||
    !isValidCoordinate(destination.lat, destination.lng)
  ) {
    return Number.POSITIVE_INFINITY;
  }
  const km = calculateHaversineDistanceKm(origin, destination);
  return Math.round(km * 1000);
}

/**
 * Evaluates whether the courier is within the mandatory 100m geofence radius
 * of the buyer's delivery pin.
 */
export function evaluateDeliveryGeofence(
  courier: Coordinates | null | undefined,
  customer: Coordinates | null | undefined,
  radiusMeters: number = DELIVERY_GEOFENCE_RADIUS_METERS
): GeofenceEvaluation {
  if (
    !courier ||
    !customer ||
    !isValidCoordinate(courier.lat, courier.lng) ||
    !isValidCoordinate(customer.lat, customer.lng)
  ) {
    return {
      hasFix: false,
      distanceMeters: null,
      withinRadius: false,
      radiusMeters,
    };
  }

  const distanceMeters = calculateDistanceMeters(courier, customer);
  return {
    hasFix: Number.isFinite(distanceMeters),
    distanceMeters: Number.isFinite(distanceMeters) ? distanceMeters : null,
    withinRadius: Number.isFinite(distanceMeters) && distanceMeters <= radiusMeters,
    radiusMeters,
  };
}

/**
 * 1-Click WA Template: "WA: Sedang OTW"
 * Auto-converts 08... -> 628... for wa.me links.
 */
export function buildCourierOtwWhatsAppLink(
  rawPhone: string,
  customerName: string,
  orderCode: string,
  trackUrl: string
): string {
  const waPhone = toWhatsAppNumber(rawPhone);
  const safeName = customerName.trim() || 'Pelanggan';
  const message = `Halo Kak ${safeName}, saya kurir Chescoffe. Pesanan ${orderCode} sedang meluncur ke alamat ya! Pantau posisi saya secara live di sini: ${trackUrl}`;
  return `https://wa.me/${encodeURIComponent(waPhone)}?text=${encodeURIComponent(message)}`;
}

/**
 * 1-Click WA Template: "WA: Sudah Sampai"
 * Auto-converts 08... -> 628... for wa.me links.
 */
export function buildCourierArrivedWhatsAppLink(
  rawPhone: string,
  customerName: string,
  orderCode: string
): string {
  const waPhone = toWhatsAppNumber(rawPhone);
  const safeName = customerName.trim() || 'Pelanggan';
  const message = `Halo Kak ${safeName}, pesanan Chescoffe ${orderCode} sudah sampai di lokasi ya. Terima kasih sudah order!`;
  return `https://wa.me/${encodeURIComponent(waPhone)}?text=${encodeURIComponent(message)}`;
}

/**
 * Computes next loyalty stamp state when an order completes (`SELESAI`).
 * Adds +1 stamp; if stamps reaches 10, resets stamps to 0 and adds +1 freeDrinksAvailable.
 */
export function computeNextLoyaltyAfterCompletedOrder(
  currentStamps: number,
  currentFreeDrinksAvailable: number
): LoyaltyCompletionUpdate {
  const safeStamps =
    Number.isFinite(currentStamps) && currentStamps >= 0
      ? Math.floor(currentStamps)
      : 0;
  const safeFree =
    Number.isFinite(currentFreeDrinksAvailable) && currentFreeDrinksAvailable >= 0
      ? Math.floor(currentFreeDrinksAvailable)
      : 0;

  const incremented = safeStamps + 1;
  if (incremented >= LOYALTY_TARGET_STAMPS) {
    const bonusDrinks = Math.floor(incremented / LOYALTY_TARGET_STAMPS);
    const remainder = incremented % LOYALTY_TARGET_STAMPS;
    return {
      nextStamps: remainder,
      nextFreeDrinksAvailable: safeFree + bonusDrinks,
      earnedFreeDrink: true,
    };
  }

  return {
    nextStamps: incremented,
    nextFreeDrinksAvailable: safeFree,
    earnedFreeDrink: false,
  };
}

/**
 * Client-side HTML5 Canvas WebP-only compressor for courier delivery proof photos.
 * Resizes to max 480px width and encodes as image/webp (<80KB target, raw <=5MB).
 */
export async function compressDeliveryProofImage(
  file: File
): Promise<{
  file: File;
  dataUrl: string;
  approxKb: number;
  width: number;
  height: number;
}> {
  const converted = await convertImageFileToWebp(file, 'proof');
  return {
    file: converted.file,
    dataUrl: converted.dataUrl,
    approxKb: converted.approxKb,
    width: converted.width,
    height: converted.height,
  };
}

/**
 * Validates strictly image/webp <= 500KB and uploads delivery proof to Cloudinary if configured,
 * retrying up to `maxAttempts` (default 3) on weak cellular signal before falling back cleanly
 * to the lightweight WebP data URL (<80KB) so proof photos are never lost.
 */
export async function resolveDeliveryProofPhotoUrl(
  compressedDataUrl: string,
  webpFile?: File | null,
  options?: {
    maxAttempts?: number;
    onAttempt?: (attempt: number, total: number) => void;
  }
): Promise<string> {
  if (!isCloudinaryConfigured()) {
    return compressedDataUrl;
  }

  let fileToUpload = webpFile ?? null;
  if (!fileToUpload) {
    try {
      const blob = await (await fetch(compressedDataUrl)).blob();
      if (blob.type.toLowerCase() !== 'image/webp') {
        return compressedDataUrl;
      }
      fileToUpload = new File([blob], 'delivery-proof.webp', {
        type: 'image/webp',
      });
    } catch {
      return compressedDataUrl;
    }
  }

  const maxAttempts = Math.max(1, Math.min(5, options?.maxAttempts ?? 3));
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      options?.onAttempt?.(attempt, maxAttempts);
      const uploaded = await uploadWebpToCloudinary(
        fileToUpload,
        'chescoffe/delivery-proofs'
      );
      return optimizeCloudinaryUrl(uploaded.url);
    } catch {
      if (attempt < maxAttempts) {
        const delayMs = 600 * attempt;
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }

  return compressedDataUrl;
}
