'use client';

import { doc, getDoc } from 'firebase/firestore';
import { updateProfile, type User } from 'firebase/auth';
import { db } from '@/lib/firebase/client';
import {
  buildInitialUserProfileData,
  isFirebaseUserEmailVerified,
  normalizeLoyaltyProfile,
} from '@/lib/loyalty';
import { sanitizeTextInput } from '@/lib/security';
import { sanitizeAddressDetail, type AddressDetail } from '@/lib/address';
import { isSafeProfilePhotoUrl } from '@/lib/avatar';
import type { UserLoyaltyProfile } from '@/types';

/**
 * Fetches or initializes `users/{uid}` via the authenticated server endpoint
 * (`GET /api/profile/update`, powered by `firebase-admin`), with a read-only
 * client Firestore fallback if offline. Never performs direct browser writes
 * to `users/{uid}` so strict Firestore security rules are never tripped.
 */
export async function ensureUserLoyaltyProfile(
  firebaseUser: User,
  overrideDisplayName?: string
): Promise<UserLoyaltyProfile> {
  const verified = isFirebaseUserEmailVerified(firebaseUser);
  const initialData = buildInitialUserProfileData({
    email: firebaseUser.email,
    displayName: overrideDisplayName || firebaseUser.displayName,
    emailVerified: verified,
  });

  // 1. Primary path: server-verified profile hydration via firebase-admin
  try {
    const idToken = await firebaseUser.getIdToken();
    if (idToken) {
      const res = await fetch('/api/profile/update', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
        cache: 'no-store',
      });
      if (res.ok) {
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          profile?: UserLoyaltyProfile;
        };
        if (data.ok && data.profile) {
          return data.profile;
        }
      }
    }
  } catch {
    // Graceful fallback below
  }

  // 2. Fallback read-only Firestore check
  if (db) {
    try {
      const userRef = doc(db, 'users', firebaseUser.uid);
      const existingSnap = await getDoc(userRef);
      if (existingSnap.exists()) {
        return normalizeLoyaltyProfile(
          firebaseUser.uid,
          existingSnap.data() as Record<string, unknown>,
          {
            email: firebaseUser.email,
            displayName: overrideDisplayName || firebaseUser.displayName,
            emailVerified: verified,
            photoURL: firebaseUser.photoURL,
          }
        );
      }
    } catch {
      // Fall through to safe local defaults
    }
  }

  return {
    uid: firebaseUser.uid,
    ...initialData,
    phone: '',
    address: '',
    landmark: '',
    photoURL: firebaseUser.photoURL || null,
    createdAt: null,
  };
}

export interface ProfileUpdateInput {
  displayName: string;
  phone: string;
  address: string;
  landmark: string;
  addressDetail?: AddressDetail;
  savedLat?: number | null;
  savedLng?: number | null;
  photoURL?: string | null;
}

/**
 * Saves buyer-editable profile fields 100% through `POST /api/profile/update`
 * using `Authorization: Bearer <idToken>`. Never touches `stamps`,
 * `freeDrinksAvailable`, `welcomeBonusClaimed`, or `isBlacklisted`.
 */
export async function updateUserProfileInFirestore(
  firebaseUser: User,
  input: ProfileUpdateInput
): Promise<UserLoyaltyProfile> {
  const cleanName = sanitizeTextInput(input.displayName, 100);
  const cleanPhone = input.phone.trim().slice(0, 24);
  const cleanAddress = sanitizeTextInput(input.address, 240);
  const cleanLandmark = sanitizeTextInput(input.landmark, 180);
  const cleanDetail = input.addressDetail
    ? sanitizeAddressDetail(input.addressDetail)
    : undefined;
  const safeLat =
    typeof input.savedLat === 'number' &&
    Number.isFinite(input.savedLat) &&
    input.savedLat >= -90 &&
    input.savedLat <= 90
      ? Number(input.savedLat.toFixed(6))
      : null;
  const safeLng =
    typeof input.savedLng === 'number' &&
    Number.isFinite(input.savedLng) &&
    input.savedLng >= -180 &&
    input.savedLng <= 180
      ? Number(input.savedLng.toFixed(6))
      : null;
  const safePhoto = isSafeProfilePhotoUrl(input.photoURL)
    ? input.photoURL.trim()
    : null;

  const idToken = await firebaseUser.getIdToken(true);
  if (!idToken) {
    throw new Error('Sesi login belum siap. Silakan masuk kembali.');
  }

  const requestBody: Record<string, unknown> = {
    displayName: cleanName,
    phone: cleanPhone,
    address: cleanAddress,
    landmark: cleanLandmark,
  };

  if (cleanDetail) {
    requestBody.addressDetail = cleanDetail;
  }
  if (input.savedLat !== undefined) {
    requestBody.savedLat = safeLat;
  }
  if (input.savedLng !== undefined) {
    requestBody.savedLng = safeLng;
  }
  if (input.photoURL !== undefined) {
    requestBody.photoURL = safePhoto;
  }

  const res = await fetch('/api/profile/update', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(requestBody),
  });

  const payload = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    profile?: UserLoyaltyProfile;
    error?: string;
  };

  if (!res.ok || !payload.ok || !payload.profile) {
    throw new Error(
      payload.error || 'Gagal menyimpan profil. Silakan coba lagi.'
    );
  }

  // Sync Firebase Auth display metadata cleanly in the background
  try {
    const authUpdate: { displayName?: string; photoURL?: string } = {};
    if (cleanName) authUpdate.displayName = cleanName;
    if (
      safePhoto &&
      safePhoto.startsWith('https://') &&
      safePhoto.length <= 1800
    ) {
      authUpdate.photoURL = safePhoto;
    }
    if (Object.keys(authUpdate).length > 0) {
      await updateProfile(firebaseUser, authUpdate).catch(() => {});
    }
  } catch {
    // Non-blocking auth metadata sync
  }

  return payload.profile;
}
