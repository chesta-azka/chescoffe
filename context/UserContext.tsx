'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { auth, db, isFirebaseConfigured } from '@/lib/firebase/client';
import { useAuth } from '@/context/AuthContext';
import {
  ensureUserLoyaltyProfile,
  type ProfileUpdateInput,
} from '@/lib/firebase/user-profile';
import {
  isFirebaseUserEmailVerified,
  LOYALTY_STARTER_STAMPS,
  normalizeLoyaltyProfile,
} from '@/lib/loyalty';
import type { UserLoyaltyProfile } from '@/types';

export interface UserContextValue {
  user: User | null;
  profile: UserLoyaltyProfile | null;
  stamps: number;
  freeDrinksAvailable: number;
  welcomeClaimed: boolean;
  phone: string;
  loading: boolean;
  isEmailVerified: boolean;
  applyProfilePatch: (partial: Partial<UserLoyaltyProfile>) => void;
  saveProfile: (input: ProfileUpdateInput) => Promise<UserLoyaltyProfile>;
  refreshProfile: () => Promise<void>;
  switchGoogleAccount: () => Promise<User | null>;
  logout: () => Promise<void>;
}

const UserContext = createContext<UserContextValue | undefined>(undefined);

export function UserProvider({ children }: { children: React.ReactNode }) {
  const {
    user: authUser,
    userProfile: authProfile,
    authReady,
    saveUserProfile,
    patchUserProfile,
    switchGoogleAccount: authSwitchGoogleAccount,
    signOut: authSignOut,
  } = useAuth();

  const [observedUser, setObservedUser] = useState<User | null>(authUser);
  const [authResolved, setAuthResolved] = useState(!isFirebaseConfigured || !auth);
  const [liveProfile, setLiveProfile] = useState<UserLoyaltyProfile | null>(
    authProfile
  );
  const [hydratedUid, setHydratedUid] = useState<string | null>(null);

  // Centralized Firebase Auth state listener
  useEffect(() => {
    if (!auth) {
      return;
    }

    let cancelled = false;
    const unsubscribeAuth = onAuthStateChanged(
      auth,
      (firebaseUser) => {
        if (cancelled) return;
        setObservedUser(firebaseUser);
        setAuthResolved(true);
        if (!firebaseUser) {
          setLiveProfile(null);
          setHydratedUid(null);
        }
      },
      () => {
        if (!cancelled) {
          setAuthResolved(true);
        }
      }
    );

    return () => {
      cancelled = true;
      unsubscribeAuth();
    };
  }, []);

  const effectiveUser = auth ? (observedUser ?? authUser) : authUser;
  const isReady = authResolved && authReady;

  // Centralized real-time Firestore `onSnapshot` listener — attaches ONLY once auth is settled and user.uid exists
  useEffect(() => {
    if (!isReady || !effectiveUser?.uid) {
      return;
    }

    let cancelled = false;
    const uid = effectiveUser.uid;
    const verified = isFirebaseUserEmailVerified(effectiveUser);

    // Server-side canonical hydration (works even before client snapshot warms up)
    void ensureUserLoyaltyProfile(effectiveUser).then((hydrated) => {
      if (cancelled) return;
      setLiveProfile((prev) => {
        if (!prev || prev.uid !== uid) return hydrated;
        return {
          ...prev,
          ...hydrated,
          stamps: Math.max(prev.stamps ?? 0, hydrated.stamps ?? 0),
          welcomeBonusClaimed: Boolean(
            prev.welcomeBonusClaimed || hydrated.welcomeBonusClaimed
          ),
        };
      });
      setHydratedUid(uid);
    });

    if (!db) {
      return () => {
        cancelled = true;
      };
    }

    const userDocRef = doc(db, 'users', uid);
    const unsubscribeSnapshot = onSnapshot(
      userDocRef,
      (snap) => {
        if (cancelled) return;
        if (snap.exists()) {
          const raw = snap.data() as Record<string, unknown>;
          const normalized = normalizeLoyaltyProfile(uid, raw, {
            email: effectiveUser.email,
            displayName: effectiveUser.displayName,
            emailVerified: verified,
            photoURL: effectiveUser.photoURL,
          });
          // Support both `welcomeBonusClaimed` and `welcomeClaimed` flag names
          if (raw.welcomeClaimed === true) {
            normalized.welcomeBonusClaimed = true;
          }
          setLiveProfile(normalized);
          patchUserProfile(normalized);
        }
        setHydratedUid(uid);
      },
      () => {
        // Never surface raw Firestore permission errors to buyer UI; server hydration above keeps data intact
        if (!cancelled) {
          setHydratedUid(uid);
        }
      }
    );

    return () => {
      cancelled = true;
      unsubscribeSnapshot();
    };
  }, [isReady, effectiveUser, patchUserProfile]);

  const activeProfile =
    liveProfile && effectiveUser && liveProfile.uid === effectiveUser.uid
      ? liveProfile
      : authProfile && effectiveUser && authProfile.uid === effectiveUser.uid
        ? authProfile
        : null;

  const isEmailVerified = useMemo(
    () => isFirebaseUserEmailVerified(effectiveUser),
    [effectiveUser]
  );

  const stamps = useMemo(() => {
    if (!effectiveUser || !isEmailVerified) return 0;
    return Math.max(0, Math.floor(activeProfile?.stamps ?? 0));
  }, [effectiveUser, isEmailVerified, activeProfile?.stamps]);

  const freeDrinksAvailable = useMemo(() => {
    if (!effectiveUser || !isEmailVerified) return 0;
    return Math.max(0, Math.floor(activeProfile?.freeDrinksAvailable ?? 0));
  }, [effectiveUser, isEmailVerified, activeProfile?.freeDrinksAvailable]);

  const welcomeClaimed = useMemo(() => {
    if (!effectiveUser) return false;
    return Boolean(
      activeProfile?.welcomeBonusClaimed === true ||
        stamps >= LOYALTY_STARTER_STAMPS
    );
  }, [effectiveUser, activeProfile?.welcomeBonusClaimed, stamps]);

  const phone = activeProfile?.phone?.trim() || '';

  const applyProfilePatch = useCallback(
    (partial: Partial<UserLoyaltyProfile>) => {
      setLiveProfile((prev) => {
        if (prev) {
          return { ...prev, ...partial };
        }
        if (!effectiveUser) return null;
        return normalizeLoyaltyProfile(
          effectiveUser.uid,
          partial as Record<string, unknown>,
          {
            email: effectiveUser.email,
            displayName: effectiveUser.displayName,
            emailVerified: isFirebaseUserEmailVerified(effectiveUser),
            photoURL: effectiveUser.photoURL,
          }
        );
      });
      patchUserProfile(partial);
    },
    [effectiveUser, patchUserProfile]
  );

  const saveProfile = useCallback(
    async (input: ProfileUpdateInput): Promise<UserLoyaltyProfile> => {
      const updated = await saveUserProfile(input);
      setLiveProfile(updated);
      setHydratedUid(updated.uid);
      return updated;
    },
    [saveUserProfile]
  );

  const refreshProfile = useCallback(async (): Promise<void> => {
    if (!effectiveUser) return;
    const fresh = await ensureUserLoyaltyProfile(effectiveUser);
    setLiveProfile(fresh);
    setHydratedUid(effectiveUser.uid);
    patchUserProfile(fresh);
  }, [effectiveUser, patchUserProfile]);

  const switchGoogleAccount = useCallback(async (): Promise<User | null> => {
    const nextUser = await authSwitchGoogleAccount();
    if (nextUser) {
      setObservedUser(nextUser);
      const fresh = await ensureUserLoyaltyProfile(nextUser);
      setLiveProfile(fresh);
      setHydratedUid(nextUser.uid);
      patchUserProfile(fresh);
    }
    return nextUser;
  }, [authSwitchGoogleAccount, patchUserProfile]);

  const logout = useCallback(async (): Promise<void> => {
    setLiveProfile(null);
    setObservedUser(null);
    setHydratedUid(null);
    await authSignOut();
  }, [authSignOut]);

  const isHydratingCurrentUser = Boolean(
    effectiveUser && hydratedUid !== effectiveUser.uid && !activeProfile
  );

  const value = useMemo<UserContextValue>(
    () => ({
      user: effectiveUser,
      profile: activeProfile,
      stamps,
      freeDrinksAvailable,
      welcomeClaimed,
      phone,
      loading: !isReady || isHydratingCurrentUser,
      isEmailVerified,
      applyProfilePatch,
      saveProfile,
      refreshProfile,
      switchGoogleAccount,
      logout,
    }),
    [
      effectiveUser,
      activeProfile,
      stamps,
      freeDrinksAvailable,
      welcomeClaimed,
      phone,
      isReady,
      isHydratingCurrentUser,
      isEmailVerified,
      applyProfilePatch,
      saveProfile,
      refreshProfile,
      switchGoogleAccount,
      logout,
    ]
  );

  return <UserContext.Provider value={value}>{children}</UserContext.Provider>;
}

export function useUser(): UserContextValue {
  const ctx = useContext(UserContext);
  if (!ctx) {
    throw new Error('useUser must be used inside UserProvider');
  }
  return ctx;
}
