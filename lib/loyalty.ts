import { isEmailInAdminList, parseAdminEmailList } from './auth/admin-config';
import { sanitizeAddressDetail } from './address';
import type { UserLoyaltyProfile } from '../types';

export const LOYALTY_TARGET_STAMPS = 10;
export const LOYALTY_STARTER_STAMPS = 2;

export interface LoyaltyStampSlot {
  slotNumber: number;
  isFilled: boolean;
  isFreeBonus: boolean;
  isRewardSlot: boolean;
}

export interface LoyaltyProgressSummary {
  currentStamps: number;
  targetStamps: number;
  remainingStamps: number;
  freeDrinksAvailable: number;
  progressPercent: number;
  progressText: string;
  slots: LoyaltyStampSlot[];
}

export function deriveFallbackDisplayName(email?: string | null): string {
  if (!email || !email.includes('@')) return 'Member Chescoffe';
  const prefix = email.split('@')[0]?.trim();
  if (!prefix) return 'Member Chescoffe';
  return prefix
    .replace(/[._-]+/g, ' ')
    .split(' ')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
    .slice(0, 60);
}

export function isFirebaseUserEmailVerified(
  user:
    | {
        emailVerified?: boolean;
        providerData?: ReadonlyArray<{ providerId?: string | null }>;
      }
    | null
    | undefined
): boolean {
  if (!user) return false;
  if (user.emailVerified === true) return true;
  if (
    Array.isArray(user.providerData) &&
    user.providerData.some((p) => p?.providerId === 'google.com')
  ) {
    return true;
  }
  return false;
}

/**
 * Creates the exact initial Firestore payload for a brand-new `users/{uid}` document.
 * Always initializes stamps at 0; the 2-stamp welcome bonus is claimed server-side
 * after WhatsApp verification via `/api/loyalty/claim-welcome` (1 phone = 1 bonus).
 */
export function buildInitialUserProfileData(input: {
  email?: string | null;
  displayName?: string | null;
  emailVerified?: boolean;
}): {
  email: string;
  displayName: string;
  stamps: number;
  freeDrinksAvailable: number;
  welcomeBonusClaimed: boolean;
  emailVerified: boolean;
} {
  const cleanEmail = (input.email || '').trim().toLowerCase();
  const cleanName =
    (input.displayName || '').trim().slice(0, 80) ||
    deriveFallbackDisplayName(cleanEmail);
  const verified = input.emailVerified !== false;

  return {
    email: cleanEmail,
    displayName: cleanName,
    stamps: 0,
    freeDrinksAvailable: 0,
    welcomeBonusClaimed: false,
    emailVerified: verified,
  };
}

export function normalizeLoyaltyProfile(
  uid: string,
  raw: Record<string, unknown> | null | undefined,
  fallback?: {
    email?: string | null;
    displayName?: string | null;
    emailVerified?: boolean;
    photoURL?: string | null;
  }
): UserLoyaltyProfile {
  const base = buildInitialUserProfileData({
    email:
      typeof raw?.email === 'string' && raw.email.trim()
        ? raw.email
        : fallback?.email,
    displayName:
      typeof raw?.displayName === 'string' && raw.displayName.trim()
        ? raw.displayName
        : fallback?.displayName,
    emailVerified: fallback?.emailVerified,
  });

  const rawStamps =
    typeof raw?.stamps === 'number' && Number.isFinite(raw.stamps)
      ? Math.max(0, Math.floor(raw.stamps))
      : base.stamps;

  const rawFreeDrinks =
    typeof raw?.freeDrinksAvailable === 'number' &&
    Number.isFinite(raw.freeDrinksAvailable)
      ? Math.max(0, Math.floor(raw.freeDrinksAvailable))
      : 0;

  return {
    uid,
    email: base.email,
    displayName: base.displayName,
    stamps: rawStamps,
    freeDrinksAvailable: rawFreeDrinks,
    welcomeBonusClaimed:
      raw?.welcomeBonusClaimed === true || rawStamps >= LOYALTY_STARTER_STAMPS,
    phone: typeof raw?.phone === 'string' ? raw.phone.slice(0, 24) : '',
    address: typeof raw?.address === 'string' ? raw.address.slice(0, 240) : '',
    landmark: typeof raw?.landmark === 'string' ? raw.landmark.slice(0, 180) : '',
    addressDetail:
      raw?.addressDetail && typeof raw.addressDetail === 'object'
        ? sanitizeAddressDetail(raw.addressDetail)
        : undefined,
    savedLat:
      typeof raw?.savedLat === 'number' && Number.isFinite(raw.savedLat)
        ? raw.savedLat
        : null,
    savedLng:
      typeof raw?.savedLng === 'number' && Number.isFinite(raw.savedLng)
        ? raw.savedLng
        : null,
    photoURL:
      typeof raw?.photoURL === 'string' && raw.photoURL.trim()
        ? raw.photoURL.trim()
        : fallback?.photoURL || null,
    emailVerified:
      typeof raw?.emailVerified === 'boolean'
        ? raw.emailVerified
        : base.emailVerified,
    createdAt:
      typeof raw?.createdAt === 'string' ? raw.createdAt : null,
  };
}

