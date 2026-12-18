import crypto from 'node:crypto';
import QRCode from 'qrcode';

export interface RbpayCreatePaymentRequest {
  order_code: string;
  amount: number;
  customer_name: string;
  customer_phone: string;
  customer_email?: string | null;
  callback_url?: string;
  return_url?: string;
}

export interface RbpayPaymentResult {
  provider: 'rbpay';
  mode: 'live' | 'sandbox';
  reference: string;
  payment_url: string | null;
  qris_string: string | null;
  qris_image_url: string | null;
  total_amount?: number;
  unique_code?: number;
  fee_amount?: number;
  expired_at: string;
  raw_status?: string;
}

export interface RbpayStatusCheckResult {
  mode: 'live' | 'sandbox';
  reference: string;
  raw_status: string;
  paid: boolean;
  total_amount?: number;
}

const DEFAULT_RBPAY_BASE_URL = 'https://rbpay.web.id';
const DEFAULT_RBPAY_CREATE_PATH = '/api/v1/transaction/create';

const ALLOWED_RBPAY_HOSTS = new Set(['rbpay.web.id', 'api.rbpay.web.id']);

const SAFE_BASE64_IMAGE_REGEX =
  /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/;

async function generateQrisPngDataUrl(qrString: string | null): Promise<string | null> {
  if (!qrString || !qrString.trim()) return null;
  try {
    return await QRCode.toDataURL(qrString.trim(), {
      type: 'image/png',
      width: 512,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0A1410',
        light: '#FFFFFF',
      },
    });
  } catch {
    return null;
  }
}

export function getRbpayBaseUrl(): string {
  return (
    process.env.RBPAY_BASE_URL?.trim() ||
    process.env.RBPAY_API_BASE_URL?.trim() ||
    DEFAULT_RBPAY_BASE_URL
  );
}

export function getRbpayApiSecret(): string {
  return (
    process.env.RBPAY_API_SECRET?.trim() ||
    process.env.RBPAY_WEBHOOK_SECRET?.trim() ||
    ''
  );
}

export function resolveSafeRbpayUrl(
  baseUrlInput?: string,
  pathInput?: string
): string {
  const rawBase = (baseUrlInput || DEFAULT_RBPAY_BASE_URL).trim();
  const parsed = new URL(rawBase);

  if (parsed.protocol !== 'https:') {
    throw new Error('RBPAY_BASE_URL must use https://');
  }

  const host = parsed.hostname.toLowerCase();
  const isAllowed =
    ALLOWED_RBPAY_HOSTS.has(host) || host.endsWith('.rbpay.web.id');
  if (!isAllowed) {
    throw new Error(
      'RBPAY_BASE_URL host is not an authorized rbpay.web.id domain'
    );
  }

  const safePath = (pathInput || DEFAULT_RBPAY_CREATE_PATH).startsWith('/')
    ? pathInput || DEFAULT_RBPAY_CREATE_PATH
    : `/${pathInput}`;

  return new URL(safePath, parsed.origin).toString();
}

