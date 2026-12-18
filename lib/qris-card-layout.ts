export const QRIS_CARD_WIDTH = 1080;
export const QRIS_CARD_HEIGHT = 1440;

export const QRIS_BRAND_COLORS = {
  forest: '#003D29',
  forestDark: '#002B1D',
  accent: '#E6F2EE',
  canvas: '#F5F7F6',
  white: '#FFFFFF',
  ink: '#0A1410',
  muted: '#4B5563',
  border: '#E5E7EB',
} as const;

/**
 * Produces a clean download filename: `Chescoffe-QRIS-[orderCode].png`.
 */
export function buildQrisDownloadFilename(orderCode: string): string {
  const cleaned = String(orderCode || '')
    .trim()
    .replace(/^#+/, '')
    .replace(/[^A-Za-z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);

  return `Chescoffe-QRIS-${cleaned || 'ORDER'}.png`;
}

/**
 * Formats an order code display label prefixed with a single `#`.
 */
export function formatQrisOrderCodeLabel(orderCode: string): string {
  const cleaned = String(orderCode || '')
    .trim()
    .replace(/^#+/, '')
    .slice(0, 48);
  return `#${cleaned || 'CHES'}`;
}

/**
 * Formats Rupiah amount deterministically for the QRIS canvas card.
 */
export function formatQrisCurrency(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0;
  const formatted = String(safe).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `Rp ${formatted}`;
}

/**
 * Formats payment expiration into a clean WIB deadline label.
 */
export function formatQrisDeadlineLabel(
  expiredAt?: string | number | null
): string {
  if (expiredAt === null || expiredAt === undefined || expiredAt === '') {
    return 'Berlaku 15 menit sejak pesanan dibuat';
  }

  const parsedMs =
    typeof expiredAt === 'number'
      ? expiredAt
      : Date.parse(String(expiredAt).trim());

  if (!Number.isFinite(parsedMs) || parsedMs <= 0) {
    return 'Berlaku 15 menit sejak pesanan dibuat';
  }

  try {
    const formatter = new Intl.DateTimeFormat('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: 'short',
      hour12: false,
      timeZone: 'Asia/Jakarta',
    });
    const parts = formatter.formatToParts(new Date(parsedMs));
    const day = parts.find((p) => p.type === 'day')?.value ?? '';
    const month = parts.find((p) => p.type === 'month')?.value ?? '';
    const hour = parts.find((p) => p.type === 'hour')?.value ?? '';
    const minute = parts.find((p) => p.type === 'minute')?.value ?? '';

    if (hour && minute) {
      return day && month
        ? `Bayar sebelum ${hour}:${minute} WIB (${day} ${month})`
        : `Bayar sebelum ${hour}:${minute} WIB`;
    }
  } catch {
    // Fallback below
  }

  return 'Berlaku 15 menit sejak pesanan dibuat';
}

const DEFAULT_ALLOWED_QRIS_HOSTS = [
  'rbpay.web.id',
  'api.qrserver.com',
  'res.cloudinary.com',
];

function isIpLiteralOrPrivateHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    lower === '0.0.0.0' ||
    lower === '::1' ||
    lower.startsWith('[')
  ) {
    return true;
  }

  // Reject any IPv4 literal (e.g., 127.0.0.1, 10.0.0.1, 169.254.169.254, 192.168.1.1)
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(lower)) {
    return true;
  }

  // Reject IPv6 or hex/integer host encodings
  if (lower.includes(':') || /^0x[0-9a-f]+$/i.test(lower) || /^\d+$/.test(lower)) {
    return true;
  }

  return false;
}

/**
 * SSRF-safe URL validator for the `/api/qris-image` CORS proxy route.
 * Only permits HTTPS URLs pointing to allowlisted payment/QR image domains.
 */
export function isAllowedQrisImageProxyUrl(
  rawUrl: string,
  extraAllowedHost?: string | null
): boolean {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return false;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;
  if (parsed.port && parsed.port !== '443') return false;

  const host = parsed.hostname.toLowerCase();
  if (!host || isIpLiteralOrPrivateHost(host)) return false;

  const allowedHosts = [...DEFAULT_ALLOWED_QRIS_HOSTS];
  if (extraAllowedHost) {
    const cleanExtra = extraAllowedHost.trim().toLowerCase();
    if (cleanExtra && !isIpLiteralOrPrivateHost(cleanExtra)) {
      allowedHosts.push(cleanExtra);
    }
  }

  return allowedHosts.some(
    (allowed) => host === allowed || host.endsWith(`.${allowed}`)
  );
}
