'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  createUserWithEmailAndPassword,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import {
  auth,
  db,
  getConfiguredGoogleProvider,
  googleProvider,
  isFirebaseConfigured,
} from '@/lib/firebase/client';
import { testFirestoreConnection } from '@/lib/firebase/errors';
import {
  ensureUserLoyaltyProfile,
  updateUserProfileInFirestore,
  type ProfileUpdateInput,
} from '@/lib/firebase/user-profile';
import {
  isFirebaseUserEmailVerified,
  mapAuthErrorToGenericMessage,
  normalizeLoyaltyProfile,
} from '@/lib/loyalty';
import { isClientAdminEmail } from '@/lib/auth/admin-config';
import type { UserLoyaltyProfile } from '@/types';

interface AuthContextValue {
  user: User | null;
  userProfile: UserLoyaltyProfile | null;
  profileLoading: boolean;
  authReady: boolean;
  isSigningIn: boolean;
  authError: string | null;
  isEmailVerified: boolean;
  isMember: boolean;
  isAdmin: boolean;
  isFirebaseConnected: boolean;
  signInWithGoogle: () => Promise<User | null>;
  switchGoogleAccount: () => Promise<User | null>;
  signInWithEmail: (email: string, password: string) => Promise<User | null>;
  registerWithEmail: (
    displayName: string,
    email: string,
    password: string
  ) => Promise<User | null>;
  resendVerificationEmail: () => Promise<{ ok: boolean; error?: string }>;
  reloadCurrentUser: () => Promise<boolean>;
  saveUserProfile: (input: ProfileUpdateInput) => Promise<UserLoyaltyProfile>;
  patchUserProfile: (partial: Partial<UserLoyaltyProfile>) => void;
  sendPasswordReset: (email: string) => Promise<boolean>;
  signOut: () => Promise<void>;
  getIdToken: (forceRefresh?: boolean) => Promise<string | null>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function extractAuthErrorCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    return String((error as { code?: unknown }).code || '');
  }
  return '';
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserLoyaltyProfile | null>(
    null
  );
  const [profileLoading, setProfileLoading] = useState(false);
  const [authReady, setAuthReady] = useState(!isFirebaseConfigured);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [verificationVersion, setVerificationVersion] = useState(0);

  useEffect(() => {
    if (!auth) {
      return;
    }

    let cancelled = false;
    void testFirestoreConnection();

    void getRedirectResult(auth)
      .then(async (result) => {
        if (cancelled || !result?.user) return;
        setUser(result.user);
        setAuthReady(true);
        const profile = await ensureUserLoyaltyProfile(result.user);
        if (!cancelled) {
          setUserProfile(profile);
          setProfileLoading(false);
          setAuthError(null);
        }
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        const msg = mapAuthErrorToGenericMessage(
          extractAuthErrorCode(error),
          'google'
        );
        if (msg) {
          setAuthError(msg);
        }
      });

    const unsubscribe = onAuthStateChanged(
      auth,
      (firebaseUser) => {
        if (cancelled) return;
        setUser(firebaseUser);
        setAuthReady(true);
        if (!firebaseUser) {
          setUserProfile(null);
          setProfileLoading(false);
        }
      },
      (error) => {
        console.error('Auth state observer error:', error);
        if (!cancelled) {
          setAuthReady(true);
        }
      }
    );

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  // Ensure users/{uid} exists and subscribe live to stamp/profile updates
  useEffect(() => {
    if (!user) {
      return;
    }

    let cancelled = false;
    const verified = isFirebaseUserEmailVerified(user);

    void ensureUserLoyaltyProfile(user).then((profile) => {
      if (!cancelled) {
        setUserProfile(profile);
        setProfileLoading(false);
      }
    });

    if (!db) {
      return () => {
        cancelled = true;
      };
    }

    const userDocRef = doc(db, 'users', user.uid);
    const unsubscribeProfile = onSnapshot(
      userDocRef,
      (snap) => {
        if (cancelled) return;
        if (snap.exists()) {
          setUserProfile(
            normalizeLoyaltyProfile(
              user.uid,
              snap.data() as Record<string, unknown>,
              {
                email: user.email,
                displayName: user.displayName,
                emailVerified: verified,
                photoURL: user.photoURL,
              }
            )
          );
          setProfileLoading(false);
        }
      },
      () => {
        if (!cancelled) {
          setProfileLoading(false);
        }
      }
    );

    return () => {
      cancelled = true;
      unsubscribeProfile();
    };
  }, [user, verificationVersion]);

  const signInWithGoogle = useCallback(async (): Promise<User | null> => {
    setAuthError(null);
    const provider = getConfiguredGoogleProvider() ?? googleProvider;
    if (!auth || !provider) {
      setAuthError(
        'Konfigurasi autentikasi Firebase belum aktif. Periksa pengaturan proyek.'
      );
      return null;
    }

    setIsSigningIn(true);
    try {
      const result = await signInWithPopup(auth, provider);
      setUser(result.user);
      const profile = await ensureUserLoyaltyProfile(result.user);
      setUserProfile(profile);
      return result.user;
    } catch (error: unknown) {
      const code = extractAuthErrorCode(error);
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment' ||
        code === 'auth/cancelled-popup-request'
      ) {
        try {
          await signInWithRedirect(auth, provider);
          return null;
        } catch (redirectError: unknown) {
          const redirectMsg = mapAuthErrorToGenericMessage(
            extractAuthErrorCode(redirectError),
            'google'
          );
          if (redirectMsg) {
            setAuthError(redirectMsg);
          }
          return null;
        }
      }

      const msg = mapAuthErrorToGenericMessage(code, 'google');
      if (msg) {
        setAuthError(msg);
      }
      return null;
    } finally {
      setIsSigningIn(false);
    }
  }, []);

  const switchGoogleAccount = useCallback(async (): Promise<User | null> => {
    setAuthError(null);
    if (!auth) {
      setAuthError(
        'Konfigurasi autentikasi Firebase belum aktif. Periksa pengaturan proyek.'
      );
      return null;
    }

    const freshProvider = new GoogleAuthProvider();
    freshProvider.setCustomParameters({ prompt: 'select_account' });

    setIsSigningIn(true);
    try {
      const result = await signInWithPopup(auth, freshProvider);
      setUser(result.user);
      const profile = await ensureUserLoyaltyProfile(result.user);
      setUserProfile(profile);
      return result.user;
    } catch (error: unknown) {
      const code = extractAuthErrorCode(error);
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        try {
          await signInWithRedirect(auth, freshProvider);
          return null;
        } catch (redirectError: unknown) {
          const redirectMsg = mapAuthErrorToGenericMessage(
            extractAuthErrorCode(redirectError),
            'google'
          );
          if (redirectMsg) {
            setAuthError(redirectMsg);
          }
          return null;
        }
      }

      const msg = mapAuthErrorToGenericMessage(code, 'google');
      if (msg) {
        setAuthError(msg);
      }
      return null;
    } finally {
      setIsSigningIn(false);
    }
  }, []);

  const signInWithEmail = useCallback(
    async (email: string, password: string): Promise<User | null> => {
      setAuthError(null);
      if (!auth) {
        setAuthError('Autentikasi Firebase belum terhubung.');
        return null;
      }

      setIsSigningIn(true);
      try {
        const result = await signInWithEmailAndPassword(
          auth,
          email.trim().toLowerCase(),
          password
        );
        setUser(result.user);
        const profile = await ensureUserLoyaltyProfile(result.user);
        setUserProfile(profile);
        return result.user;
      } catch (error: unknown) {
        // Anti-OSINT: uniform generic error ("Email atau password salah")
        setAuthError(
          mapAuthErrorToGenericMessage(extractAuthErrorCode(error), 'login')
        );
        return null;
      } finally {
        setIsSigningIn(false);
      }
    },
    []
  );

  const registerWithEmail = useCallback(
    async (
      displayName: string,
      email: string,
      password: string
    ): Promise<User | null> => {
      setAuthError(null);
      if (!auth) {
        setAuthError('Autentikasi Firebase belum terhubung.');
        return null;
      }

      const trimmedName = displayName.trim().slice(0, 80);
      setIsSigningIn(true);
      try {
        const result = await createUserWithEmailAndPassword(
          auth,
          email.trim().toLowerCase(),
          password
        );
        if (trimmedName) {
          await updateProfile(result.user, { displayName: trimmedName }).catch(
            () => {}
          );
        }
        // Real email verification link sent immediately upon email/password sign-up
        await sendEmailVerification(result.user).catch((err) => {
          console.warn('Initial sendEmailVerification failed:', err);
        });
        setUser(result.user);
        const profile = await ensureUserLoyaltyProfile(
          result.user,
          trimmedName
        );
        setUserProfile(profile);
        return result.user;
      } catch (error: unknown) {
        setAuthError(
          mapAuthErrorToGenericMessage(extractAuthErrorCode(error), 'register')
        );
        return null;
      } finally {
        setIsSigningIn(false);
      }
    },
    []
  );

  const resendVerificationEmail = useCallback(async (): Promise<{
    ok: boolean;
    error?: string;
  }> => {
    const currentUser = auth?.currentUser;
    if (!currentUser) {
      return { ok: false, error: 'Sesi pengguna tidak ditemukan.' };
    }
    try {
      await sendEmailVerification(currentUser);
      return { ok: true };
    } catch (error: unknown) {
      const code = extractAuthErrorCode(error);
      if (code === 'auth/too-many-requests') {
        return {
          ok: false,
          error: 'Terlalu sering mengirim email. Tunggu sebentar lalu coba lagi.',
        };
      }
      return {
        ok: false,
        error: 'Gagal mengirim ulang tautan verifikasi. Coba lagi sebentar.',
      };
    }
  }, []);

  const reloadCurrentUser = useCallback(async (): Promise<boolean> => {
    const currentUser = auth?.currentUser;
    if (!currentUser) return false;
    try {
      await currentUser.reload();
      await currentUser.getIdToken(true);
      const verified = isFirebaseUserEmailVerified(currentUser);
      setUser(currentUser);
      setVerificationVersion((v) => v + 1);
      if (verified) {
        const profile = await ensureUserLoyaltyProfile(currentUser);
        setUserProfile(profile);
      }
      return verified;
    } catch {
      return false;
    }
  }, []);

  const saveUserProfile = useCallback(
    async (input: ProfileUpdateInput): Promise<UserLoyaltyProfile> => {
      const currentUser = auth?.currentUser;
      if (!currentUser) {
        throw new Error('Silakan masuk terlebih dahulu untuk memperbarui profil.');
      }
      const updated = await updateUserProfileInFirestore(currentUser, input);
      setUserProfile(updated);
      return updated;
    },
    []
  );

  const patchUserProfile = useCallback(
    (partial: Partial<UserLoyaltyProfile>) => {
      setUserProfile((prev) => (prev ? { ...prev, ...partial } : prev));
    },
    []
  );

  const sendPasswordReset = useCallback(
    async (email: string): Promise<boolean> => {
      setAuthError(null);
      if (!auth) {
        setAuthError('Autentikasi Firebase belum terhubung.');
        return false;
      }

      try {
        await sendPasswordResetEmail(auth, email.trim().toLowerCase());
        return true;
      } catch (error: unknown) {
        const code = extractAuthErrorCode(error);
        // Anti-OSINT: do not reveal whether an email exists; treat user-not-found as uniform success
        if (code === 'auth/user-not-found') {
          return true;
        }
        if (code === 'auth/invalid-email') {
          setAuthError('Format alamat email tidak valid.');
          return false;
        }
        if (code === 'auth/too-many-requests') {
          setAuthError(
            'Terlalu banyak permintaan reset password. Coba lagi beberapa menit lagi.'
          );
          return false;
        }
        return true;
      }
    },
    []
  );

  const signOut = useCallback(async (): Promise<void> => {
    setAuthError(null);
    if (!auth) {
      setUser(null);
      setUserProfile(null);
      return;
    }
    try {
      await firebaseSignOut(auth);
      setUser(null);
      setUserProfile(null);
    } catch (error) {
      console.error('Sign out error:', error);
      setAuthError('Gagal keluar dari akun.');
    }
  }, []);

  const getIdToken = useCallback(
    async (forceRefresh = false): Promise<string | null> => {
      const currentUser = auth?.currentUser;
      if (!currentUser) return null;
      try {
        return await currentUser.getIdToken(forceRefresh);
      } catch (error) {
        console.error('Failed to get Firebase ID token:', error);
        return null;
      }
    },
    []
  );

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const isEmailVerified = useMemo(
    () => isFirebaseUserEmailVerified(user),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user, verificationVersion]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      userProfile,
      profileLoading,
      authReady,
      isSigningIn,
      authError,
      isEmailVerified,
      isMember: Boolean(user && isEmailVerified),
      isAdmin: Boolean(user && isEmailVerified && isClientAdminEmail(user.email)),
      isFirebaseConnected: isFirebaseConfigured,
      signInWithGoogle,
      switchGoogleAccount,
      signInWithEmail,
      registerWithEmail,
      resendVerificationEmail,
      reloadCurrentUser,
      saveUserProfile,
      patchUserProfile,
      sendPasswordReset,
      signOut,
      getIdToken,
      clearAuthError,
    }),
    [
      user,
      userProfile,
      profileLoading,
      authReady,
      isSigningIn,
      authError,
      isEmailVerified,
      signInWithGoogle,
      switchGoogleAccount,
      signInWithEmail,
      registerWithEmail,
      resendVerificationEmail,
      reloadCurrentUser,
      saveUserProfile,
      patchUserProfile,
      sendPasswordReset,
      signOut,
      getIdToken,
      clearAuthError,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
