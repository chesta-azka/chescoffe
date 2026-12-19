import { NextRequest, NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/lib/firebase/admin';
import { checkRateLimit, extractClientIp } from '@/lib/rateLimit';
import {
  DEFAULT_COD_MAX_AMOUNT,
  normalizeCodMaxAmount,
} from '@/lib/cod-anti-fiktif';
import { evaluateCodEligibility } from '@/lib/guest-profile';
import {
  isValidIndonesianWhatsApp,
  normalizeIndonesianPhone,
  toIndonesianPhoneVariants,
} from '@/lib/shipping';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
  Pragma: 'no-cache',
} as const;

export async function GET(req: NextRequest) {
  const clientIp = extractClientIp(req);
  const rl = checkRateLimit({
    key: `cod-check:${clientIp}`,
    limit: 30,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Terlalu banyak permintaan cek COD.' },
      {
        status: 429,
        headers: {
          ...NO_STORE_HEADERS,
          'Retry-After': String(rl.retryAfterSeconds),
        },
      }
    );
  }

  const rawPhone = req.nextUrl.searchParams.get('phone')?.trim() ?? '';
  const totalParam = Number(req.nextUrl.searchParams.get('total') ?? 0);
  const grandTotal = Number.isFinite(totalParam) && totalParam >= 0 ? Math.round(totalParam) : 0;

  let uid: string | null = null;
  const authHeader = req.headers.get('authorization');
  if (authHeader?.startsWith('Bearer ') && adminAuth) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token) {
      try {
        const decoded = await adminAuth.verifyIdToken(token);
        uid = decoded.uid;
      } catch {
        uid = null;
      }
    }
  }

  if (!adminDb) {
    const evalResult = evaluateCodEligibility({
      grandTotal,
      isBlocked: false,
      maxAmount: DEFAULT_COD_MAX_AMOUNT,
    });
    return NextResponse.json(
      {
        ok: true,
        blocked: false,
        maxAmount: evalResult.maxAmount,
        eligible: evalResult.eligible,
        reason: evalResult.reason,
        message: evalResult.message,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const [storeStatusSnap, mainSettingsSnap] = await Promise.all([
      adminDb.collection('settings').doc('store').get(),
      adminDb.collection('store_settings').doc('main').get().catch(() => null),
    ]);

    const storeData = storeStatusSnap.exists
      ? (storeStatusSnap.data() as Record<string, unknown>)
      : undefined;
    const mainData = mainSettingsSnap?.exists
      ? (mainSettingsSnap.data() as Record<string, unknown>)
      : undefined;

    const maxAmount = normalizeCodMaxAmount(
      storeData?.codMaxAmount ??
        storeData?.cod_max_amount ??
        mainData?.cod_max_amount ??
        mainData?.codMaxAmount
    );

    let isBlocked = false;

    const checks: Array<Promise<boolean>> = [];

    if (uid) {
      checks.push(
        adminDb
          .collection('users')
          .doc(uid)
          .get()
          .then((snap) => {
            if (!snap.exists) return false;
            const d = snap.data() as { isCodBlocked?: unknown; isBlacklisted?: unknown };
            return d.isCodBlocked === true || d.isBlacklisted === true;
          })
      );
    }

    if (rawPhone && isValidIndonesianWhatsApp(rawPhone)) {
      const normalized = normalizeIndonesianPhone(rawPhone);
      const variants = toIndonesianPhoneVariants(normalized);
      for (const variant of variants) {
        checks.push(
          adminDb
            .collection('cod_blacklist')
            .doc(variant)
            .get()
            .then((s) => s.exists)
        );
        checks.push(
          adminDb
            .collection('blacklisted_phones')
            .doc(variant)
            .get()
            .then((s) => s.exists)
        );
      }
      if (variants.length > 0) {
        checks.push(
          adminDb
            .collection('users')
            .where('phone', 'in', variants.slice(0, 10))
            .limit(5)
            .get()
            .then((qs) =>
              qs.docs.some((d) => {
                const u = d.data() as { isCodBlocked?: unknown; isBlacklisted?: unknown };
                return u.isCodBlocked === true || u.isBlacklisted === true;
              })
            )
            .catch(() => false)
        );
      }
    }

    if (checks.length > 0) {
      const results = await Promise.all(checks);
      isBlocked = results.some(Boolean);
    }

    const evalResult = evaluateCodEligibility({
      grandTotal,
      isBlocked,
      maxAmount,
    });

    return NextResponse.json(
      {
        ok: true,
        blocked: isBlocked,
        maxAmount: evalResult.maxAmount,
        eligible: evalResult.eligible,
        reason: evalResult.reason,
        message: evalResult.message,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error('GET /api/cod/check error:', error);
    return NextResponse.json(
      {
        ok: false,
        blocked: false,
        maxAmount: DEFAULT_COD_MAX_AMOUNT,
        eligible: false,
        reason: 'error',
        message: 'Gagal memverifikasi status COD.',
      },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
