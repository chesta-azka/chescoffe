import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase/admin';
import { DEFAULT_PROMO_BANNERS, isSafeBannerHref, isSafeBannerImageUrl } from '@/lib/banners';
import type { PromoBanner } from '@/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function mapPublicBannerDoc(
  id: string,
  raw: Record<string, unknown>
): PromoBanner | null {
  if (raw.isActive === false) return null;
  const imageUrl = typeof raw.imageUrl === 'string' ? raw.imageUrl.trim() : '';
  if (!isSafeBannerImageUrl(imageUrl)) return null;

  const ctaHref =
    typeof raw.ctaHref === 'string' && isSafeBannerHref(raw.ctaHref)
      ? raw.ctaHref.trim()
      : '/menu';

  return {
    id,
    title: String(raw.title ?? '').trim() || 'Promo Chescoffe',
    subtitle: String(raw.subtitle ?? '').trim(),
    badge: String(raw.badge ?? 'PROMO').trim(),
    ctaLabel: String(raw.ctaLabel ?? 'Lihat Menu').trim(),
    ctaHref,
    imageUrl,
    sortOrder: Number(raw.sortOrder ?? 1),
    isActive: true,
  };
}

export async function GET() {
  if (!adminDb) {
    return NextResponse.json(
      { banners: DEFAULT_PROMO_BANNERS, source: 'default' },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    const snap = await adminDb
      .collection('banners')
      .orderBy('sortOrder', 'asc')
      .get();

    if (snap.empty) {
      return NextResponse.json(
        { banners: DEFAULT_PROMO_BANNERS, source: 'default' },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const banners = snap.docs
      .map((docSnap) =>
        mapPublicBannerDoc(docSnap.id, docSnap.data() as Record<string, unknown>)
      )
      .filter((b): b is PromoBanner => b !== null);

    if (banners.length === 0) {
      return NextResponse.json(
        { banners: DEFAULT_PROMO_BANNERS, source: 'default' },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    return NextResponse.json(
      { banners, source: 'firestore' },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.warn('GET /api/banners fallback to defaults:', error);
    return NextResponse.json(
      { banners: DEFAULT_PROMO_BANNERS, source: 'default' },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
