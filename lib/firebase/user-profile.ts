'use client';

import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { updateProfile, type User } from 'firebase/auth';
import { db } from '@/lib/firebase/client';
import {
  buildInitialUserProfileData,
  isFirebaseUserEmailVerified,
  normalizeLoyaltyProfile,
} from '@/lib/loyalty';
import { sanitizeTextInput } from '@/lib/security';
import {
  sanitizeAddressDetail,
  type AddressDetail,
} from '@/lib/address';
import { isSafeProfilePhotoUrl } from '@/lib/avatar';
import type { UserLoyaltyProfile } from '@/types';

/**
 * Ensures `users/{uid}` exists in Firestore on first login or registration.
 * Initializes `stamps: 0` and `welcomeBonusClaimed: false`; the 2-stamp bonus
 * is awarded strictly server-side via `/api/loyalty/claim-welcome`.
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

  if (!db) {
    return {
      uid: firebaseUser.uid,
      ...initialData,
      phone: '',
      address: '',
      landmark: '',
      photoURL: firebaseUser.photoURL || null,
      createdAt: new Date().toISOString(),
    };
  }

  const userRef = doc(db, 'users', firebaseUser.uid);

  try {
    const existingSnap = await getDoc(userRef);
    if (existingSnap.exists()) {
      const existingData = existingSnap.data() as Record<string, unknown>;

      return normalizeLoyaltyProfile(firebaseUser.uid, existingData, {
        email: firebaseUser.email,
        displayName: overrideDisplayName || firebaseUser.displayName,
        emailVerified: verified,
        photoURL: firebaseUser.photoURL,
      });
    }

    await setDoc(userRef, {
      email: initialData.email,
      displayName: initialData.displayName,
      stamps: 0,
      freeDrinksAvailable: 0,
      welcomeBonusClaimed: false,
      emailVerified: verified,
      ...(firebaseUser.photoURL && isSafeProfilePhotoUrl(firebaseUser.photoURL)
        ? { photoURL: firebaseUser.photoURL }
        : {}),
      createdAt: serverTimestamp(),
    });

    return {
      uid: firebaseUser.uid,
      ...initialData,
      phone: '',
      address: '',
      landmark: '',
      photoURL: firebaseUser.photoURL || null,
      createdAt: new Date().toISOString(),
    };
  } catch (error) {
    console.warn(
      'User loyalty profile Firestore sync fallback:',
      error instanceof Error ? error.message : String(error)
    );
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
      ? input.savedLat
      : null;
  const safeLng =
    typeof input.savedLng === 'number' &&
    Number.isFinite(input.savedLng) &&
    input.savedLng >= -180 &&
    input.savedLng <= 180
      ? input.savedLng
      : null;
  const safePhoto = isSafeProfilePhotoUrl(input.photoURL)
    ? input.photoURL.trim()
    : null;

  // Firebase Auth photoURL field supports short HTTPS URLs (<2KB), whereas data URLs are stored in Firestore.
  try {
    const authUpdate: { displayName?: string; photoURL?: string } = {};
    if (cleanName) authUpdate.displayName = cleanName;
    if (safePhoto && safePhoto.startsWith('https://') && safePhoto.length <= 1800) {
      authUpdate.photoURL = safePhoto;
    }
    if (Object.keys(authUpdate).length > 0) {
      await updateProfile(firebaseUser, authUpdate).catch(() => {});
    }
  } catch {
    // Ignore Auth metadata update failure
  }

  const verified = isFirebaseUserEmailVerified(firebaseUser);
  const existingProfile = await ensureUserLoyaltyProfile(firebaseUser, cleanName);

  if (db) {
    const userRef = doc(db, 'users', firebaseUser.uid);
    const updatePayload: Record<string, unknown> = {
      displayName: cleanName || existingProfile.displayName,
      phone: cleanPhone,
      address: cleanAddress,
      landmark: cleanLandmark,
      emailVerified: verified,
    };
    if (cleanDetail) {
      updatePayload.addressDetail = cleanDetail;
    }
    if (input.savedLat !== undefined) {
      updatePayload.savedLat = safeLat;
    }
    if (input.savedLng !== undefined) {
      updatePayload.savedLng = safeLng;
    }
    if (input.photoURL !== undefined) {
      updatePayload.photoURL = safePhoto;
    }
    await updateDoc(userRef, updatePayload);
  }

  return {
    ...existingProfile,
    displayName: cleanName || existingProfile.displayName,
    phone: cleanPhone,
    address: cleanAddress,
    landmark: cleanLandmark,
    addressDetail: cleanDetail ?? existingProfile.addressDetail,
    savedLat: input.savedLat !== undefined ? safeLat : existingProfile.savedLat,
    savedLng: input.savedLng !== undefined ? safeLng : existingProfile.savedLng,
    photoURL: input.photoURL !== undefined ? safePhoto : existingProfile.photoURL,
    emailVerified: verified,
  };
}
