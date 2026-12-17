import {
  calculateHaversineDistanceKm,
  isValidCoordinate,
  type Coordinates,
} from '@/lib/shipping';
import { toWhatsAppNumber } from '@/lib/admin-utils';
import { LOYALTY_TARGET_STAMPS } from '@/lib/loyalty';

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
 * Client-side HTML5 Canvas image compressor for courier delivery proof photos.
 * Resizes to maxWidth (default 800px) and encodes as JPEG quality 0.6 (~50-80 KB).
 */
export async function compressDeliveryProofImage(
  file: File,
  maxWidth = 800,
  quality = 0.6
): Promise<{ dataUrl: string; approxKb: number; width: number; height: number }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Gagal membaca file gambar bukti pengantaran.'));
      el.src = objectUrl;
    });

    const scale = img.width > maxWidth ? maxWidth / img.width : 1;
    const targetWidth = Math.max(1, Math.round(img.width * scale));
    const targetHeight = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser tidak mendukung kompresi Canvas 2D.');
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetWidth, targetHeight);
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    const base64Body = dataUrl.split(',')[1] ?? '';
    const approxBytes = Math.round((base64Body.length * 3) / 4);
    const approxKb = Math.max(1, Math.round(approxBytes / 1024));

    return {
      dataUrl,
      approxKb,
      width: targetWidth,
      height: targetHeight,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Optionally uploads compressed delivery proof image to Cloudinary if client env vars are configured.
 * Otherwise returns the lightweight compressed JPEG data URL (~60-80 KB) for Firestore storage.
 */
export async function resolveDeliveryProofPhotoUrl(
  compressedDataUrl: string
): Promise<string> {
  const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME?.trim();
  const uploadPreset = process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET?.trim();
  if (!cloudName || !uploadPreset) {
    return compressedDataUrl;
  }

  try {
    const formData = new FormData();
    formData.append('file', compressedDataUrl);
    formData.append('upload_preset', uploadPreset);
    formData.append('folder', 'chescoffe/delivery-proofs');

    const res = await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`,
      {
        method: 'POST',
        body: formData,
      }
    );
    if (!res.ok) return compressedDataUrl;
    const json = (await res.json()) as { secure_url?: string };
    if (typeof json.secure_url === 'string' && json.secure_url.startsWith('https://')) {
      return json.secure_url;
    }
    return compressedDataUrl;
  } catch {
    return compressedDataUrl;
  }
}
