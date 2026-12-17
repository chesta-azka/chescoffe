import type { NextRequest } from 'next/server';

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
}

interface Bucket {
  timestamps: number[];
}

const buckets = new Map<string, Bucket>();
let lastCleanupMs = 0;

function cleanupStaleBuckets(nowMs: number, maxWindowMs: number): void {
  if (nowMs - lastCleanupMs < 60_000 && buckets.size < 2000) return;
  lastCleanupMs = nowMs;
  const cutoff = nowMs - Math.max(maxWindowMs, 60_000);
  for (const [key, bucket] of buckets.entries()) {
    const active = bucket.timestamps.filter((ts) => ts > cutoff);
    if (active.length === 0) {
      buckets.delete(key);
    } else {
      bucket.timestamps = active;
    }
  }
}

/**
 * Extracts a normalized client IP address from standard proxy headers.
 */
export function extractClientIp(req: NextRequest): string {
  const forwardedFor = req.headers.get('x-forwarded-for');
  if (forwardedFor) {
    const first = forwardedFor.split(',')[0]?.trim();
    if (first && first.length <= 64) {
      return first;
    }
  }
  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp && realIp.length <= 64) {
    return realIp;
  }
  return 'unknown-client';
}

/**
 * Sliding-window in-memory rate limiter keyed by route + IP/user identifier.
 */
export function checkRateLimit(params: {
  key: string;
  limit: number;
  windowMs: number;
  nowMs?: number;
}): RateLimitResult {
  const nowMs = params.nowMs ?? Date.now();
  const safeLimit = Math.max(1, Math.floor(params.limit));
  const safeWindowMs = Math.max(1000, Math.floor(params.windowMs));

  cleanupStaleBuckets(nowMs, safeWindowMs);

  const windowStart = nowMs - safeWindowMs;
  const existing = buckets.get(params.key);
  const recent = existing
    ? existing.timestamps.filter((ts) => ts > windowStart)
    : [];

  if (recent.length >= safeLimit) {
    const oldestInWindow = recent[0] ?? nowMs;
    const retryAfterMs = Math.max(1000, oldestInWindow + safeWindowMs - nowMs);
    buckets.set(params.key, { timestamps: recent });
    return {
      allowed: false,
      limit: safeLimit,
      remaining: 0,
      retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
    };
  }

  recent.push(nowMs);
  buckets.set(params.key, { timestamps: recent });

  return {
    allowed: true,
    limit: safeLimit,
    remaining: Math.max(0, safeLimit - recent.length),
    retryAfterSeconds: 0,
  };
}

export function resetRateLimitStore(): void {
  buckets.clear();
  lastCleanupMs = 0;
}
