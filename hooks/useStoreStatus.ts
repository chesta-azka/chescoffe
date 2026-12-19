'use client';

import { useCallback, useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import {
  computeQueueDelayMinutes,
  isStoreOpenFromMode,
  resolveStoreMode,
  type StoreMode,
} from '@/lib/store-mode';

export interface StoreStatusSnapshot {
  storeMode: StoreMode;
  isOpen: boolean;
  closedMessage: string;
  activePrepCount: number;
  queueDelayMinutes: number;
  isLoaded: boolean;
}

const DEFAULT_SNAPSHOT: StoreStatusSnapshot = {
  storeMode: 'OPEN',
  isOpen: true,
  closedMessage:
    'Kedai sedang tutup sementara — kamu tetap bisa pilih menu & simpan ke keranjang.',
  activePrepCount: 0,
  queueDelayMinutes: 0,
  isLoaded: false,
};

let sharedSnapshot: StoreStatusSnapshot = DEFAULT_SNAPSHOT;
const listeners = new Set<(snap: StoreStatusSnapshot) => void>();
let activeConsumers = 0;
let unsubFirestore: (() => void) | null = null;
let visibilityAttached = false;
let inFlightFetch: Promise<void> | null = null;

function broadcast(next: StoreStatusSnapshot) {
  sharedSnapshot = next;
  listeners.forEach((cb) => cb(next));
}

export async function refreshStoreStatusFromApi(): Promise<void> {
  if (typeof window === 'undefined') return;
  if (inFlightFetch) return inFlightFetch;

  inFlightFetch = (async () => {
    try {
      const res = await fetch(`/api/store-status?t=${Date.now()}`, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-store' },
      });
      if (!res.ok) return;
      const payload = (await res.json()) as {
        storeMode?: unknown;
        isOpen?: unknown;
        closedMessage?: unknown;
        activePrepCount?: unknown;
        queueDelayMinutes?: unknown;
      };
      const storeMode = resolveStoreMode({
        storeMode: payload.storeMode,
        isOpen: payload.isOpen,
      });
      const isOpen = isStoreOpenFromMode(storeMode);
      const activePrepCount =
        typeof payload.activePrepCount === 'number' &&
        Number.isFinite(payload.activePrepCount)
          ? Math.max(0, Math.round(payload.activePrepCount))
          : sharedSnapshot.activePrepCount;
      const queueDelayMinutes =
        typeof payload.queueDelayMinutes === 'number' &&
        Number.isFinite(payload.queueDelayMinutes)
          ? Math.max(0, Math.round(payload.queueDelayMinutes))
          : computeQueueDelayMinutes(activePrepCount);

      broadcast({
        storeMode,
        isOpen,
        closedMessage:
          typeof payload.closedMessage === 'string' && payload.closedMessage.trim()
            ? payload.closedMessage.trim()
            : sharedSnapshot.closedMessage,
        activePrepCount,
        queueDelayMinutes,
        isLoaded: true,
      });
    } catch {
      // Keep current snapshot silently if offline
    } finally {
      inFlightFetch = null;
    }
  })();

  return inFlightFetch;
}

function handleVisibilityChange() {
  if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
    void refreshStoreStatusFromApi();
  }
}

function attachSharedListeners() {
  if (typeof window === 'undefined') return;

  if (!visibilityAttached) {
    document.addEventListener('visibilitychange', handleVisibilityChange);
    visibilityAttached = true;
  }

  if (!unsubFirestore && db) {
    unsubFirestore = onSnapshot(
      doc(db, 'settings', 'store'),
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as {
          storeMode?: unknown;
          store_mode?: unknown;
          isOpen?: unknown;
          is_open?: unknown;
          closedMessage?: unknown;
        };
        const storeMode = resolveStoreMode({
          storeMode: data.storeMode,
          store_mode: data.store_mode,
          isOpen: data.isOpen,
          is_open: data.is_open,
        });
        broadcast({
          ...sharedSnapshot,
          storeMode,
          isOpen: isStoreOpenFromMode(storeMode),
          closedMessage:
            typeof data.closedMessage === 'string' && data.closedMessage.trim()
              ? data.closedMessage.trim()
              : sharedSnapshot.closedMessage,
          isLoaded: true,
        });
      },
      () => {
        // Ignore Firestore rule errors gracefully; API fetch covers sync
      }
    );
  }
}

function detachSharedListeners() {
  if (unsubFirestore) {
    unsubFirestore();
    unsubFirestore = null;
  }
  if (visibilityAttached && typeof document !== 'undefined') {
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    visibilityAttached = false;
  }
}

export function useStoreStatus(): StoreStatusSnapshot & {
  refresh: () => Promise<void>;
} {
  const [snapshot, setSnapshot] = useState<StoreStatusSnapshot>(sharedSnapshot);

  useEffect(() => {
    const listener = (next: StoreStatusSnapshot) => setSnapshot(next);
    listeners.add(listener);
    activeConsumers += 1;

    attachSharedListeners();
    void refreshStoreStatusFromApi();

    return () => {
      listeners.delete(listener);
      activeConsumers = Math.max(0, activeConsumers - 1);
      if (activeConsumers === 0) {
        detachSharedListeners();
      }
    };
  }, []);

  const refresh = useCallback(() => refreshStoreStatusFromApi(), []);

  return {
    ...snapshot,
    refresh,
  };
}
