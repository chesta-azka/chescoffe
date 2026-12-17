import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminAuth, adminDb } from '@/lib/firebase/admin';
import {
  calculateUnitPrice,
  DEFAULT_ADDONS,
  MEMBER_DISCOUNT_RATE,
} from '@/lib/cart-utils';
import { DEFAULT_PRODUCTS } from '@/lib/seed-data';
import {
  calculateShippingCost,
  fetchRouteDistanceKm,
  generateChescoffeOrderCode,
  isValidCoordinate,
  isValidIndonesianWhatsApp,
  normalizeIndonesianPhone,
} from '@/lib/shipping';
import { createRbpayPayment } from '@/lib/rbpay';
import { buildPublicTrackingPayload } from '@/lib/tracking';
import { sanitizeTextInput } from '@/lib/security';
import {
  calculateFreeDrinkDiscount,
  COD_MAX_AMOUNT,
  evaluateCodEligibility,
} from '@/lib/guest-profile';
import type {
  Product,
  ProductOption,
  SugarLevelOption,
  TemperatureOption,
} from '@/types';

export const runtime = 'nodejs';

interface CheckoutItemInput {
  product_id: string;
  temperature: TemperatureOption;
  sugar_level: SugarLevelOption;
  addon_ids?: string[];
  quantity: number;
  note?: string;
}

interface CheckoutRequestBody {
  items: CheckoutItemInput[];
  payment_method?: 'qris' | 'cod';
  use_free_drink?: boolean;
  customer: {
    name: string;
    phone: string;
    address_detail: string;
    landmark?: string;
  };
  location: {
    lat: number;
    lng: number;
  };
}

const VALID_TEMPS = new Set<TemperatureOption>(['Ice', 'Hot']);
const VALID_SUGARS = new Set<SugarLevelOption>([
  'Normal',
  'Less Sugar',
  'No Sugar',
]);

async function loadAuthoritativeProductMap(): Promise<{
  productsById: Map<string, Product>;
  source: 'firestore' | 'catalog_fallback';
}> {
  const fallbackMap = new Map<string, Product>(
    DEFAULT_PRODUCTS.map((p) => [p.id, p])
  );

  if (!adminDb) {
    return { productsById: fallbackMap, source: 'catalog_fallback' };
  }

  try {
    const snapshot = await adminDb.collection('products').limit(100).get();
    if (snapshot.empty) {
      return { productsById: fallbackMap, source: 'catalog_fallback' };
    }

    const cloudMap = new Map<string, Product>();
    snapshot.docs.forEach((docSnap) => {
      const raw = docSnap.data() as Partial<Product>;
      cloudMap.set(docSnap.id, {
        id: docSnap.id,
        name: typeof raw.name === 'string' ? raw.name : 'Menu Chescoffe',
        slug: typeof raw.slug === 'string' ? raw.slug : docSnap.id,
        description: typeof raw.description === 'string' ? raw.description : '',
        category:
          raw.category === 'Coffee' ||
          raw.category === 'Non-Coffee' ||
          raw.category === 'Literan'
            ? raw.category
            : 'Coffee',
        base_price:
          typeof raw.base_price === 'number' && Number.isFinite(raw.base_price)
            ? raw.base_price
            : 0,
        image_url: typeof raw.image_url === 'string' ? raw.image_url : '',
        is_available:
          typeof raw.is_available === 'boolean' ? raw.is_available : true,
        is_featured: Boolean(raw.is_featured),
        sort_order: typeof raw.sort_order === 'number' ? raw.sort_order : 99,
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
      });
    });

    return { productsById: cloudMap, source: 'firestore' };
  } catch (error) {
    console.warn(
      'Admin Firestore product lookup unavailable in current environment, using server catalog:',
      error instanceof Error ? error.message : String(error)
    );
    return { productsById: fallbackMap, source: 'catalog_fallback' };
  }
}

