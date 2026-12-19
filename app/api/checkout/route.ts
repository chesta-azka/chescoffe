import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminAuth, adminDb } from '@/lib/firebase/admin';
import {
  calculateUnitPrice,
  DEFAULT_ADDONS,
  MEMBER_DISCOUNT_RATE,
} from '@/lib/cart-utils';
import {
  normalizeIceLevel,
  normalizeSugarLevel,
  resolveServerAddons,
} from '@/lib/addons';
import { DEFAULT_PRODUCTS, DEFAULT_STORE_SETTINGS } from '@/lib/seed-data';
import {
  fetchRouteDistanceKm,
  generateChescoffeOrderCode,
  isValidCoordinate,
  isValidIndonesianWhatsApp,
  normalizeIndonesianPhone,
  OUTLET_LAT,
  OUTLET_LNG,
  toIndonesianPhoneVariants,
} from '@/lib/shipping';
import { createRbpayPayment } from '@/lib/rbpay';
import { sendAdminPush } from '@/lib/sendAdminPush';
import { logAuditEvent } from '@/lib/auditLog';
import { resolvePaymentExpiryEpochMs } from '@/lib/qris-payment-state';
import { buildPublicTrackingPayload } from '@/lib/tracking';
import { computeSafeEtaRange } from '@/lib/eta';
import { computeQueueDelayMinutes, resolveStoreMode } from '@/lib/store-mode';
import {
  formatFullIndonesianAddress,
  sanitizeAddressDetail,
  type AddressDetail,
} from '@/lib/address';
import { sanitizeTextInput } from '@/lib/security';
import { checkRateLimit, extractClientIp } from '@/lib/rateLimit';
import {
  calculateFreeDrinkDiscount,
  evaluateCodEligibility,
} from '@/lib/guest-profile';
import {
  COD_CONFIRMATION_WINDOW_MS,
  DEFAULT_COD_MAX_AMOUNT,
  formatItemsSummaryForWa,
  normalizeCodMaxAmount,
} from '@/lib/cod-anti-fiktif';
import {
  buildOrderTrackingUrl,
  sendOrderWhatsappWebhook,
} from '@/lib/whatsappWebhook';
import {
  detectCheckoutPriceMismatch,
  getEffectiveStock,
  isValidIdempotencyKey,
  STOCK_LOCK_MS,
} from '@/lib/order-hardening';
import {
  DEFAULT_PICKUP_GATE,
  evaluateDeliveryRules,
  MAX_DELIVERY_RANGE_KM,
} from '@/lib/deliveryRules';
import {
  buildDefaultHppMap,
  inferVariantId,
  normalizeProductImages,
  normalizePublicVariants,
  VARIANT_META,
} from '@/lib/product-variants';
import {
  calculateAntiBoncosOrderTotals,
  evaluateFirstBuyerPromo,
  evaluateVoucherDiscount,
  isValidVoucherCodeFormat,
  NON_COUNTING_ORDER_STATUSES,
  normalizeVoucherCode,
} from '@/lib/vouchers';
import type {
  IceLevelOption,
  Product,
  ProductCategory,
  ProductOption,
  ProductVariant,
  ProductVariantId,
  StoreSettings,
  SugarLevelOption,
  TemperatureOption,
  Voucher,
} from '@/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface CheckoutItemInput {
  product_id: string;
  variant_id?: ProductVariantId;
  temperature: TemperatureOption;
  sugar_level: SugarLevelOption;
  ice_level?: IceLevelOption;
  addon_ids?: string[];
  addonIds?: string[];
  quantity: number;
  note?: string;
}

interface CheckoutRequestBody {
  idempotencyKey?: string;
  expected_subtotal?: number;
  fulfillment_type?: 'delivery' | 'pickup';
  separate_ice?: boolean;
  voucher_code?: string;
  items: CheckoutItemInput[];
  payment_method?: 'qris' | 'cod';
  use_free_drink?: boolean;
  customer: {
    name: string;
    phone: string;
    address_detail?: string;
    address_detail_structured?: Partial<AddressDetail>;
    landmark?: string;
  };
  location?: {
    lat: number;
    lng: number;
  };
}

function safeMoney(value: unknown, fallback = 0): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return Math.round(num);
}

class CheckoutConflictError extends Error {
  code: string;
  extra?: Record<string, unknown>;
  constructor(message: string, code: string, extra?: Record<string, unknown>) {
    super(message);
    this.name = 'CheckoutConflictError';
    this.code = code;
    this.extra = extra;
  }
}

class CheckoutValidationError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'CheckoutValidationError';
    this.status = status;
  }
}

const VALID_TEMPS = new Set<TemperatureOption>(['Ice', 'Hot']);

const DEFAULT_PRODUCTS_MAP = new Map<string, Product>(
  DEFAULT_PRODUCTS.map((p) => [p.id, p])
);

function normalizeAuthoritativeProduct(
  docId: string,
  raw: Partial<Product> | undefined,
  fallbackItem: Product | undefined
): Product {
  const category: ProductCategory =
    raw?.category === 'Coffee' ||
    raw?.category === 'Non-Coffee' ||
    raw?.category === 'Literan'
      ? raw.category
      : (fallbackItem?.category ?? 'Coffee');
  const basePrice =
    typeof raw?.base_price === 'number' && Number.isFinite(raw.base_price)
      ? raw.base_price
      : (fallbackItem?.base_price ?? 0);
  const stock = getEffectiveStock(raw ?? fallbackItem);
  const isAvailable =
    typeof raw?.is_available === 'boolean'
      ? raw.is_available
      : (fallbackItem?.is_available ?? true);

  const images = normalizeProductImages(
    raw?.images ?? fallbackItem?.images,
    typeof raw?.image_url === 'string' ? raw.image_url : fallbackItem?.image_url
  );
  const variants = normalizePublicVariants(
    raw?.variants ?? fallbackItem?.variants,
    {
      category,
      basePrice,
      stock,
      isAvailable,
    }
  );

  return {
    id: docId,
    name:
      typeof raw?.name === 'string' && raw.name.trim()
        ? raw.name
        : (fallbackItem?.name ?? 'Menu Chescoffe'),
    slug:
      typeof raw?.slug === 'string' && raw.slug.trim()
        ? raw.slug
        : (fallbackItem?.slug ?? docId),
    description:
      typeof raw?.description === 'string'
        ? raw.description
        : (fallbackItem?.description ?? ''),
    category,
    base_price: basePrice,
    image_url: images[0],
    images,
    variants,
    is_available: isAvailable,
    stock: variants.reduce((sum, v) => sum + v.stock, 0),
    is_featured: Boolean(raw?.is_featured ?? fallbackItem?.is_featured),
    sort_order:
      typeof raw?.sort_order === 'number'
        ? raw.sort_order
        : (fallbackItem?.sort_order ?? 99),
    allowed_temperatures: Array.isArray(raw?.allowed_temperatures)
      ? raw.allowed_temperatures
      : (fallbackItem?.allowed_temperatures ?? ['Ice', 'Hot']),
    allowed_sugar_levels: Array.isArray(raw?.allowed_sugar_levels)
      ? raw.allowed_sugar_levels
      : (fallbackItem?.allowed_sugar_levels ?? [
          'Normal',
          'Less Sugar',
          'No Sugar',
        ]),
    addons:
      Array.isArray(raw?.addons) && raw.addons.length > 0
        ? raw.addons
        : (fallbackItem?.addons ?? DEFAULT_ADDONS),
  };
}