export function computeLoyaltyProgress(
  stamps: number,
  freeDrinksAvailable = 0,
  isEmailVerified = true,
  welcomeBonusClaimed?: boolean
): LoyaltyProgressSummary {
  const safeStamps =
    isEmailVerified && Number.isFinite(stamps)
      ? Math.max(0, Math.floor(stamps))
      : 0;
  const safeFreeDrinks =
    isEmailVerified && Number.isFinite(freeDrinksAvailable)
      ? Math.max(0, Math.floor(freeDrinksAvailable))
      : 0;

  const currentStamps = Math.min(safeStamps, LOYALTY_TARGET_STAMPS);
  const remainingStamps = Math.max(0, LOYALTY_TARGET_STAMPS - currentStamps);
  const progressPercent = Math.round(
    (currentStamps / LOYALTY_TARGET_STAMPS) * 100
  );
  const hasBonusUnlocked =
    isEmailVerified &&
    (welcomeBonusClaimed === true || currentStamps >= LOYALTY_STARTER_STAMPS);

  let progressText: string;
  if (!isEmailVerified) {
    progressText =
      'Verifikasi email Anda untuk klaim 2 Stempel Awal Gratis & diskon member 10%.';
  } else if (safeFreeDrinks > 0) {
    progressText = `${currentStamps}/${LOYALTY_TARGET_STAMPS} Stempel — Anda punya ${safeFreeDrinks} Kopi Gratis siap dinikmati!`;
  } else if (remainingStamps === 0) {
    progressText = `${LOYALTY_TARGET_STAMPS}/${LOYALTY_TARGET_STAMPS} Stempel — Selamat! 1 Kopi Gratis siap diklaim!`;
  } else if (currentStamps === 0 && !hasBonusUnlocked) {
    progressText =
      'Verifikasi nomor WhatsApp Anda untuk klaim 2 Stempel Awal Gratis!';
  } else {
    progressText = `${currentStamps}/${LOYALTY_TARGET_STAMPS} Stempel — ${remainingStamps} pesanan lagi untuk 1 Kopi Gratis!`;
  }

  const slots: LoyaltyStampSlot[] = Array.from(
    { length: LOYALTY_TARGET_STAMPS },
    (_, idx) => {
      const slotNumber = idx + 1;
      return {
        slotNumber,
        isFilled: slotNumber <= currentStamps,
        isFreeBonus: hasBonusUnlocked && slotNumber <= LOYALTY_STARTER_STAMPS,
        isRewardSlot: slotNumber === LOYALTY_TARGET_STAMPS,
      };
    }
  );

  return {
    currentStamps,
    targetStamps: LOYALTY_TARGET_STAMPS,
    remainingStamps,
    freeDrinksAvailable: safeFreeDrinks,
    progressPercent,
    progressText,
    slots,
  };
}


/**
 * Anti-OSINT auth error mapper:
 * - Login failures ALWAYS return a single generic message ("Email atau password salah")
 *   so attackers cannot enumerate whether an email address is registered.
 * - Rate-limit and network failures surface safe actionable messages.
 */
export function mapAuthErrorToGenericMessage(
  errorCode: string,
  mode: 'login' | 'register' | 'reset' | 'google'
): string {
  const code = (errorCode || '').trim();

  if (code === 'auth/too-many-requests') {
    return 'Terlalu banyak percobaan. Silakan tunggu beberapa menit lalu coba lagi.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Koneksi internet terganggu. Periksa jaringan Anda lalu coba kembali.';
  }

  if (mode === 'login') {
    // Strictly uniform message for invalid-credential, user-not-found, wrong-password, invalid-email
    return 'Email atau password salah';
  }

  if (mode === 'register') {
    if (code === 'auth/weak-password') {
      return 'Password terlalu lemah. Gunakan minimal 6 karakter kombinasi huruf dan angka.';
    }
    if (code === 'auth/invalid-email') {
      return 'Format alamat email tidak valid.';
    }
    // Generic message on email-already-in-use or other failures to minimize account enumeration
    return 'Pendaftaran tidak dapat diproses. Periksa kembali email Anda atau coba masuk.';
  }

  if (mode === 'google') {
    if (
      code === 'auth/popup-closed-by-user' ||
      code === 'auth/cancelled-popup-request'
    ) {
      return '';
    }
    if (code === 'auth/unauthorized-domain') {
      return 'Domain ini belum terdaftar di Authorized Domains Firebase.';
    }
    if (code === 'auth/popup-blocked') {
      return 'Popup login diblokir oleh browser. Izinkan popup lalu coba lagi.';
    }
    return 'Gagal masuk dengan Google. Silakan coba kembali.';
  }

  return 'Permintaan tidak dapat diproses saat ini. Silakan coba kembali.';
}

/**
 * Validates that a redirect target is strictly an internal relative path (anti open-redirect).
 * Admins are always routed to `/admin`.
 */
export function resolvePostAuthRedirect(
  userEmail: string | null | undefined,
  requestedRedirect?: string | null,
  adminEmailEnv?: string | null
): string {
  const adminList = parseAdminEmailList(
    adminEmailEnv ?? process.env.NEXT_PUBLIC_ADMIN_EMAIL
  );
  if (isEmailInAdminList(userEmail, adminList)) {
    return '/admin';
  }

  if (
    typeof requestedRedirect === 'string' &&
    requestedRedirect.startsWith('/') &&
    !requestedRedirect.startsWith('//') &&
    !requestedRedirect.startsWith('/\\') &&
    !requestedRedirect.startsWith('/login') &&
    !requestedRedirect.startsWith('/admin') &&
    !requestedRedirect.startsWith('/kurir')
  ) {
    return requestedRedirect;
  }

  return '/';
}
