'use client';

import { auth } from '@/lib/firebase/client';

export interface AdminFetchOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  forceRefreshToken?: boolean;
  signal?: AbortSignal;
}

/**
 * Standardized authenticated fetch wrapper for all /api/admin/* calls.
 * Always pulls a fresh Firebase ID token (`getIdToken(true)`) so admin
 * mutations never fail silently with stale tokens or bypass server validation.
 */
export async function adminFetch<T = Record<string, unknown>>(
  url: string,
  options: AdminFetchOptions = {}
): Promise<T> {
  const currentUser = auth?.currentUser ?? null;
  if (!currentUser) {
    throw new Error('Sesi admin belum aktif. Silakan masuk ulang.');
  }

  let token: string | null = null;
  try {
    token = await currentUser.getIdToken(options.forceRefreshToken !== false);
  } catch {
    token = await currentUser.getIdToken(false).catch(() => null);
  }

  if (!token) {
    throw new Error('Token sesi admin tidak valid atau kedaluwarsa. Silakan login ulang.');
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
  };

  let serializedBody: string | undefined;
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    serializedBody = JSON.stringify(options.body);
  }

  const res = await fetch(url, {
    method: options.method ?? 'GET',
    headers,
    body: serializedBody,
    cache: 'no-store',
    signal: options.signal,
  });

  const payload = (await res.json().catch(() => ({}))) as {
    error?: string;
  } & T;

  if (!res.ok) {
    throw new Error(
      typeof payload.error === 'string' && payload.error.trim()
        ? payload.error
        : `Permintaan admin gagal (HTTP ${res.status}).`
    );
  }

  return payload;
}
