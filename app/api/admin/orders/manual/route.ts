import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import { verifyAdminRequest } from '@/lib/verifyAdmin';
import { logAuditEvent } from '@/lib/auditLog';
import { DEFAULT_PRODUCTS } from '@/lib/seed-data';
import { calculateUnitPrice, DEFAULT_ADDONS } from '@/lib/cart-utils';
import {
  normalizeIceLevel,
  normalizeSugarLevel,
  resolveServerAddons,
} from '@/lib/addons';
import { getEffectiveStock } from '@/lib/order-hardening';
import {
  buildDefaultHppMap,
  inferVariantId,
  normalizeProductImages,
  normalizePublicVariants,
  VARIANT_META,
} from '@/lib/product-variants';
import { generateChescoffeOrderCode, normalizeIndonesianPhone } from '@/lib/shipping';
import { buildPublicTrackingPayload } from '@/lib/tracking';
import { sanitizeTextInput } from '@/lib/security';
import type {
  IceLevelOption,
  Product,
  ProductCategory,
  ProductOption,
  ProductVariant,
  ProductVariantId,
  SugarLevelOption,
  TemperatureOption,
} from '@/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

interface ManualItemInput {
  product_id: string;
  variant_id?: ProductVariantId;
  temperature?: TemperatureOption;
  sugar_level?: SugarLevelOption;
  ice_level?: IceLevelOption;
  addon_ids?: string[];
  quantity: number;
  note?: string;
}

const DEFAULT_PRODUCTS_MAP = new Map<string, Product>(
  DEFAULT_PRODUCTS.map((p) => [p.id, p])
);

class ManualOrderValidationError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export async function POST(req: NextRequest) {
  const auth = await verifyAdminRequest(req);
  if (!auth.ok) return auth.response;

  if (!adminDb) {
    return NextResponse.json(
      { error: 'Sambungan database Firebase sedang tidak tersedia.' },
      { status: 503 }
    );
  }

