export type StoreMode = 'OPEN' | 'PICKUP_ONLY' | 'CLOSED';

export const QUEUE_ETA_THRESHOLD = 3;
export const QUEUE_ETA_EXTRA_MINUTES = 10;

export function parseStoreMode(value: unknown): StoreMode | null {
  if (typeof value !== 'string') return null;
  const upper = value.trim().toUpperCase();
  if (upper === 'OPEN' || upper === 'PICKUP_ONLY' || upper === 'CLOSED') {
    return upper;
  }
  return null;
}

export function resolveStoreMode(data?: {
  storeMode?: unknown;
  store_mode?: unknown;
  isOpen?: unknown;
  is_open?: unknown;
} | null): StoreMode {
  if (!data) return 'OPEN';
  const explicit =
    parseStoreMode(data.storeMode) ?? parseStoreMode(data.store_mode);
  if (explicit) return explicit;

  if (typeof data.isOpen === 'boolean') {
    return data.isOpen ? 'OPEN' : 'CLOSED';
  }
  if (typeof data.is_open === 'boolean') {
    return data.is_open ? 'OPEN' : 'CLOSED';
  }
  return 'OPEN';
}

export function isStoreOpenFromMode(mode: StoreMode): boolean {
  return mode !== 'CLOSED';
}

export function computeQueueDelayMinutes(activePrepCount: number): number {
  if (!Number.isFinite(activePrepCount) || activePrepCount < QUEUE_ETA_THRESHOLD) {
    return 0;
  }
  return QUEUE_ETA_EXTRA_MINUTES;
}

export function getStoreModeLabel(mode: StoreMode): string {
  switch (mode) {
    case 'OPEN':
      return 'Buka';
    case 'PICKUP_ONLY':
      return 'Pick-Up Only';
    case 'CLOSED':
      return 'Tutup';
  }
}
