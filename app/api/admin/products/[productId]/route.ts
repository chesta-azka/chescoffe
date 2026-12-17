import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import { verifyAdminRequest } from '@/lib/auth/verifyAdmin';
import { isSafeImageUrl, slugifyProductName } from '@/lib/admin-utils';
import { sanitizeTextInput } from '@/lib/security';
import type { ProductCategory } from '@/types';

export const runtime = 'nodejs';

const PRODUCT_ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;
const VALID_CATEGORIES: ReadonlySet<ProductCategory> = new Set([
  'Coffee',
  'Non-Coffee',
  'Literan',
]);

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ productId: string }> }
) {
  const auth = await verifyAdminRequest(req);
  if (!auth.ok) return auth.response;

  if (!adminDb) {
    return NextResponse.json(
      { error: 'Sambungan database Firebase sedang diputuskan.' },
      { status: 503 }
    );
  }

  const { productId } = await context.params;
  if (!PRODUCT_ID_PATTERN.test(productId)) {
    return NextResponse.json(
      { error: 'ID produk tidak valid.' },
      { status: 400 }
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

  const updatePayload: Record<string, unknown> = {
    updated_at: FieldValue.serverTimestamp(),
  };

  if (typeof body.is_available === 'boolean') {
    updatePayload.is_available = body.is_available;
  }

  if (typeof body.is_featured === 'boolean') {
    updatePayload.is_featured = body.is_featured;
  }

  if (body.sort_order !== undefined) {
    const sortOrder = Number(body.sort_order);
    if (!Number.isFinite(sortOrder) || sortOrder < 0 || sortOrder > 10000) {
      return NextResponse.json(
        { error: 'Urutan tampil menu tidak valid.' },
        { status: 400 }
      );
    }
    updatePayload.sort_order = Math.round(sortOrder);
  }

  if (typeof body.name === 'string') {
    const trimmed = sanitizeTextInput(body.name, 100);
    if (trimmed.length < 2 || trimmed.length > 100) {
      return NextResponse.json(
        { error: 'Nama menu harus 2–100 karakter.' },
        { status: 400 }
      );
    }
    updatePayload.name = trimmed;
    updatePayload.slug = slugifyProductName(trimmed);
  }

  if (typeof body.description === 'string') {
    const trimmed = sanitizeTextInput(body.description, 300);
    if (trimmed.length < 4 || trimmed.length > 300) {
      return NextResponse.json(
        { error: 'Deskripsi menu harus 4–300 karakter.' },
        { status: 400 }
      );
    }
    updatePayload.description = trimmed;
  }

  if (typeof body.category === 'string') {
    if (!VALID_CATEGORIES.has(body.category as ProductCategory)) {
      return NextResponse.json(
        { error: 'Kategori menu tidak valid.' },
        { status: 400 }
      );
    }
    updatePayload.category = body.category;
  }

  if (body.base_price !== undefined) {
    const basePrice = Number(body.base_price);
    if (!Number.isFinite(basePrice) || basePrice < 0 || basePrice > 10000000) {
      return NextResponse.json(
        { error: 'Harga menu tidak valid.' },
        { status: 400 }
      );
    }
    updatePayload.base_price = Math.round(basePrice);
  }

  if (typeof body.image_url === 'string') {
    const trimmed = body.image_url.trim();
    if (!isSafeImageUrl(trimmed)) {
      return NextResponse.json(
        { error: 'URL gambar harus https:// atau /images/.' },
        { status: 400 }
      );
    }
    updatePayload.image_url = trimmed;
  }

  try {
    await adminDb.collection('products').doc(productId).update(updatePayload);
    return NextResponse.json({
      ok: true,
      id: productId,
      updated_by: auth.admin.email,
    });
  } catch (error) {
    console.error('Admin update product error:', error);
    return NextResponse.json(
      { error: 'Gagal memperbarui menu di Firestore.' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ productId: string }> }
) {
  const auth = await verifyAdminRequest(req);
  if (!auth.ok) return auth.response;

  if (!adminDb) {
    return NextResponse.json(
      { error: 'Sambungan database Firebase sedang diputuskan.' },
      { status: 503 }
    );
  }

  const { productId } = await context.params;
  if (!PRODUCT_ID_PATTERN.test(productId)) {
    return NextResponse.json(
      { error: 'ID produk tidak valid.' },
      { status: 400 }
    );
  }

  try {
    await adminDb.collection('products').doc(productId).delete();
    return NextResponse.json({
      ok: true,
      id: productId,
      deleted_by: auth.admin.email,
    });
  } catch (error) {
    console.error('Admin delete product error:', error);
    return NextResponse.json(
      { error: 'Gagal menghapus menu di Firestore.' },
      { status: 500 }
    );
  }
}
