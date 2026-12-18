'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import {
  onDisconnect,
  ref as rtdbRef,
  remove as rtdbRemove,
  serverTimestamp as rtdbServerTimestamp,
  set as rtdbSet,
} from 'firebase/database';
import { rtdb } from '@/lib/firebase/client';
import { useUser } from '@/context/UserContext';
import {
  buildPresencePayload,
  isBuyerPresencePath,
  sanitizePresencePath,
} from '@/lib/presence';

const SESSION_STORAGE_KEY = 'chescoffe_presence_sid';

function getOrCreatePresenceSessionId(): string {
  if (typeof window === 'undefined') return 'ssr';
  try {
    const existing = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
      return existing;
    }
    const randomPart =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
        : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    const sid = `sess_${randomPart}`;
    window.sessionStorage.setItem(SESSION_STORAGE_KEY, sid);
    return sid;
  } catch {
    return `sess_${Date.now().toString(36)}`;
  }
}

/**
 * Lightweight Firebase Realtime Database presence hook for buyer pages.
 * Writes `presence/{sessionId}` and attaches `onDisconnect().remove()`
 * (plus `user_last_seen/{uid}` if logged in) so zero Firestore quota is spent.
 */
export function useUserPresence(): void {
  const pathname = usePathname();
  const { user, profile } = useUser();
  const sessionIdRef = useRef<string | null>(null);

  const uid = user?.uid ?? null;
  const displayName =
    profile?.displayName?.trim() ||
    user?.displayName?.trim() ||
    user?.email?.split('@')[0]?.trim() ||
    null;

  useEffect(() => {
    if (!rtdb || typeof window === 'undefined') return;
    const cleanPath = sanitizePresencePath(pathname);
    if (!isBuyerPresencePath(cleanPath)) return;

    if (!sessionIdRef.current) {
      sessionIdRef.current = getOrCreatePresenceSessionId();
    }
    const sessionId = sessionIdRef.current;
    const presenceNodeRef = rtdbRef(rtdb, `presence/${sessionId}`);
    const lastSeenRef = uid ? rtdbRef(rtdb, `user_last_seen/${uid}`) : null;

    const payload = buildPresencePayload({
      uid,
      name: displayName,
      currentPath: cleanPath,
      nowMs: Date.now(),
    });

    let active = true;

    const writePresence = async () => {
      if (!active) return;
      try {
        await onDisconnect(presenceNodeRef).remove();
        await rtdbSet(presenceNodeRef, payload);
        if (lastSeenRef) {
          await onDisconnect(lastSeenRef).set(rtdbServerTimestamp());
          await rtdbSet(lastSeenRef, Date.now());
        }
      } catch {
        // Silently ignore RTDB network/rules issues so buyer UX is never impacted
      }
    };

    void writePresence();

    const heartbeat = window.setInterval(() => {
      if (!active || document.visibilityState === 'hidden') return;
      void rtdbSet(presenceNodeRef, {
        ...payload,
        lastActive: Date.now(),
      }).catch(() => {});
    }, 60_000);

    const handlePageHide = () => {
      void rtdbRemove(presenceNodeRef).catch(() => {});
    };
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      active = false;
      window.clearInterval(heartbeat);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [pathname, uid, displayName]);

  // Cleanly remove presence when the app shell unmounts
  useEffect(() => {
    return () => {
      if (!rtdb || !sessionIdRef.current) return;
      const presenceNodeRef = rtdbRef(rtdb, `presence/${sessionIdRef.current}`);
      void rtdbRemove(presenceNodeRef).catch(() => {});
    };
  }, []);
}
