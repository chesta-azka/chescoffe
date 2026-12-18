import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import { verifyAdminRequest } from '@/lib/verifyAdmin';
import { logAuditEvent } from '@/lib/auditLog';
import { isSafeImageUrl, slugifyProductName } from '@/lib/admin-utils';
import { DEFAULT_ADDONS } from '@/lib/cart-utils';
import { DEFAULT_PRODUCTS } from '@/lib/seed-data';
import { DEFAULT_PRODUCT_STOCK, MAX_PRODUCT_STOCK } from '@/lib/order-hardening';
import { sanitizeTextInput } from '@/lib/security';
import {
  buildDefaultHppMap,
  buildDefaultVariantsForProduct,
  normalizeProductImages,
  parseAdminVariantsPayload,
  stripProductHpp,
} from '@/lib/product-variants';
import type {
  AdminProduct,
  AdminProductVariant,
  Product,
  ProductCategory,
  ProductVariantId,
} from '@/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VALID_CATEGORIES: ReadonlySet<ProductCategory> = new Set([
  'Coffee',
  'Non-Coffee',
  'Literan',
]);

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
    const [productsSnap, secretsSnap] = await Promise.all([
      adminDb.collection('products').get(),
      adminDb.collection('product_secrets').get(),
    ]);

    const secretsById = new Map<string, Partial<Record<ProductVariantId, number>>>();
    for (const secretDoc of secretsSnap.docs) {
      const data = secretDoc.data() as {
        hppByVariant?: Partial<Record<ProductVariantId, number>>;
      };
      if (data?.hppByVariant && typeof data.hppByVariant === 'object') {
        secretsById.set(secretDoc.id, data.hppByVariant);
      }
    }

    const adminProducts: AdminProduct[] = productsSnap.docs
      .map((docSnap) => {
        const raw = docSnap.data() as Partial<Product>;
        const cleanPublic = stripProductHpp({ ...raw, id: docSnap.id });
        const secretHpp = secretsById.get(docSnap.id);
        const fallbackHpp = buildDefaultHppMap(cleanPublic.variants ?? []);
        const adminVariants: AdminProductVariant[] = (
          cleanPublic.variants ?? []
        ).map((v) => ({
          ...v,
          hpp:
            secretHpp && typeof secretHpp[v.id] === 'number'
              ? Number(secretHpp[v.id])
              : fallbackHpp[v.id],
        }));

        return {
          ...cleanPublic,
          variants: adminVariants,
        };
      })
      .sort((a, b) => (a.sort_order ?? 999) - (b.sort_order ?? 999));

    return NextResponse.json(
      { products: adminProducts },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('Admin GET products error:', error);
    return NextResponse.json(
      { error: 'Gagal memuat data produk dan HPP admin.' },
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

  // Batch seed default menu items + secret HPP map securely via Admin SDK
  if (body.seedDefaults === true) {
    try {
      const batch = adminDb.batch();
      for (const product of DEFAULT_PRODUCTS) {
        const cleanProduct = stripProductHpp(product);
        const hppByVariant = buildDefaultHppMap(cleanProduct.variants ?? []);
        const ref = adminDb.collection('products').doc(cleanProduct.id);
        const secretRef = adminDb.collection('product_secrets').doc(cleanProduct.id);

        batch.set(
          ref,
          {
            name: cleanProduct.name,
            slug: cleanProduct.slug,
            description: cleanProduct.description,
            category: cleanProduct.category,
            base_price: cleanProduct.base_price,
            image_url: cleanProduct.image_url,
            images: cleanProduct.images,
            variants: cleanProduct.variants,
            is_available: cleanProduct.is_available,
            stock: cleanProduct.stock ?? DEFAULT_PRODUCT_STOCK,
            is_featured: cleanProduct.is_featured,
            sort_order: cleanProduct.sort_order,
            allowed_temperatures: cleanProduct.allowed_temperatures,
            allowed_sugar_levels: cleanProduct.allowed_sugar_levels,
            addons: cleanProduct.addons,
            created_at: FieldValue.serverTimestamp(),
            updated_at: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );

        batch.set(
          secretRef,
          {
            hppByVariant,
            updated_at: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      }
      await batch.commit();
      return NextResponse.json({
        ok: true,
        seeded: DEFAULT_PRODUCTS.length,
        created_by: auth.admin.email,
      });
    } catch (error) {
      console.error('Admin seed products error:', error);
      return NextResponse.json(
        { error: 'Gagal mengisi katalog awal ke Firestore.' },
        { status: 500 }
      );
    }
  }

  const name = sanitizeTextInput(body.name, 100);
  const description = sanitizeTextInput(body.description, 300);
  const category =
    typeof body.category === 'string'
      ? (body.category as ProductCategory)
      : null;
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

  // Validate images (2–4 safe URLs) or image_url
  const rawImagesArray = Array.isArray(body.images)
    ? body.images
        .filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
        .map((u) => u.trim())
    : [];

  for (const url of rawImagesArray) {
    if (!isSafeImageUrl(url)) {
      return NextResponse.json(
        { error: 'Semua URL foto produk harus menggunakan https:// atau /images/.' },
        { status: 400 }
      );
    }
  }

  const rawPrimaryImage =
    typeof body.image_url === 'string' && body.image_url.trim()
      ? body.image_url.trim()
      : rawImagesArray[0] ?? '';

  if (!isSafeImageUrl(rawPrimaryImage)) {
    return NextResponse.json(
      { error: 'URL gambar utama harus menggunakan https:// atau path lokal /images/.' },
      { status: 400 }
    );
  }

  const sanitizedImages = normalizeProductImages(rawImagesArray, rawPrimaryImage);

  let publicVariants;
  let hppByVariant: Record<ProductVariantId, number>;
  let normalizedStock: number;
  let basePrice: number;

  if (Array.isArray(body.variants) && body.variants.length > 0) {
    const parsedVariants = parseAdminVariantsPayload(body.variants);
    if (!parsedVariants.ok) {
      return NextResponse.json(
        { error: parsedVariants.error },
        { status: 400 }
      );
    }
    publicVariants = parsedVariants.publicVariants;
    hppByVariant = parsedVariants.hppByVariant;
    normalizedStock = parsedVariants.totalStock;
    basePrice = parsedVariants.lowestAvailablePrice;
  } else {
    const rawBasePrice = Number(body.base_price);
    const rawStock =
      body.stock !== undefined
        ? Number(body.stock)
        : isAvailable
          ? DEFAULT_PRODUCT_STOCK
          : 0;
    if (!Number.isFinite(rawBasePrice) || rawBasePrice < 0 || rawBasePrice > 10000000) {
      return NextResponse.json(
        { error: 'Harga menu tidak valid.' },
        { status: 400 }
      );
    }
    if (
      !Number.isFinite(rawStock) ||
      !Number.isInteger(rawStock) ||
      rawStock < 0 ||
      rawStock > MAX_PRODUCT_STOCK
    ) {
      return NextResponse.json(
        { error: `Stok menu harus berupa bilangan bulat 0–${MAX_PRODUCT_STOCK}.` },
        { status: 400 }
      );
    }
    basePrice = Math.round(rawBasePrice);
    publicVariants = buildDefaultVariantsForProduct({
      category,
      basePrice,
      stock: Math.round(rawStock),
      isAvailable,
    });
    hppByVariant = buildDefaultHppMap(publicVariants);
    normalizedStock = publicVariants.reduce((sum, v) => sum + v.stock, 0);
  }

  const slug = slugifyProductName(name);
  const docId =
    typeof body.id === 'string' && /^[a-zA-Z0-9_-]{2,80}$/.test(body.id)
      ? body.id
      : slug;

  try {
    const batch = adminDb.batch();
    batch.set(adminDb.collection('products').doc(docId), {
      name,
      slug,
      description,
      category,
      base_price: basePrice,
      image_url: sanitizedImages[0],
      images: sanitizedImages,
      variants: publicVariants,
      is_available: normalizedStock === 0 ? false : isAvailable,
      stock: normalizedStock,
      is_featured: isFeatured,
      sort_order: sortOrder,
      allowed_temperatures: ['Ice', 'Hot'],
      allowed_sugar_levels: ['Normal', 'Less Sugar', 'No Sugar'],
      addons: DEFAULT_ADDONS,
      created_at: FieldValue.serverTimestamp(),
      updated_at: FieldValue.serverTimestamp(),
    });

    batch.set(adminDb.collection('product_secrets').doc(docId), {
      hppByVariant,
      updated_at: FieldValue.serverTimestamp(),
    });

    await batch.commit();

    void logAuditEvent({
      category: 'ADMIN',
      action: 'PRODUCT_CREATED',
      actor: auth.admin.email,
      metadata: { productId: docId, name, category, basePrice },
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
