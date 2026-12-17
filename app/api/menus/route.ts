import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase/admin';
import { DEFAULT_PRODUCTS } from '@/lib/seed-data';
import { stripProductHpp } from '@/lib/product-variants';
import type { Product } from '@/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  if (!adminDb) {
    return NextResponse.json(
      {
        products: DEFAULT_PRODUCTS.map((p) => stripProductHpp(p)),
        source: 'default_catalog',
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    const snap = await adminDb
      .collection('products')
      .orderBy('sort_order', 'asc')
      .get();

    if (snap.empty) {
      return NextResponse.json(
        {
          products: DEFAULT_PRODUCTS.map((p) => stripProductHpp(p)),
          source: 'default_catalog',
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const products = snap.docs.map((docSnap) => {
      const data = docSnap.data() as Partial<Product>;
      return stripProductHpp({
        ...data,
        id: docSnap.id,
      });
    });

    return NextResponse.json(
      {
        products,
        source: 'firestore',
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('Public menus GET error:', error);
    return NextResponse.json(
      {
        products: DEFAULT_PRODUCTS.map((p) => stripProductHpp(p)),
        source: 'fallback_catalog',
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
