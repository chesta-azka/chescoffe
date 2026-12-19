import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase/admin';
import { verifyAdminRequest } from '@/lib/verifyAdmin';
import type { AuditLogCategory, AuditLogEntry } from '@/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const VALID_CATEGORIES = new Set<AuditLogCategory>([
  'ORDER',
  'ADMIN',
  'SECURITY',
]);

export async function GET(req: NextRequest) {
  const auth = await verifyAdminRequest(req);
  if (!auth.ok) return auth.response;

  if (!adminDb) {
    return NextResponse.json(
      { error: 'Sambungan database Firebase sedang tidak tersedia.' },
      { status: 503 }
    );
  }

  const rawCategory = req.nextUrl.searchParams.get('category')?.trim().toUpperCase() || 'ALL';
  const categoryFilter = VALID_CATEGORIES.has(rawCategory as AuditLogCategory)
    ? (rawCategory as AuditLogCategory)
    : null;

  const rawLimit = Number(req.nextUrl.searchParams.get('limit') ?? 50);
  const pageLimit = Number.isFinite(rawLimit)
    ? Math.min(50, Math.max(1, Math.floor(rawLimit)))
    : 50;

  const rawBeforeMs = Number(req.nextUrl.searchParams.get('beforeMs') ?? 0);
  const beforeMs =
    Number.isFinite(rawBeforeMs) && rawBeforeMs > 0
      ? Math.floor(rawBeforeMs)
      : null;

  try {
    // Query ordered by createdAtMs desc (single-field index, zero composite index failures)
    let queryRef: FirebaseFirestore.Query = adminDb
      .collection('audit_logs')
      .orderBy('createdAtMs', 'desc');

    if (beforeMs) {
      queryRef = queryRef.where('createdAtMs', '<', beforeMs);
    }

    // Fetch slightly more when category filter is active so a filtered page stays useful
    const fetchLimit = categoryFilter ? Math.min(150, pageLimit * 3) : pageLimit + 1;
    const snap = await queryRef.limit(fetchLimit).get();

    const mapped: AuditLogEntry[] = [];
    let lastScannedMs: number | null = null;

    for (const docSnap of snap.docs) {
      const data = docSnap.data() as Record<string, unknown>;
      const createdAtMs =
        typeof data.createdAtMs === 'number' && Number.isFinite(data.createdAtMs)
          ? data.createdAtMs
          : Date.now();
      lastScannedMs = createdAtMs;

      const category: AuditLogCategory =
        data.category === 'ORDER' ||
        data.category === 'ADMIN' ||
        data.category === 'SECURITY'
          ? data.category
          : 'ADMIN';

      if (categoryFilter && category !== categoryFilter) {
        continue;
      }

      mapped.push({
        id: docSnap.id,
        category,
        action: String(data.action ?? 'UNKNOWN_ACTION'),
        actor: String(data.actor ?? 'system'),
        metadata:
          data.metadata && typeof data.metadata === 'object'
            ? (data.metadata as Record<string, unknown>)
            : {},
        createdAtMs,
        createdAt: new Date(createdAtMs).toISOString(),
      });

      if (mapped.length >= pageLimit) break;
    }

    const hasMore = categoryFilter
      ? snap.docs.length >= fetchLimit
      : snap.docs.length > pageLimit;

    const nextCursorMs =
      mapped.length > 0
        ? mapped[mapped.length - 1].createdAtMs
        : lastScannedMs;

    return NextResponse.json(
      {
        logs: mapped,
        hasMore,
        nextCursorMs: hasMore ? nextCursorMs : null,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('GET /api/admin/logs error:', error);
    return NextResponse.json(
      { error: 'Gagal memuat log sistem.' },
      { status: 500 }
    );
  }
}