export async function POST(req: NextRequest) {
  let body: CheckoutRequestBody;
  try {
    body = (await req.json()) as CheckoutRequestBody;
  } catch {
    return NextResponse.json(
      { error: 'Payload JSON tidak valid.' },
      { status: 400 }
    );
  }

  // 1. Validate request payload
  if (!body || !Array.isArray(body.items) || body.items.length === 0) {
    return NextResponse.json(
      { error: 'Keranjang pesanan tidak boleh kosong.' },
      { status: 400 }
    );
  }

  if (body.items.length > 20) {
    return NextResponse.json(
      { error: 'Maksimal 20 jenis menu dalam satu pesanan.' },
      { status: 400 }
    );
  }

  const paymentMethod: 'qris' | 'cod' =
    body.payment_method === 'cod' ? 'cod' : 'qris';

  const customerName = sanitizeTextInput(body.customer?.name, 100);
  const customerPhoneRaw =
    typeof body.customer?.phone === 'string' ? body.customer.phone.trim() : '';
  const addressDetail = sanitizeTextInput(body.customer?.address_detail, 240);
  const landmark = sanitizeTextInput(body.customer?.landmark, 180);

  if (customerName.length < 2 || customerName.length > 100) {
    return NextResponse.json(
      { error: 'Nama penerima wajib diisi (2–100 karakter).' },
      { status: 400 }
    );
  }

  if (!isValidIndonesianWhatsApp(customerPhoneRaw)) {
    return NextResponse.json(
      { error: 'Format nomor WhatsApp harus diawali 08... atau 628....' },
      { status: 400 }
    );
  }

  if (addressDetail.length < 5 || addressDetail.length > 240) {
    return NextResponse.json(
      { error: 'Alamat lengkap wajib diisi (minimal 5 karakter).' },
      { status: 400 }
    );
  }

  const lat = Number(body.location?.lat);
  const lng = Number(body.location?.lng);
  if (!isValidCoordinate(lat, lng)) {
    return NextResponse.json(
      { error: 'Titik koordinat lokasi pengantaran tidak valid.' },
      { status: 400 }
    );
  }

  // 2. Verify Firebase ID Token if Authorization header is provided
  let isMember = false;
  let userId: string | null = null;
  let customerEmail: string | null = null;

  const authHeader = req.headers.get('authorization');
  if (authHeader && authHeader.trim().length > 0) {
    if (!authHeader.startsWith('Bearer ')) {
      return NextResponse.json(
        { error: 'Header Authorization tidak valid.' },
        { status: 401 }
      );
    }

    const idToken = authHeader.slice('Bearer '.length).trim();
    if (!idToken) {
      return NextResponse.json(
        { error: 'Token autentikasi kosong.' },
        { status: 401 }
      );
    }

    if (!adminAuth) {
      return NextResponse.json(
        { error: 'Autentikasi server belum tersedia.' },
        { status: 503 }
      );
    }

    try {
      const decoded = await adminAuth.verifyIdToken(idToken);
      isMember = true;
      userId = decoded.uid;
      customerEmail = decoded.email ?? null;
    } catch {
      return NextResponse.json(
        {
          error:
            'Sesi login tidak valid atau telah kedaluwarsa. Silakan login ulang.',
        },
        { status: 401 }
      );
    }
  }

  // Anti-Fiktif COD Gate #1: Login Required
  if (paymentMethod === 'cod' && !userId) {
    return NextResponse.json(
      { error: 'Login untuk mengaktifkan COD.' },
      { status: 401 }
    );
  }

  // 3. Recompute product prices & add-ons from authoritative server catalog / Firestore
  const { productsById } = await loadAuthoritativeProductMap();

  const verifiedItems: Array<{
    product_id: string;
    product_name: string;
    category: string;
    temperature: TemperatureOption;
    sugar_level: SugarLevelOption;
    selected_addons: ProductOption[];
    note: string;
    quantity: number;
    base_price: number;
    unit_price: number;
    line_total: number;
  }> = [];

  for (const rawItem of body.items) {
    if (!rawItem || typeof rawItem.product_id !== 'string') {
      return NextResponse.json(
        { error: 'Format item pesanan tidak valid.' },
        { status: 400 }
      );
    }

    const product = productsById.get(rawItem.product_id);
    if (!product) {
      return NextResponse.json(
        { error: `Menu "${rawItem.product_id}" tidak ditemukan.` },
        { status: 400 }
      );
    }

    if (!product.is_available) {
      return NextResponse.json(
        { error: `Menu "${product.name}" sedang habis.` },
        { status: 400 }
      );
    }

    const quantity = Number(rawItem.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
      return NextResponse.json(
        { error: `Jumlah pesanan untuk "${product.name}" tidak valid.` },
        { status: 400 }
      );
    }

    const temperature: TemperatureOption = VALID_TEMPS.has(rawItem.temperature)
      ? rawItem.temperature
      : 'Ice';
    const sugarLevel: SugarLevelOption = VALID_SUGARS.has(rawItem.sugar_level)
      ? rawItem.sugar_level
      : 'Normal';

    const requestedAddonIds = Array.isArray(rawItem.addon_ids)
      ? Array.from(
          new Set(
            rawItem.addon_ids.filter(
              (id): id is string => typeof id === 'string'
            )
          )
        ).slice(0, 10)
      : [];

    const productAddons = product.addons?.length ? product.addons : DEFAULT_ADDONS;
    const verifiedAddons: ProductOption[] = [];
    for (const addonId of requestedAddonIds) {
      const matched = productAddons.find((a) => a.id === addonId);
      if (matched) {
        verifiedAddons.push(matched);
      }
    }

    const unitPrice = calculateUnitPrice(product.base_price, verifiedAddons);
    const lineTotal = unitPrice * quantity;
    const cleanedNote = sanitizeTextInput(rawItem.note, 140);

    verifiedItems.push({
      product_id: product.id,
      product_name: product.name,
      category: product.category,
      temperature,
      sugar_level: sugarLevel,
      selected_addons: verifiedAddons,
      note: cleanedNote,
      quantity,
      base_price: product.base_price,
      unit_price: unitPrice,
      line_total: lineTotal,
    });
  }

  // 4. Read authoritative store_settings (open status & delivery rates) & recompute shipping strictly on the server
  let storeIsOpen = true;
  let deliveryFeeConfig:
    | {
        innerZoneFlatFee?: number;
        perKmFee?: number;
        maxDeliveryKm?: number;
      }
    | undefined;

  if (adminDb) {
    try {
      const settingsSnap = await adminDb
        .collection('store_settings')
        .doc('main')
        .get();
      if (settingsSnap.exists) {
        const settingsData = settingsSnap.data() as Record<string, unknown>;
        if (settingsData.is_open === false) {
          storeIsOpen = false;
        }
        deliveryFeeConfig = {
          innerZoneFlatFee:
            typeof settingsData.delivery_base_fee === 'number'
              ? settingsData.delivery_base_fee
              : undefined,
          perKmFee:
            typeof settingsData.delivery_per_km_fee === 'number'
              ? settingsData.delivery_per_km_fee
              : undefined,
          maxDeliveryKm:
            typeof settingsData.max_delivery_km === 'number'
              ? settingsData.max_delivery_km
              : undefined,
        };
      }
    } catch {
      // Fallback to official defaults if store_settings lookup is unavailable
    }
  }

  if (!storeIsOpen) {
    return NextResponse.json(
      { error: 'Maaf, outlet Chescoffe sedang tutup sementara.' },
      { status: 400 }
    );
  }

  const routeResult = await fetchRouteDistanceKm({ lat, lng }, 5000);
  const shipping = calculateShippingCost(
    routeResult.distanceKm,
    deliveryFeeConfig
  );

  if (!shipping.inRange) {
    return NextResponse.json(
      {
        error:
          shipping.outOfRangeMessage ||
          'Lokasi pengiriman berada di luar jangkauan maksimal 15 km.',
      },
      { status: 400 }
    );
  }

  // 5. Recompute subtotal, member discount, optional free drink voucher, and grand total
  const itemCount = verifiedItems.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = verifiedItems.reduce((sum, item) => sum + item.line_total, 0);
  const memberDiscountRate = isMember ? MEMBER_DISCOUNT_RATE : 0;
  const memberDiscountAmount = isMember
    ? Math.round(subtotal * memberDiscountRate)
    : 0;

  let usedFreeDrink = false;
  let freeDrinkDiscountAmount = 0;

  if (body.use_free_drink && userId && adminDb) {
    try {
      const userSnap = await adminDb.collection('users').doc(userId).get();
      const userData = userSnap.data() as
        | { freeDrinksAvailable?: number }
        | undefined;
      const available = Number(userData?.freeDrinksAvailable ?? 0);
      if (available > 0) {
        freeDrinkDiscountAmount = calculateFreeDrinkDiscount(
          verifiedItems,
          available,
          true
        );
        usedFreeDrink = freeDrinkDiscountAmount > 0;
      }
    } catch {
      // Ignore if server Firestore lookup unavailable
    }
  }

  const grandTotal =
    Math.max(0, subtotal - memberDiscountAmount - freeDrinkDiscountAmount) +
    shipping.shippingFee;

  // Anti-Fiktif COD Gate #2: Max Rp 100.000
  if (paymentMethod === 'cod') {
    const codCheck = evaluateCodEligibility(Boolean(userId), grandTotal);
    if (!codCheck.eligible) {
      return NextResponse.json(
        {
          error:
            codCheck.reason === 'over_limit'
              ? `Pesanan di atas Rp ${COD_MAX_AMOUNT.toLocaleString('id-ID')} wajib menggunakan QRIS.`
              : codCheck.message,
        },
        { status: codCheck.reason === 'login_required' ? 401 : 400 }
      );
    }
  }

  // 6. Generate unique readable order_code (e.g. CHES-8492A)
  const orderCode = generateChescoffeOrderCode();
  const normalizedPhone = normalizeIndonesianPhone(customerPhoneRaw);
  const initialStatus = 'MENUNGGU' as const;

  // 7. Create RBPay payment ONLY for QRIS orders
  const appUrl = process.env.APP_URL?.replace(/\/$/, '') || req.nextUrl.origin;

  let payment = null;
  if (paymentMethod === 'qris') {
    try {
      payment = await createRbpayPayment({
        order_code: orderCode,
        amount: grandTotal,
        customer_name: customerName,
        customer_phone: normalizedPhone,
        customer_email: customerEmail,
        callback_url: `${appUrl}/api/webhook/rbpay`,
        return_url: `${appUrl}/checkout?order=${encodeURIComponent(orderCode)}`,
      });
    } catch (error) {
      console.error('RBPay payment creation error:', error);
      return NextResponse.json(
        {
          error:
            'Gagal membuat transaksi pembayaran RBPay. Silakan coba beberapa saat lagi.',
        },
        { status: 502 }
      );
    }
  }

  // 8. Persist order in Firestore at orders/{order_code} via Admin SDK (if connected)
  let persistedToFirestore = false;
  if (adminDb) {
    try {
      await adminDb
        .collection('orders')
        .doc(orderCode)
        .set({
          order_code: orderCode,
          user_id: userId,
          customer_uid: userId ?? 'guest',
          is_member: isMember,
          customer_name: customerName,
          customer_phone: normalizedPhone,
          customer_email: customerEmail,
          fulfillment_type: 'delivery',
          delivery_address: addressDetail,
          delivery_landmark: landmark,
          delivery_lat: lat,
          delivery_lng: lng,
          distance_km: shipping.distanceKm,
          route_source: routeResult.source,
          item_count: itemCount,
          subtotal,
          member_discount_rate: memberDiscountRate,
          member_discount_amount: memberDiscountAmount,
          used_free_drink: usedFreeDrink,
          free_drink_discount_amount: freeDrinkDiscountAmount,
          delivery_fee: shipping.shippingFee,
          grand_total: grandTotal,
          status: initialStatus,
          payment_method: paymentMethod,
          payment_provider: paymentMethod === 'qris' ? 'rbpay' : null,
          payment_mode: payment ? payment.mode : 'cod',
          payment_reference: payment ? payment.reference : `COD-${orderCode}`,
          payment_url: payment ? payment.payment_url : null,
          qris_string: payment ? payment.qris_string : null,
          items_summary: verifiedItems,
          paid_at: null,
          loyalty_stamp_awarded: false,
          created_at: FieldValue.serverTimestamp(),
          updated_at: FieldValue.serverTimestamp(),
        });

      const publicTrackingDoc = buildPublicTrackingPayload({
        order_code: orderCode,
        customer_name: customerName,
        status: initialStatus,
        payment_method: paymentMethod,
        delivery_lat: lat,
        delivery_lng: lng,
        distance_km: shipping.distanceKm,
        subtotal,
        member_discount_amount: memberDiscountAmount,
        free_drink_discount_amount: freeDrinkDiscountAmount,
        delivery_fee: shipping.shippingFee,
        grand_total: grandTotal,
        items_summary: verifiedItems,
      });

      await adminDb
        .collection('public_tracking')
        .doc(orderCode)
        .set({
          ...publicTrackingDoc,
          created_at: FieldValue.serverTimestamp(),
          updated_at: FieldValue.serverTimestamp(),
        });

      if (usedFreeDrink && userId) {
        await adminDb
          .collection('users')
          .doc(userId)
          .update({
            freeDrinksAvailable: FieldValue.increment(-1),
          });
      }

      persistedToFirestore = true;
    } catch (error) {
      console.warn(
        'Admin Firestore order persistence skipped (configure FIREBASE_PRIVATE_KEY / IAM on user-owned project):',
        error instanceof Error ? error.message : String(error)
      );
    }
  }

  return NextResponse.json(
    {
      order_code: orderCode,
      status: initialStatus,
      payment_method: paymentMethod,
      is_member: isMember,
      user_id: userId,
      used_free_drink: usedFreeDrink,
      persisted_to_firestore: persistedToFirestore,
      pricing: {
        item_count: itemCount,
        subtotal,
        member_discount_rate: memberDiscountRate,
        member_discount_amount: memberDiscountAmount,
        free_drink_discount_amount: freeDrinkDiscountAmount,
        delivery_fee: shipping.shippingFee,
        grand_total: grandTotal,
      },
      shipping: {
        distance_km: shipping.distanceKm,
        billable_km: shipping.billableKm,
        zone_label: shipping.zoneLabel,
        route_source: routeResult.source,
      },
      payment,
    },
    { status: 200 }
  );
}
