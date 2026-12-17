export const MAX_RAW_IMAGE_BYTES = 5 * 1024 * 1024; // 5MB raw limit before Canvas
export const MAX_WEBP_UPLOAD_BYTES = 500 * 1024; // 500KB strict upload limit

export type WebpPresetKey = 'menu' | 'banner' | 'profile' | 'proof';

export interface WebpPresetConfig {
  maxWidth: number;
  targetBytes: number;
  initialQuality: number;
  minQuality: number;
}

export const WEBP_PRESETS: Record<WebpPresetKey, WebpPresetConfig> = {
  menu: {
    maxWidth: 1000,
    targetBytes: 200 * 1024,
    initialQuality: 0.8,
    minQuality: 0.45,
  },
  banner: {
    maxWidth: 1000,
    targetBytes: 200 * 1024,
    initialQuality: 0.8,
    minQuality: 0.45,
  },
  profile: {
    maxWidth: 480,
    targetBytes: 80 * 1024,
    initialQuality: 0.8,
    minQuality: 0.45,
  },
  proof: {
    maxWidth: 480,
    targetBytes: 80 * 1024,
    initialQuality: 0.8,
    minQuality: 0.45,
  },
};

export interface FileValidationLike {
  type?: string;
  size: number;
  name?: string;
}

export type ValidationResult = { ok: true } | { ok: false; error: string };

export function toWebpFilename(originalName?: string): string {
  const fallback = 'chescoffe-image.webp';
  if (!originalName || typeof originalName !== 'string') return fallback;
  const trimmed = originalName.trim();
  if (!trimmed) return fallback;
  const base = trimmed
    .replace(/\.[^/.]+$/, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `${base || 'chescoffe-image'}.webp`;
}

export function validateRawImageFile(file: FileValidationLike): ValidationResult {
  if (!file || typeof file.size !== 'number' || file.size <= 0) {
    return { ok: false, error: 'File gambar tidak valid atau kosong.' };
  }
  if (file.type && !file.type.startsWith('image/')) {
    return { ok: false, error: 'Pilih file gambar yang valid (JPG, PNG, atau WebP).' };
  }
  if (file.size > MAX_RAW_IMAGE_BYTES) {
    return {
      ok: false,
      error: 'Ukuran file gambar mentah maksimal 5MB. Pilih gambar yang lebih kecil.',
    };
  }
  return { ok: true };
}

export function validateWebpUploadFile(file: FileValidationLike): ValidationResult {
  if (!file || typeof file.size !== 'number' || file.size <= 0) {
    return { ok: false, error: 'File WebP hasil kompresi tidak valid.' };
  }
  const mime = (file.type || '').toLowerCase();
  if (mime !== 'image/webp') {
    return {
      ok: false,
      error: 'Upload ditolak: hanya format WebP (image/webp) yang diizinkan.',
    };
  }
  if (file.size > MAX_WEBP_UPLOAD_BYTES) {
    return {
      ok: false,
      error: 'Upload ditolak: ukuran file WebP melebihi batas aman 500KB.',
    };
  }
  return { ok: true };
}

export function computeFitWidthDimensions(
  width: number,
  height: number,
  maxWidth: number
): { width: number; height: number } {
  const safeW = Math.max(1, Math.round(width));
  const safeH = Math.max(1, Math.round(height));
  if (safeW <= maxWidth) {
    return { width: safeW, height: safeH };
  }
  const ratio = maxWidth / safeW;
  return {
    width: Math.max(1, Math.round(safeW * ratio)),
    height: Math.max(1, Math.round(safeH * ratio)),
  };
}

/**
 * Injects Cloudinary automatic WebP & quality transforms (f_webp,q_auto)
 * for Cloudinary URLs while leaving local, DiceBear, or data URLs untouched.
 */
export function optimizeCloudinaryUrl(url: string | null | undefined): string {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (!trimmed.startsWith('https://res.cloudinary.com/')) {
    return trimmed;
  }
  const marker = '/image/upload/';
  const idx = trimmed.indexOf(marker);
  if (idx === -1) return trimmed;

  const prefix = trimmed.slice(0, idx + marker.length);
  const rest = trimmed.slice(idx + marker.length);
  const firstSegment = rest.split('/')[0] || '';

  if (/(^|,)(f_webp|f_auto)(,|$)/.test(firstSegment)) {
    return trimmed;
  }

  return `${prefix}f_webp,q_auto/${rest}`;
}

export interface ConvertedWebpResult {
  file: File;
  dataUrl: string;
  sizeBytes: number;
  approxKb: number;
  width: number;
  height: number;
}

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca hasil gambar WebP.'));
    reader.readAsDataURL(blob);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Gagal memuat gambar untuk diproses.'));
    img.src = src;
  });
}

function canvasToWebpBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Browser gagal mengonversi gambar ke format WebP.'));
          return;
        }
        resolve(blob);
      },
      'image/webp',
      quality
    );
  });
}

/**
 * Client-side HTML5 Canvas converter: validates raw size <= 5MB, resizes to preset maxWidth,
 * converts strictly to image/webp, and steps quality gently down until under preset target.
 */
export async function convertImageFileToWebp(
  file: File,
  presetKey: WebpPresetKey
): Promise<ConvertedWebpResult> {
  const rawCheck = validateRawImageFile(file);
  if (!rawCheck.ok) {
    throw new Error(rawCheck.error);
  }

  const preset = WEBP_PRESETS[presetKey];
  const objectUrl = URL.createObjectURL(file);

  try {
    const img = await loadImageElement(objectUrl);
    let { width, height } = computeFitWidthDimensions(
      img.naturalWidth || img.width,
      img.naturalHeight || img.height,
      preset.maxWidth
    );

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D tidak tersedia pada perangkat ini.');
    }

    const drawScaled = (w: number, h: number) => {
      canvas.width = w;
      canvas.height = h;
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
    };

    drawScaled(width, height);

    let quality = preset.initialQuality;
    let blob = await canvasToWebpBlob(canvas, quality);

    while (blob.size > preset.targetBytes && quality > preset.minQuality + 0.01) {
      quality = Math.max(preset.minQuality, Number((quality - 0.08).toFixed(2)));
      blob = await canvasToWebpBlob(canvas, quality);
    }

    // If still above strict upload limit or target, scale down slightly once more
    let downscaleAttempts = 0;
    while (
      (blob.size > MAX_WEBP_UPLOAD_BYTES || blob.size > preset.targetBytes * 1.15) &&
      downscaleAttempts < 2 &&
      width > 320
    ) {
      downscaleAttempts += 1;
      width = Math.max(320, Math.round(width * 0.82));
      height = Math.max(180, Math.round(height * 0.82));
      drawScaled(width, height);
      blob = await canvasToWebpBlob(canvas, Math.max(preset.minQuality, quality - 0.05));
    }

    if (blob.type.toLowerCase() !== 'image/webp') {
      throw new Error('Browser tidak mendukung konversi WebP. Coba gunakan Chrome atau Safari terbaru.');
    }

    const webpFile = new File([blob], toWebpFilename(file.name), {
      type: 'image/webp',
      lastModified: Date.now(),
    });

    const uploadCheck = validateWebpUploadFile(webpFile);
    if (!uploadCheck.ok) {
      throw new Error(uploadCheck.error);
    }

    const dataUrl = await readBlobAsDataUrl(blob);

    return {
      file: webpFile,
      dataUrl,
      sizeBytes: webpFile.size,
      approxKb: Math.max(1, Math.round(webpFile.size / 1024)),
      width,
      height,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function isCloudinaryConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME &&
      process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET
  );
}

/**
 * Strictly validates that file is image/webp and <= 500KB before uploading to Cloudinary.
 */
export async function uploadWebpToCloudinary(
  webpFile: File,
  folder = 'chescoffe'
): Promise<{ url: string; sizeBytes: number }> {
  const check = validateWebpUploadFile(webpFile);
  if (!check.ok) {
    throw new Error(check.error);
  }

  const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
  const uploadPreset = process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET;

  if (!cloudName || !uploadPreset) {
    throw new Error('Konfigurasi Cloudinary belum tersedia.');
  }

  const formData = new FormData();
  formData.append('file', webpFile, toWebpFilename(webpFile.name));
  formData.append('upload_preset', uploadPreset);
  formData.append('folder', folder);

  const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
    method: 'POST',
    body: formData,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      errText ? `Gagal unggah WebP ke Cloudinary (${res.status}).` : 'Gagal mengunggah gambar WebP.'
    );
  }

  const data = (await res.json()) as { secure_url?: string };
  if (!data.secure_url) {
    throw new Error('Cloudinary tidak mengembalikan URL gambar.');
  }

  return {
    url: optimizeCloudinaryUrl(data.secure_url),
    sizeBytes: webpFile.size,
  };
}
