import { sanitizeTextInput } from './security';
import {
  convertImageFileToWebp,
  isCloudinaryConfigured,
  optimizeCloudinaryUrl,
  uploadWebpToCloudinary,
} from './imageToWebp';

export const MAX_AVATAR_DIMENSION = 480;
export const MAX_AVATAR_DATA_URL_LENGTH = 260000;

interface ForestGreenPalette {
  bg: string;
  accent: string;
  fg: string;
  ring: string;
}

const FOREST_AVATAR_PALETTES: readonly ForestGreenPalette[] = [
  { bg: '#E6F2EE', accent: '#003D29', fg: '#002B1D', ring: '#003D29' },
  { bg: '#003D29', accent: '#002B1D', fg: '#FFFFFF', ring: '#E6F2EE' },
  { bg: '#002B1D', accent: '#003D29', fg: '#E6F2EE', ring: '#FFFFFF' },
  { bg: '#F5F7F6', accent: '#E6F2EE', fg: '#003D29', ring: '#003D29' },
  { bg: '#0A1410', accent: '#003D29', fg: '#E6F2EE', ring: '#003D29' },
];

export function extractAvatarInitials(nameOrEmail: string | null | undefined): string {
  const cleaned = sanitizeTextInput(nameOrEmail || 'Member', 80);
  if (!cleaned) return 'CC';
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0] ?? ''}${words[1][0] ?? ''}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase() || 'CC';
}

function encodeBase64Utf8(str: string): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(str, 'utf8').toString('base64');
  }
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Generates a crisp Forest Green SVG avatar data URL for "Acak Avatar"
 * with subtle geometric espresso-ring accent and clear initials.
 */
export function generateForestGreenSvgAvatar(
  nameOrSeed: string,
  seedIndex = 0
): string {
  const initials = extractAvatarInitials(nameOrSeed);
  const hash = Array.from(nameOrSeed || 'chescoffe').reduce(
    (acc, ch) => (acc * 31 + ch.charCodeAt(0)) % 997,
    Math.abs(Math.floor(seedIndex))
  );

  const palette =
    FOREST_AVATAR_PALETTES[
      (hash + Math.abs(Math.floor(seedIndex))) % FOREST_AVATAR_PALETTES.length
    ];
  const patternOffsetX = 24 + ((hash * 7) % 110);
  const patternOffsetY = 24 + ((hash * 13) % 110);

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" width="160" height="160">`,
    `<rect width="160" height="160" rx="36" fill="${palette.bg}"/>`,
    `<circle cx="${patternOffsetX}" cy="${patternOffsetY}" r="54" fill="${palette.accent}" fill-opacity="0.35"/>`,
    `<circle cx="132" cy="30" r="24" fill="${palette.ring}" fill-opacity="0.18"/>`,
    `<text x="80" y="94" text-anchor="middle" font-family="system-ui,-apple-system,sans-serif" font-size="52" font-weight="700" letter-spacing="2" fill="${palette.fg}">${initials}</text>`,
    `</svg>`,
  ].join('');

  return `data:image/svg+xml;base64,${encodeBase64Utf8(svg)}`;
}

/**
 * Builds a clean DiceBear v11 adventurer-neutral SVG avatar URL for "Acak Avatar".
 * Always pair with an onError fallback to `generateForestGreenSvgAvatar` for offline safety.
 */
export function buildDiceBearAvatarUrl(seed: string): string {
  const cleaned = sanitizeTextInput(seed, 80) || 'chescoffe-member';
  return `https://api.dicebear.com/11.x/adventurer-neutral/svg?seed=${encodeURIComponent(cleaned)}`;
}

export function computeResizedDimensions(
  width: number,
  height: number,
  maxDimension: number = MAX_AVATAR_DIMENSION
): { width: number; height: number } {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return { width: maxDimension, height: maxDimension };
  }
  if (width <= maxDimension && height <= maxDimension) {
    return { width: Math.round(width), height: Math.round(height) };
  }
  const ratio = Math.min(maxDimension / width, maxDimension / height);
  return {
    width: Math.max(1, Math.round(width * ratio)),
    height: Math.max(1, Math.round(height * ratio)),
  };
}

export function isSafeProfilePhotoUrl(candidate: unknown): candidate is string {
  if (typeof candidate !== 'string') return false;
  const trimmed = candidate.trim();
  if (!trimmed || trimmed.length > MAX_AVATAR_DATA_URL_LENGTH) return false;
  if (
    /^data:image\/(jpeg|jpg|png|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(
      trimmed
    )
  ) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Client-side HTML5 Canvas image compressor (WebP-only, max 480px, target <80KB) for profile photos.
 */
export async function compressProfilePhotoFile(
  file: File
): Promise<string> {
  const converted = await convertImageFileToWebp(file, 'profile');
  if (converted.dataUrl.length > MAX_AVATAR_DATA_URL_LENGTH) {
    throw new Error('Hasil kompresi foto WebP masih melebihi batas ukuran.');
  }
  return converted.dataUrl;
}

/**
 * Full WebP-only pipeline for profile photo:
 * 1. Rejects raw > 5MB
 * 2. Resizes to max 480px & converts to image/webp (<80KB target)
 * 3. Validates strictly image/webp <= 500KB before uploading to Cloudinary (if configured)
 */
export async function processAndUploadProfilePhoto(file: File): Promise<string> {
  const converted = await convertImageFileToWebp(file, 'profile');
  if (!isCloudinaryConfigured()) {
    if (converted.dataUrl.length > MAX_AVATAR_DATA_URL_LENGTH) {
      throw new Error('Hasil kompresi foto WebP masih melebihi batas ukuran.');
    }
    return converted.dataUrl;
  }

  try {
    const uploaded = await uploadWebpToCloudinary(converted.file, 'chescoffe/avatars');
    return uploaded.url;
  } catch {
    return converted.dataUrl;
  }
}

export async function uploadProfilePhotoToCloudinaryIfConfigured(
  compressedDataUrl: string
): Promise<string> {
  if (!isCloudinaryConfigured()) {
    return compressedDataUrl;
  }

  try {
    const blob = await (await fetch(compressedDataUrl)).blob();
    if (blob.type.toLowerCase() !== 'image/webp') {
      return compressedDataUrl;
    }
    const webpFile = new File([blob], 'avatar.webp', { type: 'image/webp' });
    const uploaded = await uploadWebpToCloudinary(webpFile, 'chescoffe/avatars');
    return optimizeCloudinaryUrl(uploaded.url);
  } catch {
    return compressedDataUrl;
  }
}
