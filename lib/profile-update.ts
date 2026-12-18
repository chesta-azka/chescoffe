import { sanitizeAddressDetail, type AddressDetail } from './address';
import { isSafeProfilePhotoUrl } from './avatar';
import { sanitizeTextInput } from './security';
import { isValidIndonesianWhatsApp } from './shipping';

export interface SanitizedProfileUpdate {
  displayName?: string;
  phone?: string;
  photoURL?: string | null;
  address?: string;
  landmark?: string;
  addressDetail?: AddressDetail;
  savedLat?: number | null;
  savedLng?: number | null;
}

export type ProfileUpdateParseResult =
  | { ok: true; data: SanitizedProfileUpdate }
  | { ok: false; error: string };

/**
 * Strictly allowlists and sanitizes user-editable profile fields for `POST /api/profile/update`.
 * Sensitive loyalty/security fields (`stamps`, `freeDrinksAvailable`, `welcomeBonusClaimed`,
 * `welcomeClaimed`, `isBlacklisted`, `role`, `isAdmin`, `email`, `uid`) are NEVER accepted.
 */
export function sanitizeProfileUpdatePayload(
  rawBody: unknown
): ProfileUpdateParseResult {
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return { ok: false, error: 'Payload profil tidak valid.' };
  }

  const body = rawBody as Record<string, unknown>;
  const data: SanitizedProfileUpdate = {};

  if (body.displayName !== undefined) {
    if (typeof body.displayName !== 'string') {
      return { ok: false, error: 'Format nama lengkap tidak valid.' };
    }
    const cleanName = sanitizeTextInput(body.displayName, 100);
    if (cleanName.length < 2) {
      return {
        ok: false,
        error: 'Nama lengkap wajib diisi minimal 2 karakter.',
      };
    }
    data.displayName = cleanName;
  }

  if (body.phone !== undefined) {
    if (typeof body.phone !== 'string') {
      return { ok: false, error: 'Format nomor WhatsApp tidak valid.' };
    }
    const cleanPhone = body.phone.trim().slice(0, 24);
    if (cleanPhone.length > 0 && !isValidIndonesianWhatsApp(cleanPhone)) {
      return {
        ok: false,
        error:
          'Nomor WhatsApp harus diawali 08... atau 628... (10–14 digit).',
      };
    }
    data.phone = cleanPhone;
  }

  if (body.photoURL !== undefined) {
    if (body.photoURL === null || body.photoURL === '') {
      data.photoURL = null;
    } else if (
      typeof body.photoURL === 'string' &&
      isSafeProfilePhotoUrl(body.photoURL)
    ) {
      data.photoURL = body.photoURL.trim();
    } else {
      return { ok: false, error: 'URL foto profil tidak valid.' };
    }
  }

  if (body.address !== undefined) {
    if (typeof body.address !== 'string') {
      return { ok: false, error: 'Format alamat tidak valid.' };
    }
    data.address = sanitizeTextInput(body.address, 240);
  }

  if (body.landmark !== undefined) {
    if (typeof body.landmark !== 'string') {
      return { ok: false, error: 'Format patokan alamat tidak valid.' };
    }
    data.landmark = sanitizeTextInput(body.landmark, 180);
  }

  if (body.addressDetail !== undefined) {
    if (
      body.addressDetail !== null &&
      typeof body.addressDetail === 'object' &&
      !Array.isArray(body.addressDetail)
    ) {
      data.addressDetail = sanitizeAddressDetail(body.addressDetail);
    } else if (body.addressDetail !== null) {
      return { ok: false, error: 'Format detail alamat tidak valid.' };
    }
  }

  if (body.savedLat !== undefined) {
    if (body.savedLat === null) {
      data.savedLat = null;
    } else if (
      typeof body.savedLat === 'number' &&
      Number.isFinite(body.savedLat) &&
      body.savedLat >= -90 &&
      body.savedLat <= 90
    ) {
      data.savedLat = Number(body.savedLat.toFixed(6));
    } else {
      return { ok: false, error: 'Koordinat lintang tidak valid.' };
    }
  }

  if (body.savedLng !== undefined) {
    if (body.savedLng === null) {
      data.savedLng = null;
    } else if (
      typeof body.savedLng === 'number' &&
      Number.isFinite(body.savedLng) &&
      body.savedLng >= -180 &&
      body.savedLng <= 180
    ) {
      data.savedLng = Number(body.savedLng.toFixed(6));
    } else {
      return { ok: false, error: 'Koordinat bujur tidak valid.' };
    }
  }

  if (Object.keys(data).length === 0) {
    return {
      ok: false,
      error: 'Tidak ada data profil yang diubah.',
    };
  }

  return { ok: true, data };
}
