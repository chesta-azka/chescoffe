import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import { verifyAdminRequest } from '@/lib/auth/verifyAdmin';
import { isSafeImageUrl, slugifyProductName } from '@/lib/admin-utils';
import { DEFAULT_ADDONS } from '@/lib/cart-utils';
import { sanitizeTextInput } from '@/lib/security';
import type { ProductCategory } from '@/types';

export const runtime = 'nodejs';

const VALID_CATEGORIES: ReadonlySet<ProductCategory> = new Set([
  'Coffee',
  'Non-Coffee',
  'Literan',
]);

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

  const name = sanitizeTextInput(body.name, 100);
  const description = sanitizeTextInput(body.description, 300);
  const category =
    typeof body.category === 'string'
      ? (body.category as ProductCategory)
      : null;
  const basePrice = Number(body.base_price);
  const imageUrl =
    typeof body.image_url === 'string' ? body.image_url.trim() : '';
  const isAvailable =
    typeof body.is_available === 'boolean' ? body.is_available : true;
  const isFeatured =
    typeof body.is_featured === 'boolean' ? body.is_featured : false;
  const sortOrder = Number.isFinite(Number(body.sort_order))
    ? Math.max(0, Math.min(10000, Math.round(Number(body.sort_order))))
    : 10;

  if (name.length < 2 || name.length > 100) {
    return NextResponse.json(
      { error: 'Nama menu harus 2–100 karakter.' },
      { status: 400 }
    );
  }

  if (description.length < 4 || description.length > 300) {
    return NextResponse.json(
      { error: 'Deskripsi menu harus 4–300 karakter.' },
      { status: 400 }
    );
  }

  if (!category || !VALID_CATEGORIES.has(category)) {
    return NextResponse.json(
      { error: 'Kategori menu tidak valid.' },
      { status: 400 }
    );
  }

  if (!Number.isFinite(basePrice) || basePrice < 0 || basePrice > 10000000) {
    return NextResponse.json(
      { error: 'Harga menu tidak valid.' },
      { status: 400 }
    );
  }

  if (!isSafeImageUrl(imageUrl)) {
    return NextResponse.json(
      { error: 'URL gambar harus menggunakan https:// atau path lokal /images/.' },
      { status: 400 }
    );
  }

  const slug = slugifyProductName(name);
  const docId =
    typeof body.id === 'string' && /^[a-zA-Z0-9_-]{2,80}$/.test(body.id)
      ? body.id
      : slug;

  try {
    await adminDb
      .collection('products')
      .doc(docId)
      .set({
        name,
        slug,
        description,
        category,
        base_price: Math.round(basePrice),
        image_url: imageUrl,
        is_available: isAvailable,
        is_featured: isFeatured,
        sort_order: sortOrder,
        allowed_temperatures: ['Ice', 'Hot'],
        allowed_sugar_levels: ['Normal', 'Less Sugar', 'No Sugar'],
        addons: DEFAULT_ADDONS,
        created_at: FieldValue.serverTimestamp(),
        updated_at: FieldValue.serverTimestamp(),
      });

    return NextResponse.json({
      ok: true,
      id: docId,
      created_by: auth.admin.email,
    });
  } catch (error) {
    console.error('Admin create product error:', error);
    return NextResponse.json(
      { error: 'Gagal menyimpan menu baru di Firestore.' },
      { status: 500 }
    );
  }
}
