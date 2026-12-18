import { sanitizeTextInput } from './security';
import type { LivePresenceUser } from '../types';

export const PRESENCE_STALE_MS = 5 * 60 * 1000; // 5 minutes safety window

export function sanitizePresencePath(rawPath: string | null | undefined): string {
  if (typeof rawPath !== 'string' || !rawPath.trim()) return '/';
  // Strip query strings / hashes so tokens or personal params are never exposed
  const base = rawPath.split('?')[0]?.split('#')[0]?.trim() || '/';
  if (!base.startsWith('/')) return '/';
  return base.slice(0, 80);
}

export function isBuyerPresencePath(path: string): boolean {
  const clean = sanitizePresencePath(path);
  return !clean.startsWith('/admin') && !clean.startsWith('/kurir');
}

export function buildPresencePayload(input: {
  uid?: string | null;
  name?: string | null;
  currentPath?: string | null;
  nowMs?: number;
}): Omit<LivePresenceUser, 'sessionId'> {
  const uid =
    typeof input.uid === 'string' && input.uid.trim() ? input.uid.trim().slice(0, 128) : null;
  const isGuest = !uid;
  const cleanName = sanitizeTextInput(input.name, 40) || (isGuest ? 'Guest' : 'Member');

  return {
    uid,
    name: cleanName,
    isGuest,
    currentPath: sanitizePresencePath(input.currentPath),
    lastActive: typeof input.nowMs === 'number' && Number.isFinite(input.nowMs) ? input.nowMs : Date.now(),
  };
}

export function parseLivePresenceSnapshot(
  rawMap: Record<string, unknown> | null | undefined,
  nowMs: number = Date.now()
): LivePresenceUser[] {
  if (!rawMap || typeof rawMap !== 'object') return [];

  const list: LivePresenceUser[] = [];

  for (const [sessionId, rawVal] of Object.entries(rawMap)) {
    if (!rawVal || typeof rawVal !== 'object') continue;
    const rec = rawVal as Record<string, unknown>;
    const lastActive =
      typeof rec.lastActive === 'number' && Number.isFinite(rec.lastActive)
        ? rec.lastActive
        : 0;
    if (lastActive > 0 && nowMs - lastActive > PRESENCE_STALE_MS) {
      continue;
    }

    const uid =
      typeof rec.uid === 'string' && rec.uid.trim() ? rec.uid.trim().slice(0, 128) : null;
    const isGuest = typeof rec.isGuest === 'boolean' ? rec.isGuest : !uid;
    const name =
      sanitizeTextInput(rec.name, 40) || (isGuest ? 'Guest' : 'Member');
    const currentPath = sanitizePresencePath(
      typeof rec.currentPath === 'string' ? rec.currentPath : '/'
    );

    list.push({
      sessionId,
      uid,
      name,
      isGuest,
      currentPath,
      lastActive: lastActive || nowMs,
    });
  }

  return list.sort((a, b) => b.lastActive - a.lastActive);
}

export function formatPresencePathLabel(path: string): string {
  const clean = sanitizePresencePath(path);
  if (clean === '/') return '/ (Beranda)';
  if (clean === '/menu') return '/menu';
  if (clean === '/checkout') return '/checkout';
  if (clean === '/orders') return '/orders';
  if (clean === '/profile') return '/profile';
  if (clean.startsWith('/track/')) return clean;
  return clean;
}
