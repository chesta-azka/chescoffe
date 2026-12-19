import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import { verifyAdminRequest } from '@/lib/verifyAdmin';
import { isSafeImageUrl, slugifyProductName } from '@/lib/admin-utils';
import { MAX_PRODUCT_STOCK } from '@/lib/order-hardening';
import { sanitizeTextInput } from '@/lib/security';
import {
  normalizeProductImages,
  parseAdminVariantsPayload,
  stripProductHpp,
} from '@/lib/product-variants';
import type { Product, ProductCategory, ProductVariant } from '@/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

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

  const productRef = adminDb.collection('products').doc(productId);
  const existingSnap = await productRef.get();
  if (!existingSnap.exists) {
    return NextResponse.json(
      { error: 'Menu tidak ditemukan.' },
      { status: 404 }
    );
  }
  const existingData = existingSnap.data() as Partial<Product>;

  const updatePayload: Record<string, unknown> = {
    updated_at: FieldValue.serverTimestamp(),
  };

  let hppUpdate: Record<string, number> | null = null;

  if (typeof body.is_available === 'boolean') {
    updatePayload.is_available = body.is_available;
    if (
      body.is_available === true &&
      !Array.isArray(body.variants) &&
      body.stock === undefined
    ) {
      const cleanExisting = stripProductHpp({ ...existingData, id: productId });
      const existingVariants = cleanExisting.variants ?? [];
      const currentTotalStock =
        existingVariants.length > 0
          ? existingVariants.reduce((sum, v) => sum + Math.max(0, v.stock), 0)
          : Math.max(0, Number(existingData.stock ?? 0));
      if (currentTotalStock <= 0) {
        if (existingVariants.length > 0) {
          const restoredVariants = existingVariants.map((v, idx) =>
            idx === 0
              ? { ...v, stock: 15, isAvailable: true }
              : { ...v, stock: Math.max(0, v.stock), isAvailable: v.stock > 0 }
          );
          updatePayload.variants = restoredVariants;
          updatePayload.stock = restoredVariants.reduce((sum, v) => sum + v.stock, 0);
        } else {
          updatePayload.stock = 15;
        }
      }
    }
  }

  if (Array.isArray(body.variants) && body.variants.length > 0) {
    const parsedVariants = parseAdminVariantsPayload(body.variants);
    if (!parsedVariants.ok) {
      return NextResponse.json(
        { error: parsedVariants.error },
        { status: 400 }
      );
    }
    updatePayload.variants = parsedVariants.publicVariants;
    updatePayload.stock = parsedVariants.totalStock;
    updatePayload.base_price = parsedVariants.lowestAvailablePrice;
    updatePayload.is_available =
      parsedVariants.totalStock === 0
        ? false
        : typeof body.is_available === 'boolean'
          ? body.is_available
          : true;
    hppUpdate = parsedVariants.hppByVariant;
  } else if (body.stock !== undefined) {
    const stockNum = Number(body.stock);
    if (
      !Number.isFinite(stockNum) ||
      !Number.isInteger(stockNum) ||
      stockNum < 0 ||
      stockNum > MAX_PRODUCT_STOCK
    ) {
      return NextResponse.json(
        { error: `Stok menu harus berupa bilangan bulat 0–${MAX_PRODUCT_STOCK}.` },
        { status: 400 }
      );
    }
    updatePayload.stock = stockNum;
    if (stockNum === 0 && typeof body.is_available !== 'boolean') {
      updatePayload.is_available = false;
    } else if (stockNum > 0 && body.is_available === undefined) {
      updatePayload.is_available = true;
    }

    const cleanExisting = stripProductHpp({ ...existingData, id: productId });
    if (cleanExisting.variants && cleanExisting.variants.length > 0) {
      const updatedVariants: ProductVariant[] = cleanExisting.variants.map((v, idx) => {
        if (stockNum === 0) {
          return { ...v, stock: 0, isAvailable: false };
        }
        if (idx === 0) {
          return { ...v, stock: stockNum, isAvailable: true };
        }
        return v;
      });
      if (stockNum > 0) {
        const otherStock = updatedVariants
          .slice(1)
          .reduce((sum, v) => sum + v.stock, 0);
        if (otherStock >= stockNum) {
          updatedVariants[0] = { ...updatedVariants[0], stock: stockNum, isAvailable: true };
          for (let i = 1; i < updatedVariants.length; i += 1) {
            updatedVariants[i] = { ...updatedVariants[i], stock: 0, isAvailable: false };
          }
        } else {
          updatedVariants[0] = {
            ...updatedVariants[0],
            stock: stockNum - otherStock,
            isAvailable: stockNum - otherStock > 0,
          };
        }
      }
      updatePayload.variants = updatedVariants;
    }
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

  if (body.base_price !== undefined && !Array.isArray(body.variants)) {
    const basePrice = Number(body.base_price);
    if (!Number.isFinite(basePrice) || basePrice < 0 || basePrice > 10000000) {
      return NextResponse.json(
        { error: 'Harga menu tidak valid.' },
        { status: 400 }
      );
    }
    updatePayload.base_price = Math.round(basePrice);
  }

  if (Array.isArray(body.images)) {
    const rawImages = body.images
      .filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
      .map((u) => u.trim());
    for (const url of rawImages) {
      if (!isSafeImageUrl(url)) {
        return NextResponse.json(
          { error: 'Semua URL foto produk harus menggunakan https:// atau /images/.' },
          { status: 400 }
        );
      }
    }
    const primaryCandidate =
      typeof body.image_url === 'string' && isSafeImageUrl(body.image_url)
        ? body.image_url.trim()
        : rawImages[0] ?? existingData.image_url;
    const sanitizedImages = normalizeProductImages(rawImages, primaryCandidate);
    updatePayload.images = sanitizedImages;
    updatePayload.image_url = sanitizedImages[0];
  } else if (typeof body.image_url === 'string') {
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
    const batch = adminDb.batch();
    batch.update(productRef, updatePayload);
    if (hppUpdate) {
      batch.set(
        adminDb.collection('product_secrets').doc(productId),
        {
          hppByVariant: hppUpdate,
          updated_at: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    }
    await batch.commit();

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
    const batch = adminDb.batch();
    batch.delete(adminDb.collection('products').doc(productId));
    batch.delete(adminDb.collection('product_secrets').doc(productId));
    await batch.commit();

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
