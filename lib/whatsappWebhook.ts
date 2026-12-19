export type WhatsAppWebhookEvent =
  | 'PAID'
  | 'PENDING_COD'
  | 'CONFIRMED_COD'
  | 'KURIR_JALAN'
  | 'KURIR_DEPAN'
  | 'SELESAI'
  | 'CANCELLED';

export interface WhatsAppWebhookPayload {
  event: WhatsAppWebhookEvent;
  orderCode: string;
  customerName: string;
  customerPhone: string;
  trackingUrl: string;
  totalAmount: number;
  itemsSummary?: string;
}

const PRIVATE_OR_LOOPBACK_HOSTS = new Set([
  'localhost',
  '127.0.0.1',
  '0.0.0.0',
  '::1',
  '169.254.169.254',
  'metadata.google.internal',
]);

export function isSafeWebhookUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 500) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return false;
    }
    const hostname = parsed.hostname.toLowerCase();
    if (!hostname || PRIVATE_OR_LOOPBACK_HOSTS.has(hostname)) {
      return false;
    }
    if (
      hostname.startsWith('10.') ||
      hostname.startsWith('192.168.') ||
      hostname.startsWith('127.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(hostname) ||
      hostname.endsWith('.local') ||
      hostname.endsWith('.internal')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function buildOrderTrackingUrl(orderCode: string): string {
  const base =
    (process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || 'https://chescoffe.vercel.app')
      .trim()
      .replace(/\/+$/, '') || 'https://chescoffe.vercel.app';
  return `${base}/track/${encodeURIComponent(orderCode)}`;
}

/**
 * Fires a non-blocking JSON POST webhook to `process.env.WHATSAPP_WEBHOOK_URL`
 * for automated WhatsApp notifications on PAID, PENDING_COD, KURIR_JALAN, KURIR_DEPAN, and SELESAI events.
 * Silently no-ops if unset or invalid, and never throws to callers.
 */
export async function sendWhatsAppOrderWebhook(
  payload: WhatsAppWebhookPayload,
  options?: {
    webhookUrl?: string;
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
  }
): Promise<{ sent: boolean; reason?: string }> {
  const rawUrl = (options?.webhookUrl ?? process.env.WHATSAPP_WEBHOOK_URL ?? '').trim();
  if (!rawUrl) {
    return { sent: false, reason: 'unset' };
  }
  if (!isSafeWebhookUrl(rawUrl)) {
    console.warn('[WhatsAppWebhook] Skipped unsafe webhook URL.');
    return { sent: false, reason: 'unsafe_url' };
  }

  const fetchFn = options?.fetchImpl ?? fetch;
  const timeoutMs = options?.timeoutMs ?? 5000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Chescoffe-Event': payload.event,
  };
  const secret = (process.env.WHATSAPP_WEBHOOK_SECRET ?? '').trim();
  if (secret) {
    headers['x-webhook-secret'] = secret;
  }

  const body: Record<string, unknown> = {
    event: payload.event,
    orderCode: payload.orderCode,
    customerName: payload.customerName,
    customerPhone: payload.customerPhone,
    trackingUrl: payload.trackingUrl,
    totalAmount: payload.totalAmount,
  };
  if (typeof payload.itemsSummary === 'string' && payload.itemsSummary.trim()) {
    body.itemsSummary = payload.itemsSummary.trim();
  }

  try {
    const res = await fetchFn(rawUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!res.ok) {
      console.warn(
        `[WhatsAppWebhook] Non-2xx response (${res.status}) for ${payload.orderCode} [${payload.event}]`
      );
      return { sent: false, reason: `http_${res.status}` };
    }

    return { sent: true };
  } catch (err) {
    console.warn(
      `[WhatsAppWebhook] Delivery failed for ${payload.orderCode} [${payload.event}]:`,
      err instanceof Error ? err.message : String(err)
    );
    return { sent: false, reason: 'network_error' };
  } finally {
    clearTimeout(timer);
  }
}

export const sendOrderWhatsappWebhook = sendWhatsAppOrderWebhook;
