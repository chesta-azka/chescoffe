import type { PromoBanner } from '@/types';
import { sanitizeTextInput } from '@/lib/security';

export const DEFAULT_PROMO_BANNERS: PromoBanner[] = [
  {
    id: 'paket-1-liter-hemat',
    badge: 'PALING HEMAT',
    title: 'Paket 1 Liter: Lebih Hemat 25%',
    subtitle:
      'Setara 5 gelas racikan Arabica & Matcha segar — pas untuk stok kulkas atau dinikmati bareng.',
    ctaLabel: 'Pesan Sekarang',
    ctaHref: '/menu?size=1liter',
    imageUrl: '/images/literan-signature-bottle.jpg',
    sortOrder: 1,
    isActive: true,
  },
  {
    id: 'gratis-ongkir-35k',
    badge: 'GRATIS ONGKIR',
    title: 'Gratis Ongkir 0–4 km (Min. 35K)',
    subtitle:
      'Antar cepat dari Sukamulya langsung bebas ongkos kirim untuk transaksi mulai Rp 35.000.',
    ctaLabel: 'Pesan Sekarang',
    ctaHref: '/menu',
    imageUrl: '/images/hero-editorial-coffee.jpg',
    sortOrder: 2,
    isActive: true,
  },
  {
    id: 'promo-order-pertama',
    badge: 'PEMBELI BARU',
    title: 'Potongan Spesial Order Pertama',
    subtitle:
      'Otomatis terdeteksi & aktif di halaman checkout untuk pesanan perdanamu di Chescoffe.',
    ctaLabel: 'Klaim Promo',
    ctaHref: '/menu',
    imageUrl: '/images/coffee-aren-latte.jpg',
    sortOrder: 3,
    isActive: true,
  },
  {
    id: 'loyalty-10-stempel',
    badge: '2 STEMPEL GRATIS',
    title: 'Daftar Member Dapat 2 Stempel Gratis',
    subtitle:
      'Kumpulkan 10 stempel untuk 1 minuman gratis + diskon member 10% di setiap transaksi.',
    ctaLabel: 'Klaim Stempel',
    ctaHref: '/#loyalty-card',
    imageUrl: '/images/noncoffee-matcha-latte.jpg',
    sortOrder: 4,
    isActive: true,
  },
];

export const BANNER_PRESET_IMAGES: ReadonlyArray<{ label: string; url: string }> = [
  { label: 'Hero Espresso', url: '/images/hero-editorial-coffee.jpg' },
  { label: 'Botol 1 Liter', url: '/images/literan-signature-bottle.jpg' },
  { label: 'Kopi Aren Latte', url: '/images/coffee-aren-latte.jpg' },
  { label: 'Matcha Latte', url: '/images/noncoffee-matcha-latte.jpg' },
  { label: 'Dark Chocolate', url: '/images/noncoffee-dark-chocolate.jpg' },
];

export function isValidBannerId(id: string): boolean {
  return /^[a-z0-9-]{2,64}$/.test(id);
}

export function slugifyBannerId(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return cleaned.length >= 2 ? cleaned : `banner-${Date.now()}`;
}

export function isSafeBannerHref(href: unknown): href is string {
  if (typeof href !== 'string') return false;
  const trimmed = href.trim();
  if (!trimmed || trimmed.length > 160) return false;
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return false;
  if (/[\s\u0000-\u001F]/.test(trimmed)) return false;
  if (/javascript:|data:|vbscript:/i.test(trimmed)) return false;
  return true;
}

export function isSafeBannerImageUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 500) return false;
  if (trimmed.startsWith('/images/') && !trimmed.includes('..')) {
    return /^\/images\/[a-zA-Z0-9._-]+$/.test(trimmed);
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export type SanitizeBannerResult =
  | { ok: true; banner: PromoBanner }
  | { ok: false; error: string };

export function sanitizeBannerPayload(
  raw: Record<string, unknown>,
  fallbackId?: string
): SanitizeBannerResult {
  const title = sanitizeTextInput(raw.title, 80);
  if (title.length < 2) {
    return { ok: false, error: 'Judul banner minimal 2 karakter.' };
  }

  const subtitle = sanitizeTextInput(raw.subtitle, 200);
  if (subtitle.length < 4) {
    return { ok: false, error: 'Subjudul banner minimal 4 karakter.' };
  }

  const badge = sanitizeTextInput(raw.badge || 'PROMO', 32) || 'PROMO';
  const ctaLabel = sanitizeTextInput(raw.ctaLabel || 'Lihat Menu', 40) || 'Lihat Menu';

  const rawHref = typeof raw.ctaHref === 'string' ? raw.ctaHref.trim() : '/menu';
  const ctaHref = isSafeBannerHref(rawHref) ? rawHref : '/menu';

  const rawImage = typeof raw.imageUrl === 'string' ? raw.imageUrl.trim() : '';
  if (!isSafeBannerImageUrl(rawImage)) {
    return {
      ok: false,
      error: 'URL gambar banner harus berupa path /images/... atau link https:// yang valid.',
    };
  }

  const sortOrderNum = Number(raw.sortOrder ?? 1);
  const sortOrder = Number.isFinite(sortOrderNum)
    ? Math.max(0, Math.min(999, Math.round(sortOrderNum)))
    : 1;

  const candidateId =
    typeof fallbackId === 'string' && isValidBannerId(fallbackId)
      ? fallbackId
      : typeof raw.id === 'string' && isValidBannerId(raw.id.trim().toLowerCase())
        ? raw.id.trim().toLowerCase()
        : slugifyBannerId(title);

  return {
    ok: true,
    banner: {
      id: candidateId,
      title,
      subtitle,
      badge,
      ctaLabel,
      ctaHref,
      imageUrl: rawImage,
      sortOrder,
      isActive: raw.isActive !== false,
    },
  };
}
