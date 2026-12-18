import {
  cert,
  getApp,
  getApps,
  initializeApp,
  type App,
  type AppOptions,
  type ServiceAccount,
} from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { getDatabase, type Database } from 'firebase-admin/database';
import { getMessaging, type Messaging } from 'firebase-admin/messaging';

function normalizePrivateKey(raw: string): string {
  let cleaned = raw.trim();
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1);
  }
  cleaned = cleaned.replace(/\\\\n/g, '\n').replace(/\\n/g, '\n').replace(/\r\n/g, '\n').trim();
  if (cleaned && !cleaned.includes('-----BEGIN')) {
    try {
      const decoded = Buffer.from(cleaned, 'base64').toString('utf8');
      if (decoded.includes('-----BEGIN')) {
        return decoded.replace(/\\n/g, '\n').trim();
      }
    } catch {
      // Not base64-encoded PEM
    }
  }
  return cleaned;
}

function parseServiceAccountFromEnv(): ServiceAccount | null {
  const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_KEY?.trim();
  if (rawJson) {
    try {
      const parsed = JSON.parse(rawJson) as Record<string, unknown>;
      const proj =
        typeof parsed.project_id === 'string' ? parsed.project_id : '';
      const email =
        typeof parsed.client_email === 'string' ? parsed.client_email : '';
      const key =
        typeof parsed.private_key === 'string'
          ? normalizePrivateKey(parsed.private_key)
          : '';
      if (proj && email && key.includes('-----BEGIN')) {
        return { projectId: proj, clientEmail: email, privateKey: key };
      }
    } catch {
      // Fall through to individual env vars
    }
  }

  const projectId =
    process.env.FIREBASE_PROJECT_ID?.trim() ||
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim() ||
    '';
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim() || '';
  const privateKey = process.env.FIREBASE_PRIVATE_KEY
    ? normalizePrivateKey(process.env.FIREBASE_PRIVATE_KEY)
    : '';

  if (projectId && clientEmail && privateKey.includes('-----BEGIN')) {
    return { projectId, clientEmail, privateKey };
  }

  return null;
}

const serviceAccount = parseServiceAccountFromEnv();

const projectId =
  serviceAccount?.projectId ||
  process.env.FIREBASE_PROJECT_ID?.trim() ||
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim() ||
  '';

const databaseURL =
  process.env.FIREBASE_DATABASE_URL?.trim() ||
  process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL?.trim() ||
  undefined;

const adminFirestoreDatabaseId =
  process.env.FIREBASE_FIRESTORE_DATABASE_ID?.trim() ||
  process.env.NEXT_PUBLIC_FIREBASE_FIRESTORE_DATABASE_ID?.trim() ||
  undefined;

/** True when at least the Firebase projectId is configured (enables Admin Auth verifyIdToken). */
export const isFirebaseAdminConfigured = Boolean(projectId);

let credentialActive = false;

function createAdminApp(): App | null {
  if (!projectId) {
    return null;
  }

  if (getApps().length > 0) {
    credentialActive = Boolean(serviceAccount);
    return getApp();
  }

  const options: AppOptions = {
    projectId,
    databaseURL,
  };

  if (serviceAccount) {
    try {
      options.credential = cert(serviceAccount);
      credentialActive = true;
    } catch (err) {
      console.warn(
        'Firebase Admin cert() skipped due to key format; falling back to project-only init:',
        err instanceof Error ? err.message : String(err)
      );
      credentialActive = false;
    }
  }

  return initializeApp(options);
}

const adminApp = createAdminApp();

/** True when full Service Account credentials loaded cleanly (enables server-side Firestore/RTDB writes). */
export const hasFirebaseServiceAccount = credentialActive;

export const adminAuth: Auth | null = adminApp ? getAuth(adminApp) : null;

const globalForFirebaseAdmin = globalThis as unknown as {
  __chescoffeFirestoreSettingsApplied?: boolean;
};

function createAdminFirestore(): Firestore | null {
  if (!adminApp || !hasFirebaseServiceAccount) {
    return null;
  }
  const dbInstance =
    adminFirestoreDatabaseId && adminFirestoreDatabaseId !== '(default)'
      ? getFirestore(adminApp, adminFirestoreDatabaseId)
      : getFirestore(adminApp);

  if (!globalForFirebaseAdmin.__chescoffeFirestoreSettingsApplied) {
    try {
      dbInstance.settings({ ignoreUndefinedProperties: true });
    } catch {
      // Ignore if Firestore was already initialized in a warm lambda
    }
    globalForFirebaseAdmin.__chescoffeFirestoreSettingsApplied = true;
  }

  return dbInstance;
}

export const adminDb: Firestore | null = createAdminFirestore();

export const adminRtdb: Database | null =
  adminApp && hasFirebaseServiceAccount && databaseURL
    ? getDatabase(adminApp)
    : null;

export const adminMessaging: Messaging | null =
  adminApp && hasFirebaseServiceAccount ? getMessaging(adminApp) : null;

export function getAdminApp(): App | null {
  return adminApp;
}
