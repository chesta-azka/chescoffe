import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import { verifyAdminRequest } from '@/lib/verifyAdmin';
import {
  DEFAULT_PROMO_BANNERS,
  isValidBannerId,
  sanitizeBannerPayload,
} from '@/lib/banners';
import type { PromoBanner } from '@/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function mapBannerDoc(id: string, raw: Record<string, unknown>): PromoBanner {
  return {
    id,
    title: String(raw.title ?? ''),
    subtitle: String(raw.subtitle ?? ''),
    badge: String(raw.badge ?? 'PROMO'),
    ctaLabel: String(raw.ctaLabel ?? 'Pesan Sekarang'),
    ctaHref: String(raw.ctaHref ?? '/menu'),
    imageUrl: String(raw.imageUrl ?? '/images/hero-editorial-coffee.jpg'),
    sortOrder: Number(raw.sortOrder ?? 1),
    isActive: raw.isActive !== false,
  };
}

export async function GET(req: NextRequest) {
  const auth = await verifyAdminRequest(req);
  if (!auth.ok) return auth.response;

  if (!adminDb) {
    return NextResponse.json(
      { error: 'Sambungan database Firebase sedang diputuskan.' },
      { status: 503 }
    );
  }

  try {
    const snap = await adminDb
      .collection('banners')
      .orderBy('sortOrder', 'asc')
      .get();

    const banners: PromoBanner[] = snap.docs.map((docSnap) =>
      mapBannerDoc(docSnap.id, docSnap.data() as Record<string, unknown>)
    );

    return NextResponse.json(
      { banners },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('Admin GET banners error:', error);
    return NextResponse.json(
      { error: 'Gagal memuat daftar banner promo.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await verifyAdminRequest(req);
  if (!auth.ok) return auth.response;

  if (!adminDb) {
    return NextResponse.json(
      { error: 'Sambungan database Firebase sedang diputuskan.' },
      { status: 503 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: 'Payload JSON tidak valid.' },
      { status: 400 }
    );
  }

  if (body.seedDefaults === true) {
    try {
      const batch = adminDb.batch();
      for (const banner of DEFAULT_PROMO_BANNERS) {
        const ref = adminDb.collection('banners').doc(banner.id);
        batch.set(
          ref,
          {
            ...banner,
            created_at: FieldValue.serverTimestamp(),
            updated_at: FieldValue.serverTimestamp(),
            updated_by: auth.admin.email,
          },
          { merge: true }
        );
      }
      await batch.commit();
      return NextResponse.json(
        { ok: true, banners: DEFAULT_PROMO_BANNERS },
        { status: 201 }
      );
    } catch (error) {
      console.error('Admin seed banners error:', error);
      return NextResponse.json(
        { error: 'Gagal mengisi banner default.' },
        { status: 500 }
      );
    }
  }

  const parsed = sanitizeBannerPayload(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  try {
    const ref = adminDb.collection('banners').doc(parsed.banner.id);
    const existing = await ref.get();
    const docId = existing.exists
      ? `${parsed.banner.id.slice(0, 46)}-${Date.now().toString(36)}`
      : parsed.banner.id;

    const finalBanner: PromoBanner = { ...parsed.banner, id: docId };

    await adminDb
      .collection('banners')
      .doc(docId)
      .set({
        ...finalBanner,
        created_at: FieldValue.serverTimestamp(),
        updated_at: FieldValue.serverTimestamp(),
        created_by: auth.admin.email,
      });

    return NextResponse.json(
      { ok: true, banner: finalBanner },
      { status: 201 }
    );
  } catch (error) {
    console.error('Admin POST banner error:', error);
    return NextResponse.json(
      { error: 'Gagal menyimpan banner baru.' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  const auth = await verifyAdminRequest(req);
  if (!auth.ok) return auth.response;

  if (!adminDb) {
    return NextResponse.json(
      { error: 'Sambungan database Firebase sedang diputuskan.' },
      { status: 503 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: 'Payload JSON tidak valid.' },
      { status: 400 }
    );
  }

  const id = typeof body.id === 'string' ? body.id.trim().toLowerCase() : '';
  if (!isValidBannerId(id)) {
    return NextResponse.json(
      { error: 'ID banner tidak valid.' },
      { status: 400 }
    );
  }

  try {
    const ref = adminDb.collection('banners').doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json(
        { error: `Banner "${id}" tidak ditemukan.` },
        { status: 404 }
      );
    }

    const current = mapBannerDoc(snap.id, snap.data() as Record<string, unknown>);
    const mergedRaw: Record<string, unknown> = {
      ...current,
      ...body,
      id,
    };

    const parsed = sanitizeBannerPayload(mergedRaw, id);
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }

    await ref.update({
      ...parsed.banner,
      updated_at: FieldValue.serverTimestamp(),
      updated_by: auth.admin.email,
    });

    return NextResponse.json({ ok: true, banner: parsed.banner });
  } catch (error) {
    console.error('Admin PATCH banner error:', error);
    return NextResponse.json(
      { error: 'Gagal memperbarui banner.' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await verifyAdminRequest(req);
  if (!auth.ok) return auth.response;

  if (!adminDb) {
    return NextResponse.json(
      { error: 'Sambungan database Firebase sedang diputuskan.' },
      { status: 503 }
    );
  }

  const queryId = req.nextUrl.searchParams.get('id');
  let id = typeof queryId === 'string' ? queryId.trim().toLowerCase() : '';
  if (!id) {
    try {
      const body = (await req.json()) as { id?: unknown };
      if (typeof body.id === 'string') {
        id = body.id.trim().toLowerCase();
      }
    } catch {
      // Ignore empty body
    }
  }

  if (!isValidBannerId(id)) {
    return NextResponse.json(
      { error: 'ID banner tidak valid.' },
      { status: 400 }
    );
  }

  try {
    await adminDb.collection('banners').doc(id).delete();
    return NextResponse.json({ ok: true, id });
  } catch (error) {
    console.error('Admin DELETE banner error:', error);
    return NextResponse.json(
      { error: 'Gagal menghapus banner.' },
      { status: 500 }
    );
  }
}