export function isSafeExternalPaymentUrl(
  candidate: unknown
): candidate is string {
  if (typeof candidate !== 'string' || !candidate.trim()) return false;
  try {
    const parsed = new URL(candidate);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isSafeQrisImageSource(candidate: unknown): candidate is string {
  if (typeof candidate !== 'string') return false;
  const trimmed = candidate.trim();
  if (!trimmed) return false;
  if (SAFE_BASE64_IMAGE_REGEX.test(trimmed)) return true;
  return isSafeExternalPaymentUrl(trimmed);
}

/**
 * Calls RBPay official Create Transaction endpoint (`POST /api/v1/transaction/create`)
 * using server-only `process.env.RBPAY_API_KEY` and `process.env.RBPAY_BASE_URL`.
 * Always supplies a scannable PNG data URL in `qris_image_url` when `qr_string` is present.
 */
export async function createRbpayPayment(
  payload: RbpayCreatePaymentRequest
): Promise<RbpayPaymentResult> {
  const apiKey = process.env.RBPAY_API_KEY?.trim();
  const expiredAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

  if (!apiKey) {
    const simulatedQr = `00020101021226570011ID.RBPAY.WWW01189360000000000000010215${payload.order_code}520458145303360540${payload.amount}5802ID5909CHESCOFFE6008CISAUK6304`;
    const generatedImg = await generateQrisPngDataUrl(simulatedQr);
    return {
      provider: 'rbpay',
      mode: 'sandbox',
      reference: `RBP-SIM-${payload.order_code}`,
      payment_url: null,
      qris_string: simulatedQr,
      qris_image_url: generatedImg,
      total_amount: payload.amount,
      unique_code: 0,
      fee_amount: 0,
      expired_at: expiredAt,
      raw_status: 'PENDING_SANDBOX',
    };
  }

  const endpoint = resolveSafeRbpayUrl(
    getRbpayBaseUrl(),
    process.env.RBPAY_CREATE_PAYMENT_PATH || DEFAULT_RBPAY_CREATE_PATH
  );

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 12000);

  try {
    const safeAmount = Math.max(0, Math.round(Number(payload.amount) || 0));
    if (!Number.isFinite(safeAmount) || safeAmount <= 0) {
      throw new Error('Nominal transaksi QRIS tidak valid.');
    }

    const response = await fetch(endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-API-Key': apiKey,
      },
      body: JSON.stringify({
        amount: safeAmount,
        merchant_ref: payload.order_code,
        customer_name: payload.customer_name.slice(0, 100),
        description: `Pesanan Chescoffe ${payload.order_code}`.slice(0, 255),
        expire_minutes: 15,
      }),
    });

    const rawText = await response.text().catch(() => '');
    let json: Record<string, unknown> = {};
    if (rawText) {
      try {
        json = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        json = {};
      }
    }

    if (!response.ok || json.success === false) {
      const gatewayMessage =
        typeof json.message === 'string' && json.message.trim()
          ? json.message.trim()
          : `RBPay merespons HTTP ${response.status}`;
      console.error('RBPay create transaction rejected:', {
        orderCode: payload.order_code,
        status: response.status,
        message: gatewayMessage,
      });
      throw new Error(`Gateway QRIS menolak transaksi: ${gatewayMessage}`);
    }

    const data =
      typeof json.data === 'object' && json.data !== null
        ? (json.data as Record<string, unknown>)
        : json;

    const rawPaymentUrl =
      data.checkout_url ?? data.payment_url ?? data.pay_url ?? data.url;
    const rawQrImage =
      data.qr_image ?? data.qr_url ?? data.qris_url ?? data.qr_image_url;
    const rawQrString =
      typeof data.qr_string === 'string'
        ? data.qr_string
        : typeof data.qris_string === 'string'
          ? data.qris_string
          : typeof data.qr_content === 'string'
            ? data.qr_content
            : null;
    const reference =
      typeof data.ref_id === 'string'
        ? data.ref_id
        : typeof data.reference === 'string'
          ? data.reference
          : typeof data.transaction_id === 'string'
            ? data.transaction_id
            : typeof data.id === 'string' || typeof data.id === 'number'
              ? String(data.id)
              : `RBP-${payload.order_code}`;

    const totalAmount =
      typeof data.total_amount === 'number' && Number.isFinite(data.total_amount)
        ? data.total_amount
        : safeAmount;
    const uniqueCode =
      typeof data.unique_code === 'number' && Number.isFinite(data.unique_code)
        ? data.unique_code
        : 0;
    const feeAmount =
      typeof data.fee_amount === 'number' && Number.isFinite(data.fee_amount)
        ? data.fee_amount
        : 0;

    const resolvedQrImage = isSafeQrisImageSource(rawQrImage)
      ? rawQrImage
      : await generateQrisPngDataUrl(rawQrString);

    return {
      provider: 'rbpay',
      mode: 'live',
      reference,
      payment_url: isSafeExternalPaymentUrl(rawPaymentUrl)
        ? rawPaymentUrl
        : null,
      qris_string: rawQrString,
      qris_image_url: resolvedQrImage,
      total_amount: totalAmount,
      unique_code: uniqueCode,
      fee_amount: feeAmount,
      expired_at:
        typeof data.expires_at === 'string'
          ? data.expires_at
          : typeof data.expired_at === 'string'
            ? data.expired_at
            : expiredAt,
      raw_status: typeof data.status === 'string' ? data.status : 'PENDING',
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      console.error('RBPay create transaction timeout (12s):', {
        orderCode: payload.order_code,
      });
      throw new Error(
        'Gateway pembayaran QRIS tidak merespons dalam 12 detik. Silakan coba lagi.'
      );
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Queries RBPay transaction status (`GET /api/v1/transaction/:ref`) server-side.
 */
export async function fetchRbpayTransactionStatus(
  reference: string
): Promise<RbpayStatusCheckResult> {
  const safeRef = reference.trim();
  const apiKey = process.env.RBPAY_API_KEY?.trim();

  if (!apiKey || safeRef.startsWith('RBP-SIM-')) {
    return {
      mode: 'sandbox',
      reference: safeRef,
      raw_status: 'PENDING',
      paid: false,
    };
  }

  if (!/^[a-zA-Z0-9_-]{3,80}$/.test(safeRef)) {
    throw new Error('Invalid RBPay reference format');
  }

  const endpoint = resolveSafeRbpayUrl(
    getRbpayBaseUrl(),
    `/api/v1/transaction/${encodeURIComponent(safeRef)}`
  );

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000);

  try {
    const response = await fetch(endpoint, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'X-API-Key': apiKey,
      },
      cache: 'no-store',
    });

    const json = (await response.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;

    if (!response.ok || json.success === false) {
      return {
        mode: 'live',
        reference: safeRef,
        raw_status: 'PENDING',
        paid: false,
      };
    }

    const data =
      typeof json.data === 'object' && json.data !== null
        ? (json.data as Record<string, unknown>)
        : json;

    const rawStatus =
      typeof data.status === 'string'
        ? data.status.toUpperCase()
        : typeof data.payment_status === 'string'
          ? data.payment_status.toUpperCase()
          : 'PENDING';

    const totalAmount =
      typeof data.total_amount === 'number' && Number.isFinite(data.total_amount)
        ? data.total_amount
        : undefined;

    return {
      mode: 'live',
      reference: safeRef,
      raw_status: rawStatus,
      paid: isPaidWebhookStatus(rawStatus),
      total_amount: totalAmount,
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Constant-time HMAC-SHA256 verification for RBPay webhook callbacks (`X-RBPay-Signature`).
 */
export function verifyRbpayWebhookSignature(
  rawBody: string,
  receivedSignature: string | null,
  secret: string | undefined
): boolean {
  if (
    !secret ||
    !secret.trim() ||
    !receivedSignature ||
    !receivedSignature.trim()
  ) {
    return false;
  }

  const cleanedSig = receivedSignature
    .trim()
    .replace(/^sha256=/i, '')
    .toLowerCase();

  if (!/^[a-f0-9]{64}$/.test(cleanedSig)) {
    return false;
  }

  const expectedHex = crypto
    .createHmac('sha256', secret.trim())
    .update(rawBody, 'utf8')
    .digest('hex');

  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const receivedBuf = Buffer.from(cleanedSig, 'hex');
  if (expectedBuf.length !== receivedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}

/**
 * Normalizes RBPay webhook status values to determine whether payment is settled.
 */
export function isPaidWebhookStatus(status: unknown): boolean {
  if (typeof status !== 'string') return false;
  const normalized = status.trim().toUpperCase();
  return (
    normalized === 'PAID' ||
    normalized === 'LUNAS' ||
    normalized === 'SUCCESS' ||
    normalized === 'SETTLED' ||
    normalized === 'COMPLETED'
  );
}