export async function POST(req: NextRequest) {
  try {
    return await handleCheckoutPost(req);
  } catch (unexpectedError) {
    console.error('Unhandled checkout API error:', unexpectedError);
    return NextResponse.json(
      {
        error:
          'Terjadi gangguan internal saat memproses pesanan. Silakan coba beberapa saat lagi.',
      },
      { status: 500 }
    );
  }
}

async function handleCheckoutPost(req: NextRequest) {
  const clientIp = extractClientIp(req);
  const rl = checkRateLimit({
    key: `orders-create:${clientIp}`,
    limit: 5,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      {
        error: `Terlalu banyak percobaan membuat pesanan. Mohon tunggu ${rl.retryAfterSeconds} detik lalu coba lagi.`,
      },
      {
        status: 429,
        headers: { 'Retry-After': String(rl.retryAfterSeconds) },
      }
    );
  }

  let body: CheckoutRequestBody;
  try {
    body = (await req.json()) as CheckoutRequestBody;
  } catch {
    return NextResponse.json(
      { error: 'Payload JSON tidak valid.' },
      { status: 400 }
    );
  }

  // 0. Validate optional / header idempotency key
  const rawIdempotencyKey =
    body?.idempotencyKey ?? req.headers.get('x-idempotency-key') ?? undefined;
  let idempotencyKey: string | null = null;
  if (
    rawIdempotencyKey !== undefined &&
    rawIdempotencyKey !== null &&
    rawIdempotencyKey !== ''
  ) {
    if (!isValidIdempotencyKey(rawIdempotencyKey)) {
      return NextResponse.json(
        { error: 'Idempotency key tidak valid.' },
        { status: 400 }
      );
    }
    idempotencyKey = rawIdempotencyKey.trim();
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

  const fulfillmentType: 'delivery' | 'pickup' =
    body.fulfillment_type === 'pickup' ? 'pickup' : 'delivery';
  const paymentMethod: 'qris' | 'cod' =
    body.payment_method === 'cod' ? 'cod' : 'qris';

  if (fulfillmentType === 'pickup' && paymentMethod === 'cod') {
    return NextResponse.json(
      { error: 'Pick-up di Gerbang Cluster hanya mendukung pembayaran QRIS.' },
      { status: 400 }
    );
  }

  const voucherCodeRaw = normalizeVoucherCode(body.voucher_code);
  if (voucherCodeRaw && !isValidVoucherCodeFormat(voucherCodeRaw)) {
    return NextResponse.json(
      { error: 'Format kode voucher tidak valid.' },
      { status: 400 }
    );
  }
  const voucherCode = voucherCodeRaw || null;

  const customerName = sanitizeTextInput(body.customer?.name, 100);
  const customerPhoneRaw =
    typeof body.customer?.phone === 'string' ? body.customer.phone.trim() : '';
  const structuredAddress: AddressDetail | null =
    body.customer?.address_detail_structured &&
    typeof body.customer.address_detail_structured === 'object'
      ? sanitizeAddressDetail(body.customer.address_detail_structured)
      : null;
  const formattedFromStructured = structuredAddress
    ? formatFullIndonesianAddress(structuredAddress)
    : '';
  const rawAddressDetail =
    sanitizeTextInput(body.customer?.address_detail, 240) ||
    formattedFromStructured;
  const landmark =
    sanitizeTextInput(body.customer?.landmark, 180) ||
    (structuredAddress?.landmark ?? '');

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

  if (
    fulfillmentType === 'delivery' &&
    (rawAddressDetail.length < 5 || rawAddressDetail.length > 240)
  ) {
    return NextResponse.json(
      { error: 'Alamat lengkap wajib diisi (minimal 5 karakter).' },
      { status: 400 }
    );
  }

  const addressDetail =
    fulfillmentType === 'pickup'
      ? rawAddressDetail || DEFAULT_PICKUP_GATE.name
      : rawAddressDetail;

  let lat = Number(body.location?.lat ?? OUTLET_LAT);
  let lng = Number(body.location?.lng ?? OUTLET_LNG);
  if (fulfillmentType === 'delivery') {
    if (!isValidCoordinate(lat, lng)) {
      return NextResponse.json(
        { error: 'Titik koordinat lokasi pengantaran tidak valid.' },
        { status: 400 }
      );
    }
  } else if (!isValidCoordinate(lat, lng)) {
    lat = DEFAULT_PICKUP_GATE.lat;
    lng = DEFAULT_PICKUP_GATE.lng;
  }

  // Validate individual item structure early
  const uniqueProductIdSet = new Set<string>();
  for (const rawItem of body.items) {
    if (
      !rawItem ||
      typeof rawItem.product_id !== 'string' ||
      !rawItem.product_id.trim()
    ) {
      return NextResponse.json(
        { error: 'Format item pesanan tidak valid.' },
        { status: 400 }
      );
    }
    const qty = Number(rawItem.quantity);
    if (!Number.isInteger(qty) || qty < 1 || qty > 20) {
      return NextResponse.json(
        { error: 'Jumlah item pesanan tidak valid (1–20).' },
        { status: 400 }
      );
    }
    uniqueProductIdSet.add(rawItem.product_id.trim());
  }
  const uniqueProductIds = Array.from(uniqueProductIdSet);

  // 2. Verify Firebase ID Token if Authorization header is provided
  let isMember = false;
  let isEmailVerified = false;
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
      const signInProvider = (
        decoded.firebase as { sign_in_provider?: string } | undefined
      )?.sign_in_provider;
      isEmailVerified =
        decoded.email_verified === true || signInProvider === 'google.com';
      isMember = isEmailVerified;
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

  // Anti-Fiktif COD Gate #1: Valid Indonesian WhatsApp number verified above via isValidIndonesianWhatsApp(customerPhoneRaw).
  // Buyers may checkout without mandatory login; confirmation happens automatically via WA bot reply "YA".

  // Fast-path idempotency check before external OSRM / transaction
  if (adminDb && idempotencyKey) {
    try {
      const idemSnap = await adminDb
        .collection('idempotency_keys')
        .doc(idempotencyKey)
        .get();
      if (idemSnap.exists) {
        const existingIdem = idemSnap.data() as {
          status?: string;
          response?: Record<string, unknown>;
        };
        if (existingIdem.status === 'completed' && existingIdem.response) {
          return NextResponse.json(existingIdem.response, { status: 200 });
        }
        if (existingIdem.status === 'pending_payment_init') {
          return NextResponse.json(
            {
              error: 'Pesanan Anda sedang diproses. Mohon tunggu sebentar.',
              code: 'IDEMPOTENCY_IN_PROGRESS',
            },
            { status: 409 }
          );
        }
      }
    } catch {
      // Continue and let transaction enforce if needed
    }
  }

  // 3. Pre-compute Mapbox/OSRM route OUTSIDE Firestore transaction
  let distanceKm = 0;
  let routeSource = 'pickup_gate';
  let travelDurationSeconds: number | null = null;
  if (fulfillmentType === 'delivery') {
    const routeResult = await fetchRouteDistanceKm({ lat, lng }, 5000);
    distanceKm = routeResult.distanceKm;
    routeSource = routeResult.source;
    travelDurationSeconds =
      typeof routeResult.durationSeconds === 'number' &&
      Number.isFinite(routeResult.durationSeconds)
        ? Math.round(routeResult.durationSeconds)
        : typeof routeResult.durationMinutes === 'number' &&
            Number.isFinite(routeResult.durationMinutes)
          ? Math.round(routeResult.durationMinutes * 60)
          : null;

    if (distanceKm > MAX_DELIVERY_RANGE_KM) {
      return NextResponse.json(
        {
          error:
            'Maaf, alamat di luar jangkauan pengantaran (maks. 20 km). Anda tetap bisa memilih opsi Ambil di Gerbang.',
        },
        { status: 400 }
      );
    }
  }

  let queueDelayMinutes = 0;
  if (adminDb) {
    try {
      const prepSnap = await adminDb
        .collection('orders')
        .where('status', 'in', ['MENUNGGU', 'DITERIMA', 'DIBUAT'])
        .limit(10)
        .get();
      queueDelayMinutes = computeQueueDelayMinutes(prepSnap.size);
    } catch {
      queueDelayMinutes = 0;
    }
  }

  const checkoutEta = computeSafeEtaRange({
    fulfillmentType,
    status: 'MENUNGGU',
    durationSeconds: travelDurationSeconds,
    distanceKm,
    extraDelayMinutes: queueDelayMinutes,
  });

  const normalizedPhone = normalizeIndonesianPhone(customerPhoneRaw);
  const phoneVariants = toIndonesianPhoneVariants(normalizedPhone);

  // Anti-Fiktif COD Gate #1.5: Reject blocked user accounts or WhatsApp numbers in cod_blacklist / blacklisted_phones
  if (paymentMethod === 'cod' && adminDb) {
    try {
      const checks: Array<Promise<boolean>> = [];
      if (userId) {
        checks.push(
          adminDb
            .collection('users')
            .doc(userId)
            .get()
            .then((snap) => {
              if (!snap.exists) return false;
              const u = snap.data() as {
                isBlacklisted?: unknown;
                isCodBlocked?: unknown;
              };
              return u.isBlacklisted === true || u.isCodBlocked === true;
            })
        );
      }
      for (const phoneKey of phoneVariants) {
        checks.push(
          adminDb
            .collection('cod_blacklist')
            .doc(phoneKey)
            .get()
            .then((s) => s.exists)
        );
        checks.push(
          adminDb
            .collection('blacklisted_phones')
            .doc(phoneKey)
            .get()
            .then((s) => s.exists)
        );
      }
      if (phoneVariants.length > 0) {
        checks.push(
          adminDb
            .collection('users')
            .where('phone', 'in', phoneVariants.slice(0, 10))
            .limit(5)
            .get()
            .then((qs) =>
              qs.docs.some((d) => {
                const u = d.data() as {
                  isBlacklisted?: unknown;
                  isCodBlocked?: unknown;
                };
                return u.isBlacklisted === true || u.isCodBlocked === true;
              })
            )
            .catch(() => false)
        );
      }

      const flags = await Promise.all(checks);
      if (flags.some(Boolean)) {
        return NextResponse.json(
          {
            error:
              'Nomor WhatsApp ini diblokir untuk COD dan wajib pembayaran di awal (QRIS).',
          },
          { status: 403 }
        );
      }
    } catch (blacklistErr) {
      console.error('COD blacklist lookup failed (fail-closed):', blacklistErr);
      return NextResponse.json(
        {
          error:
            'Gagal memverifikasi kelayakan COD saat ini. Silakan coba lagi atau gunakan pembayaran QRIS.',
        },
        { status: 503 }
      );
    }
  }

  const initialStatus =
    paymentMethod === 'qris' ? ('BELUM_BAYAR' as const) : ('PENDING_COD' as const);
  const initialPaymentStatus =
    paymentMethod === 'qris' ? ('UNPAID' as const) : ('COD_PENDING' as const);
  const codExpiresAtMs =
    paymentMethod === 'cod' ? Date.now() + COD_CONFIRMATION_WINDOW_MS : null;
  const appUrl = process.env.APP_URL?.replace(/\/$/, '') || req.nextUrl.origin;

  // 4. Execute atomic stock-locking, voucher, promo & order creation transaction
  if (adminDb) {
    const db = adminDb;
    let txCommit:
      | {
          kind: 'cached_idempotent';
          response: Record<string, unknown>;
        }
      | {
          kind: 'created';
          orderCode: string;
          verifiedItems: Array<{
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
          }>;
          itemCount: number;
          subtotal: number;
          memberDiscountRate: number;
          memberDiscountAmount: number;
          usedFreeDrink: boolean;
          freeDrinkDiscountAmount: number;
          voucherCode: string | null;
          voucherProductDiscount: number;
          voucherShippingDiscount: number;
          firstBuyerDiscountAmount: number;
          effectiveDeliveryFee: number;
          zoneLabel: string;
          billableKm: number;
          separateIce: boolean;
          grandTotal: number;
          codMaxAmount: number;
          stockLockedUntilMs: number | null;
          appliedDeductions: Array<{
            productId: string;
            variantDeductions: Array<{ variantId: ProductVariantId; qty: number }>;
          }>;
        };

    try {
      txCommit = await db.runTransaction(async (tx) => {
        const idemRef = idempotencyKey
          ? db.collection('idempotency_keys').doc(idempotencyKey)
          : null;
        const settingsRef = db.collection('store_settings').doc('main');
        const storeStatusRef = db.collection('settings').doc('store');
        const userRef =
          body.use_free_drink && userId && isEmailVerified
            ? db.collection('users').doc(userId)
            : null;
        const voucherRef = voucherCode
          ? db.collection('vouchers').doc(voucherCode)
          : null;
        const productRefs = uniqueProductIds.map((pid) =>
          db.collection('products').doc(pid)
        );
        const secretRefs = uniqueProductIds.map((pid) =>
          db.collection('product_secrets').doc(pid)
        );
        const byUidQuery = userId
          ? db.collection('orders').where('user_id', '==', userId).limit(20)
          : null;
        const byPhoneQuery =
          phoneVariants.length > 0
            ? db
                .collection('orders')
                .where('customer_phone', 'in', phoneVariants)
                .limit(20)
            : null;

        const [
          idemSnap,
          settingsSnap,
          storeStatusSnap,
          userSnap,
          voucherSnap,
          byUidOrdersSnap,
          byPhoneOrdersSnap,
          ...productAndSecretSnaps
        ] = await Promise.all([
          idemRef ? tx.get(idemRef) : Promise.resolve(null),
          tx.get(settingsRef),
          tx.get(storeStatusRef),
          userRef ? tx.get(userRef) : Promise.resolve(null),
          voucherRef ? tx.get(voucherRef) : Promise.resolve(null),
          byUidQuery ? tx.get(byUidQuery) : Promise.resolve(null),
          byPhoneQuery ? tx.get(byPhoneQuery) : Promise.resolve(null),
          ...productRefs.map((ref) => tx.get(ref)),
          ...secretRefs.map((ref) => tx.get(ref)),
        ]);

        const productSnaps = productAndSecretSnaps.slice(0, uniqueProductIds.length);
        const secretSnaps = productAndSecretSnaps.slice(uniqueProductIds.length);

        if (idemSnap && idemSnap.exists) {
          const idemData = idemSnap.data() as {
            status?: string;
            response?: Record<string, unknown>;
          };
          if (idemData.status === 'completed' && idemData.response) {
            return {
              kind: 'cached_idempotent' as const,
              response: idemData.response,
            };
          }
          throw new CheckoutConflictError(
            'Pesanan Anda sedang diproses. Mohon tunggu sebentar.',
            'IDEMPOTENCY_IN_PROGRESS'
          );
        }

        const settingsData: Partial<StoreSettings> & { codMaxAmount?: unknown } =
          settingsSnap.exists
            ? (settingsSnap.data() as Partial<StoreSettings> & {
                codMaxAmount?: unknown;
              })
            : DEFAULT_STORE_SETTINGS;
        const storeStatusData = storeStatusSnap.exists
          ? (storeStatusSnap.data() as {
              storeMode?: unknown;
              store_mode?: unknown;
              isOpen?: unknown;
              is_open?: unknown;
              codMaxAmount?: unknown;
              cod_max_amount?: unknown;
            })
          : null;
        const codMaxAmount = normalizeCodMaxAmount(
          storeStatusData?.codMaxAmount ??
            storeStatusData?.cod_max_amount ??
            settingsData.codMaxAmount ??
            settingsData.cod_max_amount
        );

        const resolvedMode = storeStatusData
          ? resolveStoreMode({
              storeMode: storeStatusData.storeMode ?? settingsData.store_mode,
              store_mode: storeStatusData.store_mode ?? settingsData.store_mode,
              isOpen: storeStatusData.isOpen,
              is_open: storeStatusData.is_open ?? settingsData.is_open,
            })
          : resolveStoreMode({
              store_mode: settingsSnap.exists ? settingsData.store_mode : undefined,
              is_open: settingsSnap.exists ? settingsData.is_open : true,
            });

        if (resolvedMode === 'CLOSED') {
          throw new CheckoutValidationError(
            'Maaf, outlet Chescoffe sedang tutup sementara.',
            400
          );
        }

        if (resolvedMode === 'PICKUP_ONLY' && fulfillmentType === 'delivery') {
          throw new CheckoutValidationError(
            'Hujan deras / kurir penuh — saat ini khusus Ambil Sendiri (Pick-Up) dulu ya.',
            400
          );
        }

        // Build authoritative products & secret HPP maps
        const productsById = new Map<string, Product>();
        const productDocExists = new Map<string, boolean>();
        const hppByProduct = new Map<string, Record<ProductVariantId, number>>();

        uniqueProductIds.forEach((pid, idx) => {
          const snap = productSnaps[idx];
          const secretSnap = secretSnaps[idx];
          const fallbackItem = DEFAULT_PRODUCTS_MAP.get(pid);

          let normalized: Product | undefined;
          if (snap && snap.exists) {
            productDocExists.set(pid, true);
            normalized = normalizeAuthoritativeProduct(
              pid,
              snap.data() as Partial<Product>,
              fallbackItem
            );
          } else if (fallbackItem) {
            productDocExists.set(pid, false);
            normalized = normalizeAuthoritativeProduct(pid, undefined, fallbackItem);
          }

          if (normalized) {
            productsById.set(pid, normalized);
            const defaultHpp = buildDefaultHppMap(normalized.variants ?? []);
            const secretRaw =
              secretSnap && secretSnap.exists
                ? (secretSnap.data() as {
                    hppByVariant?: Partial<Record<ProductVariantId, number>>;
                  })?.hppByVariant
                : undefined;

            hppByProduct.set(pid, {
              cup:
                secretRaw && typeof secretRaw.cup === 'number'
                  ? Number(secretRaw.cup)
                  : defaultHpp.cup,
              '250ml':
                secretRaw && typeof secretRaw['250ml'] === 'number'
                  ? Number(secretRaw['250ml'])
                  : defaultHpp['250ml'],
              '1liter':
                secretRaw && typeof secretRaw['1liter'] === 'number'
                  ? Number(secretRaw['1liter'])
                  : defaultHpp['1liter'],
            });
          }
        });

        // Compute verified cart lines & per-variant deductions
        const variantRequestsByProduct = new Map<
          string,
          Map<ProductVariantId, number>
        >();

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

        for (const rawItem of body.items) {
          const pid = rawItem.product_id.trim();
          const product = productsById.get(pid);
          if (!product) {
            throw new CheckoutValidationError(
              `Menu "${pid}" tidak ditemukan.`,
              400
            );
          }

          const variantId = inferVariantId(rawItem.variant_id, product.category);
          const variants = product.variants ?? [];
          const matchedVariant: ProductVariant | undefined =
            variants.find((v) => v.id === variantId) ??
            variants.find((v) => v.isAvailable && v.stock > 0) ??
            variants[0];

          if (!matchedVariant) {
            throw new CheckoutValidationError(
              `Varian ukuran untuk ${product.name} tidak tersedia.`,
              400
            );
          }

          const perProdMap =
            variantRequestsByProduct.get(pid) ?? new Map<ProductVariantId, number>();
          const quantity = Number(rawItem.quantity);
          perProdMap.set(
            matchedVariant.id,
            (perProdMap.get(matchedVariant.id) ?? 0) + quantity
          );
          variantRequestsByProduct.set(pid, perProdMap);

          const temperature: TemperatureOption = VALID_TEMPS.has(
            rawItem.temperature
          )
            ? rawItem.temperature
            : 'Ice';
          const sugarLevel = normalizeSugarLevel(rawItem.sugar_level);
          const iceLevel = normalizeIceLevel(
            rawItem.ice_level,
            matchedVariant.id,
            temperature
          );

          // Server-authoritative add-on validation (ignores client prices & unknown IDs)
          const rawIncomingAddonIds = Array.isArray(rawItem.addonIds)
            ? rawItem.addonIds
            : rawItem.addon_ids;
          const { addons: verifiedAddons } =
            resolveServerAddons(rawIncomingAddonIds);

          const unitPrice = calculateUnitPrice(
            matchedVariant.price,
            verifiedAddons
          );
          const lineTotal = unitPrice * quantity;
          const cleanedNote = sanitizeTextInput(rawItem.note, 140);

          const hppMap = hppByProduct.get(pid);
          const unitHpp = hppMap?.[matchedVariant.id] ?? 0;
          totalHpp += unitHpp * quantity;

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
            note: cleanedNote,
            quantity,
            base_price: matchedVariant.price,
            unit_price: unitPrice,
            line_total: lineTotal,
          });
        }

        // Verify per-variant stock & build mutated variants per product
        const productMutations: Array<{
          productId: string;
          existed: boolean;
          product: Product;
          nextVariants: ProductVariant[];
          nextTotalStock: number;
          nextIsAvailable: boolean;
          variantDeductions: Array<{ variantId: ProductVariantId; qty: number }>;
        }> = [];

        for (const [pid, reqByVariant] of variantRequestsByProduct.entries()) {
          const product = productsById.get(pid)!;
          if (!product.is_available) {
            throw new CheckoutConflictError(
              `Maaf, ${product.name} sedang tidak tersedia.`,
              'OUT_OF_STOCK',
              { product_id: pid, available_stock: 0 }
            );
          }

          const nextVariants = (product.variants ?? []).map((v) => {
            const reqQty = reqByVariant.get(v.id) ?? 0;
            if (reqQty <= 0) return v;
            if (!v.isAvailable || v.stock < reqQty) {
              throw new CheckoutConflictError(
                `Maaf, stok ${product.name} (${v.label}) hanya tersisa ${v.stock}.`,
                'OUT_OF_STOCK',
                {
                  product_id: pid,
                  variant_id: v.id,
                  available_stock: v.stock,
                }
              );
            }
            const remaining = v.stock - reqQty;
            return {
              ...v,
              stock: remaining,
              isAvailable: remaining > 0,
            };
          });

          const nextTotalStock = nextVariants.reduce((sum, v) => sum + v.stock, 0);
          const nextIsAvailable = nextVariants.some(
            (v) => v.isAvailable && v.stock > 0
          );

          productMutations.push({
            productId: pid,
            existed: Boolean(productDocExists.get(pid)),
            product,
            nextVariants,
            nextTotalStock,
            nextIsAvailable,
            variantDeductions: Array.from(reqByVariant.entries()).map(
              ([variantId, qty]) => ({ variantId, qty })
            ),
          });
        }

        const itemCount = verifiedItems.reduce(
          (sum, item) => sum + item.quantity,
          0
        );
        const subtotal = verifiedItems.reduce(
          (sum, item) => sum + item.line_total,
          0
        );

        if (detectCheckoutPriceMismatch(body.expected_subtotal, subtotal)) {
          throw new CheckoutConflictError(
            'Harga menu baru saja diperbarui. Silakan tinjau ringkasan terbaru.',
            'PRICE_MISMATCH',
            { latest_subtotal: subtotal }
          );
        }

        // Enforce 3-Zone Delivery & Pick-Up Business Rules
        const deliveryEval = evaluateDeliveryRules({
          fulfillmentType,
          distanceKm,
          subtotal,
          items: verifiedItems,
        });

        if (!deliveryEval.canCheckout) {
          throw new CheckoutValidationError(
            deliveryEval.blockingMessage ||
              'Pesanan belum memenuhi syarat pengantaran zona.',
            400
          );
        }

        const separateIce =
          fulfillmentType === 'delivery' &&
          deliveryEval.separateIceEligible &&
          Boolean(body.separate_ice);

        const memberDiscountRate = isMember ? MEMBER_DISCOUNT_RATE : 0;
        const memberDiscountAmount = isMember
          ? Math.round(subtotal * memberDiscountRate)
          : 0;

        let usedFreeDrink = false;
        let freeDrinkDiscountAmount = 0;

        if (userSnap && userSnap.exists) {
          const userData = userSnap.data() as { freeDrinksAvailable?: number };
          const available = Number(userData?.freeDrinksAvailable ?? 0);
          if (available > 0) {
            freeDrinkDiscountAmount = calculateFreeDrinkDiscount(
              verifiedItems,
              available,
              true
            );
            usedFreeDrink = freeDrinkDiscountAmount > 0;
          }
        }

        // Authoritative Voucher Validation & Quota Deduction
        let voucherProductDiscount = 0;
        let voucherShippingDiscount = 0;
        if (voucherCode) {
          if (!voucherSnap || !voucherSnap.exists) {
            throw new CheckoutValidationError(
              `Voucher "${voucherCode}" tidak ditemukan.`,
              400
            );
          }
          const rawVoucher = voucherSnap.data() as Record<string, unknown>;
          const voucherDoc: Voucher = {
            code: voucherSnap.id,
            type:
              rawVoucher.type === 'FIXED' ||
              rawVoucher.type === 'PERCENT' ||
              rawVoucher.type === 'FREE_ONGKIR'
                ? rawVoucher.type
                : 'FIXED',
            value: Number(rawVoucher.value ?? 0),
            maxDiscount:
              typeof rawVoucher.maxDiscount === 'number'
                ? rawVoucher.maxDiscount
                : null,
            minOrder: Number(rawVoucher.minOrder ?? 0),
            quota: Number(rawVoucher.quota ?? 0),
            usedCount: Number(rawVoucher.usedCount ?? 0),
            expiresAt:
              typeof rawVoucher.expiresAt === 'string'
                ? rawVoucher.expiresAt
                : null,
            isActive: rawVoucher.isActive !== false,
          };

          const voucherEval = evaluateVoucherDiscount({
            voucher: voucherDoc,
            subtotal,
            deliveryFee: deliveryEval.shippingFee,
          });
          if (!voucherEval.valid) {
            throw new CheckoutValidationError(
              voucherEval.error || 'Voucher tidak dapat diterapkan.',
              400
            );
          }
          voucherProductDiscount = voucherEval.productDiscount;
          voucherShippingDiscount = voucherEval.shippingDiscount;
        }

        // Authoritative First-Buyer Promo Auto-Detection
        const priorOrderIds = new Set<string>();
        for (const snap of [byUidOrdersSnap, byPhoneOrdersSnap]) {
          if (!snap) continue;
          for (const docSnap of snap.docs) {
            const st = String(docSnap.data()?.status ?? '');
            if (!NON_COUNTING_ORDER_STATUSES.has(st)) {
              priorOrderIds.add(docSnap.id);
            }
          }
        }
        const isFirstBuyer = priorOrderIds.size === 0;
        const firstBuyerEval = evaluateFirstBuyerPromo({
          settings: settingsData,
          isFirstBuyer,
          subtotal,
        });

        const antiBoncos = calculateAntiBoncosOrderTotals({
          subtotal,
          deliveryFee: deliveryEval.shippingFee,
          freeShippingThresholdSubsidy:
            deliveryEval.freeShippingThresholdSubsidy,
          memberDiscountAmount,
          freeDrinkDiscountAmount,
          voucherProductDiscount,
          voucherShippingDiscount,
          firstBuyerDiscountAmount: firstBuyerEval.discountAmount,
        });

        const grandTotal = safeMoney(antiBoncos.grandTotal);
        const safeTotalHpp = safeMoney(totalHpp);
        const safeTotalSubsidy = safeMoney(antiBoncos.totalSubsidy);
        const estimatedProfit = Math.round(
          grandTotal - safeTotalHpp - safeMoney(deliveryEval.baseShippingFee)
        );

        // Anti-Fiktif COD Gate #2: Configurable COD max amount (default Rp 75.000)
        if (paymentMethod === 'cod') {
          const codCheck = evaluateCodEligibility({
            grandTotal,
            isBlocked: false,
            maxAmount: codMaxAmount,
          });
          if (!codCheck.eligible) {
            throw new CheckoutValidationError(codCheck.message, 400);
          }
        }

        const orderCode = generateChescoffeOrderCode();
        const stockLockedUntilMs =
          paymentMethod === 'qris' ? Date.now() + STOCK_LOCK_MS : null;

        // Apply atomic per-variant stock deductions (NEVER write hpp to products!)
        for (const mut of productMutations) {
          const prodRef = db.collection('products').doc(mut.productId);
          if (mut.existed) {
            tx.update(prodRef, {
              variants: mut.nextVariants,
              stock: mut.nextTotalStock,
              is_available: mut.nextIsAvailable,
              updated_at: FieldValue.serverTimestamp(),
            });
          } else {
            tx.set(prodRef, {
              name: mut.product.name,
              slug: mut.product.slug,
              description: mut.product.description,
              category: mut.product.category,
              base_price: mut.product.base_price,
              image_url: mut.product.image_url,
              images: mut.product.images,
              variants: mut.nextVariants,
              stock: mut.nextTotalStock,
              is_available: mut.nextIsAvailable,
              is_featured: mut.product.is_featured,
              sort_order: mut.product.sort_order,
              allowed_temperatures: mut.product.allowed_temperatures,
              allowed_sugar_levels: mut.product.allowed_sugar_levels,
              addons: mut.product.addons,
              created_at: FieldValue.serverTimestamp(),
              updated_at: FieldValue.serverTimestamp(),
            });
          }
        }

        if (voucherCode && voucherRef) {
          tx.update(voucherRef, {
            usedCount: FieldValue.increment(1),
            updated_at: FieldValue.serverTimestamp(),
          });
        }

        // Deduct free drink voucher atomically
        if (usedFreeDrink && userRef) {
          tx.update(userRef, {
            freeDrinksAvailable: FieldValue.increment(-1),
          });
        }

        // Write order document (admin-only HPP & profit snapshot stored safely here)
        const orderRef = db.collection('orders').doc(orderCode);
        const voucherTotalDiscount =
          voucherProductDiscount + voucherShippingDiscount;

        tx.set(orderRef, {
          order_code: orderCode,
          user_id: userId,
          customer_uid: userId ?? 'guest',
          is_member: isMember,
          customer_name: customerName,
          customer_phone: normalizedPhone,
          customer_email: customerEmail,
          fulfillment_type: fulfillmentType,
          separate_ice: separateIce,
          delivery_address: addressDetail,
          delivery_landmark: landmark,
          address_detail:
            fulfillmentType === 'delivery' && structuredAddress
              ? structuredAddress
              : null,
          delivery_lat: fulfillmentType === 'delivery' ? lat : null,
          delivery_lng: fulfillmentType === 'delivery' ? lng : null,
          distance_km: fulfillmentType === 'delivery' ? deliveryEval.distanceKm : 0,
          travel_duration_seconds: fulfillmentType === 'delivery' ? travelDurationSeconds : null,
          eta_min_minutes: checkoutEta.minMinutes,
          eta_max_minutes: checkoutEta.maxMinutes,
          eta_label: checkoutEta.label,
          route_source: routeSource,
          item_count: itemCount,
          subtotal: safeMoney(subtotal),
          member_discount_rate: memberDiscountRate,
          member_discount_amount: safeMoney(memberDiscountAmount),
          used_free_drink: usedFreeDrink,
          free_drink_discount_amount: safeMoney(freeDrinkDiscountAmount),
          voucher_code: voucherCode,
          voucher_discount_amount: safeMoney(voucherTotalDiscount),
          first_buyer_promo_amount: safeMoney(firstBuyerEval.discountAmount),
          shipping_subsidy_amount: safeMoney(
            deliveryEval.freeShippingThresholdSubsidy + voucherShippingDiscount
          ),
          delivery_fee: safeMoney(antiBoncos.effectiveDeliveryFee),
          grand_total: grandTotal,
          totalHpp: safeTotalHpp,
          totalSubsidy: safeTotalSubsidy,
          estimatedProfit,
          status: initialStatus,
          payment_status: initialPaymentStatus,
          paymentStatus: initialPaymentStatus,
          payment_method: paymentMethod,
          payment_provider: paymentMethod === 'qris' ? 'rbpay' : null,
          payment_mode: paymentMethod === 'cod' ? 'cod' : null,
          payment_reference:
            paymentMethod === 'cod' ? `COD-${orderCode}` : orderCode,
          payment_url: null,
          qris_string: null,
          qris_image_url: null,
          payment_expires_at: null,
          paymentExpiresAt: null,
          codExpiresAt: codExpiresAtMs,
          stockLockedUntil: stockLockedUntilMs,
          items_summary: verifiedItems,
          paid_at: null,
          loyalty_stamp_awarded: false,
          stampAwarded: false,
          created_at: FieldValue.serverTimestamp(),
          updated_at: FieldValue.serverTimestamp(),
        });

        // Write strictly PII-free & HPP-free public tracking document
        const publicTrackingDoc = buildPublicTrackingPayload({
          order_code: orderCode,
          customer_name: customerName,
          status: initialStatus,
          fulfillment_type: fulfillmentType,
          separate_ice: separateIce,
          payment_method: paymentMethod,
          payment_status: initialPaymentStatus,
          codExpiresAt: codExpiresAtMs,
          delivery_lat: fulfillmentType === 'delivery' ? lat : null,
          delivery_lng: fulfillmentType === 'delivery' ? lng : null,
          distance_km: fulfillmentType === 'delivery' ? deliveryEval.distanceKm : 0,
          travel_duration_seconds: fulfillmentType === 'delivery' ? travelDurationSeconds : null,
          eta_min_minutes: checkoutEta.minMinutes,
          eta_max_minutes: checkoutEta.maxMinutes,
          eta_label: checkoutEta.label,
          subtotal,
          member_discount_amount: memberDiscountAmount,
          free_drink_discount_amount: freeDrinkDiscountAmount,
          voucher_code: voucherCode,
          voucher_discount_amount: voucherTotalDiscount,
          first_buyer_promo_amount: firstBuyerEval.discountAmount,
          delivery_fee: antiBoncos.effectiveDeliveryFee,
          grand_total: grandTotal,
          items_summary: verifiedItems,
        });

        tx.set(db.collection('public_tracking').doc(orderCode), {
          ...publicTrackingDoc,
          created_at: FieldValue.serverTimestamp(),
          updated_at: FieldValue.serverTimestamp(),
        });

        if (idemRef) {
          tx.set(idemRef, {
            order_code: orderCode,
            user_id: userId,
            status: 'pending_payment_init',
            createdAtMs: Date.now(),
            updated_at: FieldValue.serverTimestamp(),
          });
        }

        return {
          kind: 'created' as const,
          orderCode,
          verifiedItems,
          itemCount,
          subtotal,
          memberDiscountRate,
          memberDiscountAmount,
          usedFreeDrink,
          freeDrinkDiscountAmount,
          voucherCode,
          voucherProductDiscount,
          voucherShippingDiscount,
          firstBuyerDiscountAmount: firstBuyerEval.discountAmount,
          effectiveDeliveryFee: antiBoncos.effectiveDeliveryFee,
          zoneLabel: deliveryEval.zoneLabel,
          billableKm: deliveryEval.billableKm,
          separateIce,
          grandTotal,
          codMaxAmount,
          stockLockedUntilMs,
          appliedDeductions: productMutations.map((m) => ({
            productId: m.productId,
            variantDeductions: m.variantDeductions,
          })),
        };
      });
    } catch (err) {
      if (err instanceof CheckoutConflictError) {
        return NextResponse.json(
          { error: err.message, code: err.code, ...(err.extra ?? {}) },
          { status: 409 }
        );
      }
      if (err instanceof CheckoutValidationError) {
        return NextResponse.json(
          { error: err.message },
          { status: err.status }
        );
      }
      throw err;
    }

    if (txCommit.kind === 'cached_idempotent') {
      return NextResponse.json(txCommit.response, { status: 200 });
    }

    // 5. Create RBPay payment if QRIS; rollback per-variant stock & voucher atomically if gateway fails
    let payment = null;
    if (paymentMethod === 'qris') {
      try {
        payment = await createRbpayPayment({
          order_code: txCommit.orderCode,
          amount: txCommit.grandTotal,
          customer_name: customerName,
          customer_phone: normalizedPhone,
          customer_email: customerEmail,
          callback_url: `${appUrl}/api/webhook/rbpay`,
          return_url: `${appUrl}/checkout?order=${encodeURIComponent(txCommit.orderCode)}`,
        });
      } catch (error) {
        console.error('RBPay payment creation error (rolling back stock):', error);
        try {
          await db.runTransaction(async (rollbackTx) => {
            const prodSnaps = await Promise.all(
              txCommit.appliedDeductions.map((d) =>
                rollbackTx.get(db.collection('products').doc(d.productId))
              )
            );

            txCommit.appliedDeductions.forEach((deduction, idx) => {
              const pSnap = prodSnaps[idx];
              if (!pSnap || !pSnap.exists) return;
              const pData = pSnap.data() as Partial<Product>;
              const currentVariants = Array.isArray(pData.variants)
                ? (pData.variants as ProductVariant[])
                : [];
              const restoreByVid = new Map(
                deduction.variantDeductions.map((v) => [v.variantId, v.qty])
              );
              const restoredVariants = currentVariants.map((v) => {
                const addBack = restoreByVid.get(v.id) ?? 0;
                if (addBack <= 0) return v;
                const nextStock = Math.max(0, Number(v.stock ?? 0)) + addBack;
                return {
                  ...v,
                  stock: nextStock,
                  isAvailable: nextStock > 0,
                };
              });
              const totalAdded = deduction.variantDeductions.reduce(
                (s, v) => s + v.qty,
                0
              );
              const nextTotalStock =
                restoredVariants.length > 0
                  ? restoredVariants.reduce((s, v) => s + v.stock, 0)
                  : Math.max(0, Number(pData.stock ?? 0)) + totalAdded;

              rollbackTx.update(db.collection('products').doc(deduction.productId), {
                ...(restoredVariants.length > 0
                  ? { variants: restoredVariants }
                  : {}),
                stock: nextTotalStock,
                is_available: nextTotalStock > 0,
                updated_at: FieldValue.serverTimestamp(),
              });
            });

            if (txCommit.voucherCode) {
              rollbackTx.update(
                db.collection('vouchers').doc(txCommit.voucherCode),
                {
                  usedCount: FieldValue.increment(-1),
                  updated_at: FieldValue.serverTimestamp(),
                }
              );
            }

            if (txCommit.usedFreeDrink && userId) {
              rollbackTx.update(db.collection('users').doc(userId), {
                freeDrinksAvailable: FieldValue.increment(1),
              });
            }
            rollbackTx.update(db.collection('orders').doc(txCommit.orderCode), {
              status: 'DIBATALKAN',
              updated_at: FieldValue.serverTimestamp(),
            });
            rollbackTx.set(
              db.collection('public_tracking').doc(txCommit.orderCode),
              {
                status: 'DIBATALKAN',
                updated_at: FieldValue.serverTimestamp(),
              },
              { merge: true }
            );
            if (idempotencyKey) {
              rollbackTx.delete(
                db.collection('idempotency_keys').doc(idempotencyKey)
              );
            }
          });
        } catch (rollbackErr) {
          console.error('Stock rollback after RBPay failure failed:', rollbackErr);
        }

        const specificGatewayError =
          error instanceof Error && error.message.trim()
            ? sanitizeTextInput(error.message, 200)
            : 'Gagal membuat transaksi pembayaran QRIS RBPay. Silakan coba beberapa saat lagi.';

        return NextResponse.json(
          {
            error: specificGatewayError,
            code: 'PAYMENT_GATEWAY_ERROR',
          },
          { status: 502 }
        );
      }
    }

    const paymentExpiresAtMs = payment
      ? resolvePaymentExpiryEpochMs(payment.expired_at)
      : null;

    const responsePayload = {
      order_code: txCommit.orderCode,
      status: initialStatus,
      payment_status: initialPaymentStatus,
      payment_expires_at: paymentExpiresAtMs,
      cod_expires_at: codExpiresAtMs,
      cod_max_amount: txCommit.codMaxAmount,
      fulfillment_type: fulfillmentType,
      separate_ice: txCommit.separateIce,
      payment_method: paymentMethod,
      is_member: isMember,
      user_id: userId,
      used_free_drink: txCommit.usedFreeDrink,
      voucher_code: txCommit.voucherCode,
      stock_locked_until: txCommit.stockLockedUntilMs,
      persisted_to_firestore: true,
      pricing: {
        item_count: txCommit.itemCount,
        subtotal: txCommit.subtotal,
        member_discount_rate: txCommit.memberDiscountRate,
        member_discount_amount: txCommit.memberDiscountAmount,
        free_drink_discount_amount: txCommit.freeDrinkDiscountAmount,
        voucher_discount_amount:
          txCommit.voucherProductDiscount + txCommit.voucherShippingDiscount,
        first_buyer_promo_amount: txCommit.firstBuyerDiscountAmount,
        delivery_fee: txCommit.effectiveDeliveryFee,
        grand_total: txCommit.grandTotal,
      },
      shipping: {
        distance_km: distanceKm,
        billable_km: txCommit.billableKm,
        zone_label: txCommit.zoneLabel,
        route_source: routeSource,
        eta: checkoutEta,
      },
      payment,
    };

    try {
      const batch = db.batch();
      if (payment) {
        batch.update(db.collection('orders').doc(txCommit.orderCode), {
          payment_mode: payment.mode,
          payment_status: 'UNPAID',
          paymentStatus: 'UNPAID',
          payment_reference: payment.reference,
          payment_url: payment.payment_url,
          qris_string: payment.qris_string,
          qris_image_url: payment.qris_image_url,
          payment_expires_at: paymentExpiresAtMs,
          paymentExpiresAt: paymentExpiresAtMs,
          updated_at: FieldValue.serverTimestamp(),
        });
        batch.set(
          db.collection('public_tracking').doc(txCommit.orderCode),
          {
            payment_status: 'UNPAID',
            payment_reference: payment.reference,
            ...(payment.payment_url ? { payment_url: payment.payment_url } : {}),
            ...(payment.qris_string ? { qris_string: payment.qris_string } : {}),
            ...(payment.qris_image_url
              ? { qris_image_url: payment.qris_image_url }
              : {}),
            ...(paymentExpiresAtMs
              ? { payment_expires_at: paymentExpiresAtMs }
              : {}),
            updated_at: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      }
      if (idempotencyKey) {
        batch.set(db.collection('idempotency_keys').doc(idempotencyKey), {
          order_code: txCommit.orderCode,
          user_id: userId,
          status: 'completed',
          response: responsePayload,
          updated_at: FieldValue.serverTimestamp(),
        });
      }
      await batch.commit();
    } catch (finalizeErr) {
      console.warn('Finalize payment/idempotency write warning:', finalizeErr);
    }

    if (paymentMethod === 'qris') {
      // Unpaid QRIS orders are logged exclusively to audit_logs (never pushed to active admin queue)
      void logAuditEvent({
        category: 'ORDER',
        action: 'QRIS_MENUNGGU_BAYAR',
        actor: userId ?? 'guest',
        metadata: {
          orderCode: txCommit.orderCode,
          grandTotal: txCommit.grandTotal,
          fulfillmentType,
          paymentExpiresAtMs,
        },
      });
    } else if (paymentMethod === 'cod') {
      const itemsSummary = formatItemsSummaryForWa(txCommit.verifiedItems);
      void logAuditEvent({
        category: 'ORDER',
        action: 'COD_PENDING_CREATED',
        actor: userId ?? 'guest',
        metadata: {
          orderCode: txCommit.orderCode,
          grandTotal: txCommit.grandTotal,
          fulfillmentType,
          codExpiresAtMs,
        },
      });
      void sendOrderWhatsappWebhook({
        event: 'PENDING_COD',
        orderCode: txCommit.orderCode,
        customerName,
        customerPhone: normalizedPhone,
        trackingUrl: buildOrderTrackingUrl(txCommit.orderCode),
        totalAmount: txCommit.grandTotal,
        itemsSummary,
      });
      try {
        await sendAdminPush({
          orderCode: txCommit.orderCode,
          grandTotal: txCommit.grandTotal,
          customerName,
          paymentMethod: 'cod',
          itemCount: txCommit.itemCount,
          fulfillmentType,
        });
      } catch (pushErr) {
        console.warn('COD checkout admin push warning:', pushErr);
      }
    }

    return NextResponse.json(responsePayload, { status: 200 });
  }

  // Fallback path ONLY when adminDb is not configured (local mock/catalog environment)
  const verifiedItems: Array<{
    product_id: string;
    product_name: string;
    category: ProductCategory;
    variant_id: ProductVariantId;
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

  for (const rawItem of body.items) {
    const fallbackProduct = DEFAULT_PRODUCTS_MAP.get(rawItem.product_id);
    if (!fallbackProduct) {
      return NextResponse.json(
        { error: `Menu "${rawItem.product_id}" tidak ditemukan.` },
        { status: 400 }
      );
    }
    const variantId = inferVariantId(rawItem.variant_id, fallbackProduct.category);
    const variant =
      fallbackProduct.variants?.find((v) => v.id === variantId) ??
      fallbackProduct.variants?.[0];
    const variantPrice = variant?.price ?? fallbackProduct.base_price;
    const variantStock = variant?.stock ?? getEffectiveStock(fallbackProduct);

    if (!fallbackProduct.is_available || variantStock < Number(rawItem.quantity)) {
      return NextResponse.json(
        { error: `Maaf, ${fallbackProduct.name} baru saja habis.` },
        { status: 409 }
      );
    }
    const quantity = Number(rawItem.quantity);
    const temperature: TemperatureOption = VALID_TEMPS.has(rawItem.temperature)
      ? rawItem.temperature
      : 'Ice';
    const sugarLevel = normalizeSugarLevel(rawItem.sugar_level);
    const resolvedVariantId = variant?.id ?? variantId;
    const iceLevel = normalizeIceLevel(
      rawItem.ice_level,
      resolvedVariantId,
      temperature
    );
    const rawIncomingAddonIds = Array.isArray(rawItem.addonIds)
      ? rawItem.addonIds
      : rawItem.addon_ids;
    const { addons: verifiedAddons } = resolveServerAddons(rawIncomingAddonIds);
    const unitPrice = calculateUnitPrice(variantPrice, verifiedAddons);
    verifiedItems.push({
      product_id: fallbackProduct.id,
      product_name: fallbackProduct.name,
      category: fallbackProduct.category,
      variant_id: resolvedVariantId,
      variant_label: variant?.label ?? VARIANT_META[variantId].defaultLabel,
      temperature,
      sugar_level: sugarLevel,
      ...(iceLevel ? { ice_level: iceLevel } : {}),
      selected_addons: verifiedAddons,
      note: sanitizeTextInput(rawItem.note, 140),
      quantity,
      base_price: variantPrice,
      unit_price: unitPrice,
      line_total: unitPrice * quantity,
    });
  }

  const itemCount = verifiedItems.reduce((sum, i) => sum + i.quantity, 0);
  const subtotal = verifiedItems.reduce((sum, i) => sum + i.line_total, 0);
  if (detectCheckoutPriceMismatch(body.expected_subtotal, subtotal)) {
    return NextResponse.json(
      {
        error: 'Harga menu baru saja diperbarui. Silakan tinjau ringkasan terbaru.',
        code: 'PRICE_MISMATCH',
        latest_subtotal: subtotal,
      },
      { status: 409 }
    );
  }

  const deliveryEval = evaluateDeliveryRules({
    fulfillmentType,
    distanceKm,
    subtotal,
    items: verifiedItems,
  });

  if (!deliveryEval.canCheckout) {
    return NextResponse.json(
      {
        error:
          deliveryEval.blockingMessage ||
          'Pesanan belum memenuhi syarat pengantaran zona.',
      },
      { status: 400 }
    );
  }

  const memberDiscountRate = isMember ? MEMBER_DISCOUNT_RATE : 0;
  const memberDiscountAmount = isMember ? Math.round(subtotal * memberDiscountRate) : 0;
  const antiBoncos = calculateAntiBoncosOrderTotals({
    subtotal,
    deliveryFee: deliveryEval.shippingFee,
    freeShippingThresholdSubsidy: deliveryEval.freeShippingThresholdSubsidy,
    memberDiscountAmount,
  });
  const grandTotal = antiBoncos.grandTotal;

  if (paymentMethod === 'cod') {
    const codCheck = evaluateCodEligibility({
      grandTotal,
      isBlocked: false,
      maxAmount: DEFAULT_COD_MAX_AMOUNT,
    });
    if (!codCheck.eligible) {
      return NextResponse.json({ error: codCheck.message }, { status: 400 });
    }
  }

  const orderCode = generateChescoffeOrderCode();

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
      const specificGatewayError =
        error instanceof Error && error.message.trim()
          ? sanitizeTextInput(error.message, 200)
          : 'Gagal membuat transaksi pembayaran QRIS RBPay. Silakan coba beberapa saat lagi.';
      return NextResponse.json(
        { error: specificGatewayError, code: 'PAYMENT_GATEWAY_ERROR' },
        { status: 502 }
      );
    }
  }

  return NextResponse.json(
    {
      order_code: orderCode,
      status: initialStatus,
      fulfillment_type: fulfillmentType,
      separate_ice:
        fulfillmentType === 'delivery' &&
        deliveryEval.separateIceEligible &&
        Boolean(body.separate_ice),
      payment_method: paymentMethod,
      is_member: isMember,
      user_id: userId,
      used_free_drink: false,
      voucher_code: null,
      persisted_to_firestore: false,
      pricing: {
        item_count: itemCount,
        subtotal,
        member_discount_rate: memberDiscountRate,
        member_discount_amount: memberDiscountAmount,
        free_drink_discount_amount: 0,
        voucher_discount_amount: 0,
        first_buyer_promo_amount: 0,
        delivery_fee: antiBoncos.effectiveDeliveryFee,
        grand_total: grandTotal,
      },
      shipping: {
        distance_km: distanceKm,
        billable_km: deliveryEval.billableKm,
        zone_label: deliveryEval.zoneLabel,
        route_source: routeSource,
        eta: checkoutEta,
      },
      payment,
    },
    { status: 200 }
  );
}
