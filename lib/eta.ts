export const FULFILLMENT_PREF_STORAGE_KEY = 'chescoffe_fulfillment_pref';

export type FulfillmentMode = 'delivery' | 'pickup';

export interface SafeEtaInput {
  fulfillmentType: FulfillmentMode;
  status?: string | null;
  durationSeconds?: number | null;
  distanceKm?: number | null;
  extraDelayMinutes?: number | null;
}

export interface SafeEtaRange {
  minMinutes: number;
  maxMinutes: number;
  travelMinutes: number;
  label: string;
  shortLabel: string;
  mode: 'pickup' | 'preparing' | 'delivering';
}

/**
 * Resolves road travel duration in minutes from Mapbox/OSRM seconds,
 * falling back cleanly to 3 minutes per km when route duration is unavailable.
 */
export function resolveTravelMinutes(
  durationSeconds?: number | null,
  distanceKm?: number | null
): number {
  if (typeof durationSeconds === 'number' && Number.isFinite(durationSeconds) && durationSeconds > 0) {
    return Math.max(1, Math.round(durationSeconds / 60));
  }
  if (typeof distanceKm === 'number' && Number.isFinite(distanceKm) && distanceKm > 0) {
    return Math.max(3, Math.ceil(distanceKm * 3));
  }
  return 10;
}

/**
 * Computes a customer-safe ETA time range rounded to 5-minute multiples:
 * - Pick-Up: always "Siap diambil dalam 10–15 menit"
 * - On the way (KURIR_JALAN / DIANTAR_KURIR): travel range rounded to 5-min steps
 *   e.g. 12 min travel -> "Sekitar 10–15 menit lagi sampai"
 * - Checkout / Preparing: travel + 10–15 min brew buffer rounded to 5-min steps
 *   e.g. 12 min travel -> "Estimasi 25–35 menit"
 */
export function computeSafeEtaRange(input: SafeEtaInput): SafeEtaRange {
  const extraDelay =
    typeof input.extraDelayMinutes === 'number' &&
    Number.isFinite(input.extraDelayMinutes) &&
    input.extraDelayMinutes > 0
      ? Math.round(input.extraDelayMinutes)
      : 0;

  if (input.fulfillmentType === 'pickup') {
    const minM = 10 + extraDelay;
    const maxM = 15 + extraDelay;
    return {
      minMinutes: minM,
      maxMinutes: maxM,
      travelMinutes: 0,
      label: `Siap diambil dalam ${minM}–${maxM} menit`,
      shortLabel: `${minM}–${maxM} mnt`,
      mode: 'pickup',
    };
  }

  const travelMinutes = resolveTravelMinutes(input.durationSeconds, input.distanceKm);
  const normalizedStatus = (input.status || '').toUpperCase().trim();

  if (normalizedStatus === 'KURIR_JALAN' || normalizedStatus === 'DIANTAR_KURIR') {
    const minMinutes = Math.max(5, Math.floor(travelMinutes / 5) * 5) + extraDelay;
    const maxMinutes =
      Math.max(minMinutes + 5 - extraDelay, Math.ceil((travelMinutes + 3) / 5) * 5) +
      extraDelay;
    return {
      minMinutes,
      maxMinutes,
      travelMinutes,
      label: `Sekitar ${minMinutes}–${maxMinutes} menit lagi sampai`,
      shortLabel: `${minMinutes}–${maxMinutes} mnt`,
      mode: 'delivering',
    };
  }

  const minMinutes = Math.ceil((travelMinutes + 10) / 5) * 5 + extraDelay;
  const maxMinutes =
    Math.max(minMinutes + 10 - extraDelay, Math.ceil((travelMinutes + 15) / 5) * 5) +
    extraDelay;
  return {
    minMinutes,
    maxMinutes,
    travelMinutes,
    label: `Estimasi ${minMinutes}–${maxMinutes} menit`,
    shortLabel: `${minMinutes}–${maxMinutes} mnt`,
    mode: 'preparing',
  };
}

export function readFulfillmentPreference(): FulfillmentMode | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(FULFILLMENT_PREF_STORAGE_KEY);
    if (raw === 'delivery' || raw === 'pickup') return raw;
    return null;
  } catch {
    return null;
  }
}

export function saveFulfillmentPreference(mode: FulfillmentMode): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(FULFILLMENT_PREF_STORAGE_KEY, mode);
  } catch {
    // ignore storage errors
  }
}