  let body: {
    customerName?: unknown;
    customerPhone?: unknown;
    fulfillmentType?: unknown;
    paymentMethod?: unknown;
    status?: unknown;
    deliveryAddress?: unknown;
    deliveryFee?: unknown;
    discountAmount?: unknown;
    notes?: unknown;
    items?: unknown;
  };

  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { error: 'Payload JSON tidak valid.' },
      { status: 400 }
    );
  }

  const customerName = sanitizeTextInput(body.customerName, 100);
  if (customerName.length < 2) {
    return NextResponse.json(
      { error: 'Nama pelanggan minimal 2 karakter.' },
      { status: 400 }
    );
  }

  const rawPhone =
    typeof body.customerPhone === 'string' ? body.customerPhone.trim() : '';
  const customerPhone = rawPhone
    ? normalizeIndonesianPhone(rawPhone) || '08000000000'
    : '08000000000';

  const fulfillmentType: 'pickup' | 'delivery' =
    body.fulfillmentType === 'delivery' ? 'delivery' : 'pickup';

  const rawPayment =
    typeof body.paymentMethod === 'string'
      ? body.paymentMethod.trim().toLowerCase()
      : 'cash';
  const paymentMethod: 'cash' | 'qris' | 'cod' =
    rawPayment === 'qris' ? 'qris' : rawPayment === 'cod' ? 'cod' : 'cash';

  const rawStatus =
    typeof body.status === 'string' ? body.status.trim().toUpperCase() : 'SELESAI';
  const orderStatus: 'SELESAI' | 'DITERIMA' | 'DIBUAT' =
    rawStatus === 'DITERIMA' || rawStatus === 'DIBUAT' ? rawStatus : 'SELESAI';

  const deliveryAddress =
    sanitizeTextInput(body.deliveryAddress, 240) ||
    (fulfillmentType === 'pickup' ? 'Kasir Offline Chescoffe' : 'Order Manual WA');

  const deliveryFeeRaw = Number(body.deliveryFee ?? 0);
  const deliveryFee =
    Number.isFinite(deliveryFeeRaw) && deliveryFeeRaw >= 0 && deliveryFeeRaw <= 500000
      ? Math.round(deliveryFeeRaw)
      : 0;

  const discountRaw = Number(body.discountAmount ?? 0);
  const discountAmount =
    Number.isFinite(discountRaw) && discountRaw >= 0 && discountRaw <= 5000000
      ? Math.round(discountRaw)
      : 0;

  if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 20) {
    return NextResponse.json(
      { error: 'Pilih minimal 1 menu (maks. 20 item) untuk pesanan manual.' },
      { status: 400 }
    );
  }

  const parsedItems: ManualItemInput[] = [];
  const productIdSet = new Set<string>();
  for (const raw of body.items) {
    if (!raw || typeof raw !== 'object') {
      return NextResponse.json({ error: 'Format item tidak valid.' }, { status: 400 });
    }
    const item = raw as Record<string, unknown>;
    const pid = typeof item.product_id === 'string' ? item.product_id.trim() : '';
    const qty = Number(item.quantity ?? 0);
    if (!pid || !Number.isInteger(qty) || qty < 1 || qty > 50) {
      return NextResponse.json(
        { error: 'ID produk dan jumlah item manual harus valid (1-50).' },
        { status: 400 }
      );
    }
    productIdSet.add(pid);
    parsedItems.push({
      product_id: pid,
      variant_id:
        item.variant_id === '250ml' || item.variant_id === '1liter'
          ? item.variant_id
          : 'cup',
      temperature: item.temperature === 'Hot' ? 'Hot' : 'Ice',
      sugar_level: (typeof item.sugar_level === 'string'
        ? item.sugar_level
        : 'Normal Sugar') as SugarLevelOption,
      ice_level: (typeof item.ice_level === 'string'
        ? item.ice_level
        : undefined) as IceLevelOption | undefined,
      addon_ids: Array.isArray(item.addon_ids)
        ? item.addon_ids.map((x) => String(x))
        : [],
      quantity: qty,
      note: typeof item.note === 'string' ? item.note : '',
    });
  }

  const uniqueProductIds = Array.from(productIdSet);
  const db = adminDb;

  try {
    const txResult = await db.runTransaction(async (tx) => {
      const productRefs = uniqueProductIds.map((pid) =>
        db.collection('products').doc(pid)
      );
      const secretRefs = uniqueProductIds.map((pid) =>
        db.collection('product_secrets').doc(pid)
      );
      const snaps = await Promise.all([
        ...productRefs.map((r) => tx.get(r)),
        ...secretRefs.map((r) => tx.get(r)),
      ]);
      const productSnaps = snaps.slice(0, uniqueProductIds.length);
      const secretSnaps = snaps.slice(uniqueProductIds.length);

      const productsById = new Map<string, Product>();
      const productDocExists = new Map<string, boolean>();
      const hppByProduct = new Map<string, Record<ProductVariantId, number>>();

      uniqueProductIds.forEach((pid, idx) => {
        const snap = productSnaps[idx];
        const secretSnap = secretSnaps[idx];
        const fallback = DEFAULT_PRODUCTS_MAP.get(pid);
        const raw = snap.exists ? (snap.data() as Partial<Product>) : fallback;
        if (!raw) return;

        productDocExists.set(pid, snap.exists);
        const category: ProductCategory =
          raw.category === 'Non-Coffee' || raw.category === 'Literan'
            ? raw.category
            : 'Coffee';
        const basePrice = Number(raw.base_price ?? fallback?.base_price ?? 0);
        const images = normalizeProductImages(
          raw.images ?? fallback?.images,
          typeof raw.image_url === 'string' ? raw.image_url : fallback?.image_url
        );
        const variants = normalizePublicVariants(
          raw.variants ?? fallback?.variants,
          {
            category,
            basePrice,
            stock: getEffectiveStock(raw),
            isAvailable: raw.is_available !== false,
          }
        );

        const normalized: Product = {
          id: pid,
          name: String(raw.name ?? fallback?.name ?? 'Menu Chescoffe'),
          slug: String(raw.slug ?? pid),
          description: String(raw.description ?? fallback?.description ?? ''),
          category,
          base_price: basePrice,
          image_url: images[0],
          images,
          variants,
          is_available: raw.is_available !== false,
          stock: variants.reduce((s, v) => s + v.stock, 0),
          is_featured: Boolean(raw.is_featured),
          sort_order: Number(raw.sort_order ?? 99),
          allowed_temperatures: Array.isArray(raw.allowed_temperatures)
            ? raw.allowed_temperatures
            : ['Ice', 'Hot'],
          allowed_sugar_levels: Array.isArray(raw.allowed_sugar_levels)
            ? raw.allowed_sugar_levels
            : ['Normal', 'Less Sugar', 'No Sugar'],
          addons:
            Array.isArray(raw.addons) && raw.addons.length > 0
              ? raw.addons
              : DEFAULT_ADDONS,
        };
        productsById.set(pid, normalized);

        const defaultHpp = buildDefaultHppMap(variants);
        const secretRaw =
          secretSnap.exists
            ? (secretSnap.data() as {
                hppByVariant?: Partial<Record<ProductVariantId, number>>;
              })?.hppByVariant
            : undefined;
        hppByProduct.set(pid, {
          cup: typeof secretRaw?.cup === 'number' ? secretRaw.cup : defaultHpp.cup,
          '250ml':
            typeof secretRaw?.['250ml'] === 'number'
              ? secretRaw['250ml']
              : defaultHpp['250ml'],
          '1liter':
            typeof secretRaw?.['1liter'] === 'number'
              ? secretRaw['1liter']
              : defaultHpp['1liter'],
        });
      });

      const variantRequests = new Map<string, Map<ProductVariantId, number>>();
      const verifiedItems: Array<{
        product_id: string;
        product_name: string;
        category: ProductCategory;
        variant_id: ProductVariantId;
        variant_type: string;
        variant_label: string;
        temperature: TemperatureOption;
        sugar_level: SugarLevelOption;
        ice_level?: IceLevelOption;
        selected_addons: ProductOption[];
        note: string;
        quantity: number;
        base_price: number;
        unit_price: number;
        line_total: number;
      }> = [];

      let totalHpp = 0;

      for (const reqItem of parsedItems) {
        const product = productsById.get(reqItem.product_id);
        if (!product) {
          throw new ManualOrderValidationError(
            `Menu "${reqItem.product_id}" tidak ditemukan.`,
            404
          );
        }

        const variantId = inferVariantId(reqItem.variant_id, product.category);
        const variants = product.variants ?? [];
        const matchedVariant =
          variants.find((v) => v.id === variantId) ?? variants[0];
        if (!matchedVariant) {
          throw new ManualOrderValidationError(
            `Varian menu ${product.name} tidak ditemukan.`
          );
        }

        const reqMap =
          variantRequests.get(product.id) ?? new Map<ProductVariantId, number>();
        reqMap.set(
          matchedVariant.id,
          (reqMap.get(matchedVariant.id) ?? 0) + reqItem.quantity
        );
        variantRequests.set(product.id, reqMap);

        const temperature: TemperatureOption =
          reqItem.temperature === 'Hot' ? 'Hot' : 'Ice';
        const sugarLevel = normalizeSugarLevel(reqItem.sugar_level);
        const iceLevel = normalizeIceLevel(
          reqItem.ice_level,
          matchedVariant.id,
          temperature
        );
        const { addons: verifiedAddons } = resolveServerAddons(reqItem.addon_ids);
        const unitPrice = calculateUnitPrice(matchedVariant.price, verifiedAddons);
        const lineTotal = unitPrice * reqItem.quantity;

        const unitHpp = hppByProduct.get(product.id)?.[matchedVariant.id] ?? 0;
        totalHpp += unitHpp * reqItem.quantity;

        verifiedItems.push({
          product_id: product.id,
          product_name: product.name,
          category: product.category,
          variant_id: matchedVariant.id,
          variant_type:
            matchedVariant.type ?? VARIANT_META[matchedVariant.id].type,
          variant_label:
            matchedVariant.label ?? VARIANT_META[matchedVariant.id].defaultLabel,
          temperature,
          sugar_level: sugarLevel,
          ...(iceLevel ? { ice_level: iceLevel } : {}),
          selected_addons: verifiedAddons,
          note: sanitizeTextInput(reqItem.note ?? body.notes ?? '', 140),
          quantity: reqItem.quantity,
          base_price: matchedVariant.price,
          unit_price: unitPrice,
          line_total: lineTotal,
        });
      }

      // Deduct stock gracefully (clamped at 0 for manual cash register entries if needed)
      for (const [pid, reqByVariant] of variantRequests.entries()) {
        const product = productsById.get(pid)!;
        const nextVariants: ProductVariant[] = (product.variants ?? []).map((v) => {
          const qty = reqByVariant.get(v.id) ?? 0;
          if (qty <= 0) return v;
          const remaining = Math.max(0, v.stock - qty);
          return {
            ...v,
            stock: remaining,
            isAvailable: remaining > 0,
          };
        });
        const nextTotalStock = nextVariants.reduce((s, v) => s + v.stock, 0);
        const nextIsAvailable = nextVariants.some(
          (v) => v.isAvailable && v.stock > 0
        );

        const prodRef = db.collection('products').doc(pid);
        if (productDocExists.get(pid)) {
          tx.update(prodRef, {
            variants: nextVariants,
            stock: nextTotalStock,
            is_available: nextIsAvailable,
            updated_at: FieldValue.serverTimestamp(),
          });
        } else {
          tx.set(prodRef, {
            name: product.name,
            slug: product.slug,
            description: product.description,
            category: product.category,
            base_price: product.base_price,
            image_url: product.image_url,
            images: product.images,
            variants: nextVariants,
            stock: nextTotalStock,
            is_available: nextIsAvailable,
            is_featured: product.is_featured,
            sort_order: product.sort_order,
            allowed_temperatures: product.allowed_temperatures,
            allowed_sugar_levels: product.allowed_sugar_levels,
            addons: product.addons,
            created_at: FieldValue.serverTimestamp(),
            updated_at: FieldValue.serverTimestamp(),
          });
        }
      }

      const itemCount = verifiedItems.reduce((s, i) => s + i.quantity, 0);
      const subtotal = verifiedItems.reduce((s, i) => s + i.line_total, 0);
      const safeDiscount = Math.min(subtotal, discountAmount);
      const grandTotal = Math.max(0, subtotal + deliveryFee - safeDiscount);
      const safeTotalHpp = Math.max(0, Math.round(totalHpp));
      const estimatedProfit = grandTotal - safeTotalHpp;

      const orderCode = generateChescoffeOrderCode();
      const nowMs = Date.now();
      const orderRef = db.collection('orders').doc(orderCode);

      tx.set(orderRef, {
        order_code: orderCode,
        user_id: null,
        customer_uid: 'manual_kasir',
        is_member: false,
        isManualOrder: true,
        customer_name: customerName,
        customer_phone: customerPhone,
        customer_email: null,
        fulfillment_type: fulfillmentType,
        separate_ice: false,
        delivery_address: deliveryAddress,
        delivery_landmark: '',
        address_detail: null,
        delivery_lat: null,
        delivery_lng: null,
        distance_km: 0,
        item_count: itemCount,
        subtotal,
        member_discount_rate: 0,
        member_discount_amount: safeDiscount,
        used_free_drink: false,
        free_drink_discount_amount: 0,
        voucher_code: null,
        voucher_discount_amount: 0,
        first_buyer_promo_amount: 0,
        shipping_subsidy_amount: 0,
        delivery_fee: deliveryFee,
        grand_total: grandTotal,
        totalHpp: safeTotalHpp,
        totalSubsidy: safeDiscount,
        estimatedProfit,
        status: orderStatus,
        payment_status: 'PAID',
        paymentStatus: 'PAID',
        payment_method: paymentMethod,
        payment_mode: 'manual_kasir',
        payment_reference: `MANUAL-${orderCode}`,
        items_summary: verifiedItems,
        paid_at: FieldValue.serverTimestamp(),
        ...(orderStatus === 'SELESAI'
          ? { completedAt: FieldValue.serverTimestamp() }
          : {}),
        loyalty_stamp_awarded: false,
        created_at: FieldValue.serverTimestamp(),
        updated_at: FieldValue.serverTimestamp(),
      });

      const publicDoc = buildPublicTrackingPayload({
        order_code: orderCode,
        customer_name: customerName,
        status: orderStatus,
        fulfillment_type: fulfillmentType,
        payment_method: paymentMethod,
        payment_status: 'PAID',
        subtotal,
        member_discount_amount: safeDiscount,
        delivery_fee: deliveryFee,
        grand_total: grandTotal,
        items_summary: verifiedItems,
      });

      tx.set(db.collection('public_tracking').doc(orderCode), {
        ...publicDoc,
        created_at: FieldValue.serverTimestamp(),
        updated_at: FieldValue.serverTimestamp(),
      });

      return {
        orderCode,
        grandTotal,
        itemCount,
        status: orderStatus,
        nowMs,
      };
    });

    void logAuditEvent({
      category: 'ORDER',
      action: 'MANUAL_ORDER_CREATED',
      actor: auth.admin.email,
      metadata: {
        orderCode: txResult.orderCode,
        grandTotal: txResult.grandTotal,
        itemCount: txResult.itemCount,
        paymentMethod,
        status: txResult.status,
      },
    });

    return NextResponse.json(
      {
        ok: true,
        orderCode: txResult.orderCode,
        grandTotal: txResult.grandTotal,
        status: txResult.status,
      },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof ManualOrderValidationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('POST /api/admin/orders/manual error:', err);
    return NextResponse.json(
      { error: 'Gagal mencatat pesanan manual kasir.' },
      { status: 500 }
    );
  }
}
