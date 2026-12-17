'use client';

import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db } from '@/lib/firebase/client';
import {
  buildInitialUserProfileData,
  normalizeLoyaltyProfile,
} from '@/lib/loyalty';
import type { UserLoyaltyProfile } from '@/types';

/**
 * Ensures `users/{uid}` exists in Firestore on first login or registration.
 * Grants 2 complimentary starter stamps and 0 freeDrinksAvailable.
 */
export async function ensureUserLoyaltyProfile(
  firebaseUser: User,
  overrideDisplayName?: string
): Promise<UserLoyaltyProfile> {
  const initialData = buildInitialUserProfileData({
    email: firebaseUser.email,
    displayName: overrideDisplayName || firebaseUser.displayName,
  });

  if (!db) {
    return {
      uid: firebaseUser.uid,
      ...initialData,
      createdAt: new Date().toISOString(),
    };
  }

  const userRef = doc(db, 'users', firebaseUser.uid);

  try {
    const existingSnap = await getDoc(userRef);
    if (existingSnap.exists()) {
      return normalizeLoyaltyProfile(
        firebaseUser.uid,
        existingSnap.data() as Record<string, unknown>,
        {
          email: firebaseUser.email,
          displayName: overrideDisplayName || firebaseUser.displayName,
        }
      );
    }

    await setDoc(userRef, {
      email: initialData.email,
      displayName: initialData.displayName,
      stamps: initialData.stamps,
      freeDrinksAvailable: initialData.freeDrinksAvailable,
      createdAt: serverTimestamp(),
    });

    return {
      uid: firebaseUser.uid,
      ...initialData,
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
      createdAt: null,
    };
  }
}
