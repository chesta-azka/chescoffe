'use client';

import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  setPersistence,
  type Auth,
} from 'firebase/auth';
import { getFirestore, type Firestore } from 'firebase/firestore';
import { getDatabase, type Database } from 'firebase/database';

const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY?.trim() || '';
const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim() || '';

export const isFirebaseConfigured = Boolean(apiKey && projectId);

let firebaseAppInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;
let rtdbInstance: Database | null = null;
let googleProviderInstance: GoogleAuthProvider | null = null;

if (isFirebaseConfigured) {
  const firebaseConfig = {
    apiKey,
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN?.trim() || undefined,
    projectId,
    storageBucket:
      process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET?.trim() || undefined,
    messagingSenderId:
      process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID?.trim() || undefined,
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID?.trim() || undefined,
    databaseURL:
      process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL?.trim() || undefined,
  };

  const firestoreDatabaseId =
    process.env.NEXT_PUBLIC_FIREBASE_FIRESTORE_DATABASE_ID?.trim() || undefined;

  firebaseAppInstance = getApps().length
    ? getApp()
    : initializeApp(firebaseConfig);

  authInstance = getAuth(firebaseAppInstance);
  if (typeof window !== 'undefined') {
    void setPersistence(authInstance, browserLocalPersistence).catch(() => {
      // Fallback gracefully in private/restricted storage environments
    });
  }

  dbInstance =
    firestoreDatabaseId && firestoreDatabaseId !== '(default)'
      ? getFirestore(firebaseAppInstance, firestoreDatabaseId)
      : getFirestore(firebaseAppInstance);

  if (firebaseConfig.databaseURL) {
    rtdbInstance = getDatabase(firebaseAppInstance);
  }

  googleProviderInstance = new GoogleAuthProvider();
  googleProviderInstance.setCustomParameters({ prompt: 'select_account' });
}

export function getConfiguredGoogleProvider(): GoogleAuthProvider | null {
  if (!googleProviderInstance) return null;
  googleProviderInstance.setCustomParameters({ prompt: 'select_account' });
  return googleProviderInstance;
}

export const firebaseApp: FirebaseApp | null = firebaseAppInstance;
export const auth: Auth | null = authInstance;
export const db: Firestore | null = dbInstance;
export const rtdb: Database | null = rtdbInstance;
export const googleProvider: GoogleAuthProvider | null = googleProviderInstance;
