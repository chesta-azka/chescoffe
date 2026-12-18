'use client';

import QRCode from 'qrcode';
import {
  buildQrisDownloadFilename,
  formatQrisCurrency,
  formatQrisDeadlineLabel,
  formatQrisOrderCodeLabel,
  QRIS_BRAND_COLORS,
  QRIS_CARD_HEIGHT,
  QRIS_CARD_WIDTH,
} from '@/lib/qris-card-layout';

export interface GenerateQrisCardParams {
  qrisImageUrl?: string | null;
  qrisString?: string | null;
  orderCode: string;
  grandTotal: number;
  uniqueCode?: number | null;
  expiredAt?: string | number | null;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
): void {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function loadImageElement(
  src: string,
  withCrossOrigin: boolean
): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (withCrossOrigin) {
      img.crossOrigin = 'anonymous';
    }
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Gagal memuat gambar QRIS'));
    img.src = src;
  });
}

async function resolveScannableQrImage(
  qrisImageUrl?: string | null,
  qrisString?: string | null
): Promise<{ image: HTMLImageElement; cleanup?: () => void }> {
  const cleanUrl = qrisImageUrl?.trim() || '';
  const cleanQrisString = qrisString?.trim() || '';

  // 1. Direct data URL (zero CORS risk)
  if (cleanUrl.startsWith('data:image/')) {
    const image = await loadImageElement(cleanUrl, false);
    return { image };
  }

  // 2. Remote URL with anonymous CORS header
  if (cleanUrl.startsWith('https://')) {
    try {
      const image = await loadImageElement(cleanUrl, true);
      return { image };
    } catch {
      // Fallback below
    }
  }

  // 3. Re-generate razor-sharp QR locally from EMV QRIS payload string
  if (cleanQrisString) {
    const localDataUrl = await QRCode.toDataURL(cleanQrisString, {
      width: 640,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0A1410',
        light: '#FFFFFF',
      },
    });
    const image = await loadImageElement(localDataUrl, false);
    return { image };
  }

  // 4. Same-origin SSRF-protected CORS proxy for remote payment gateway QR image
  if (cleanUrl.startsWith('https://')) {
    const proxyRes = await fetch(
      `/api/qris-image?url=${encodeURIComponent(cleanUrl)}`,
      { cache: 'no-store' }
    );
    if (proxyRes.ok) {
      const blob = await proxyRes.blob();
      const objectUrl = URL.createObjectURL(blob);
      try {
        const image = await loadImageElement(objectUrl, false);
        return {
          image,
          cleanup: () => URL.revokeObjectURL(objectUrl),
        };
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        throw err;
      }
    }
  }

  throw new Error('Gambar QRIS tidak tersedia untuk diunduh.');
}

function triggerDownloadFromBlob(blob: Blob, filename: string): void {
  const blobUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 2500);
}

/**
 * Renders a crisp 1080x1440px branded Chescoffe QRIS Payment Card on HTML5 Canvas
 * and triggers an automatic PNG download (`Chescoffe-QRIS-[orderCode].png`).
 */
export async function generateAndDownloadQrisCard(
  params: GenerateQrisCardParams
): Promise<{ filename: string }> {
  const filename = buildQrisDownloadFilename(params.orderCode);
  const orderCodeLabel = formatQrisOrderCodeLabel(params.orderCode);
  const totalLabel = formatQrisCurrency(params.grandTotal);
  const deadlineLabel = formatQrisDeadlineLabel(params.expiredAt);

  const { image: qrImage, cleanup } = await resolveScannableQrImage(
    params.qrisImageUrl,
    params.qrisString
  );

  try {
    const canvas = document.createElement('canvas');
    canvas.width = QRIS_CARD_WIDTH;
    canvas.height = QRIS_CARD_HEIGHT;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser tidak mendukung pembuatan kartu QRIS.');
    }

    const W = QRIS_CARD_WIDTH;
    const H = QRIS_CARD_HEIGHT;
    const sansFont =
      'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    const monoFont =
      'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

    // 1. Clean light canvas base (#F5F7F6)
    ctx.fillStyle = QRIS_BRAND_COLORS.canvas;
    ctx.fillRect(0, 0, W, H);

    // Subtle soft ambient highlight at bottom
    const bottomGlow = ctx.createRadialGradient(
      W / 2,
      H - 60,
      40,
      W / 2,
      H - 60,
      560
    );
    bottomGlow.addColorStop(0, 'rgba(0, 61, 41, 0.08)');
    bottomGlow.addColorStop(1, 'rgba(0, 61, 41, 0)');
    ctx.fillStyle = bottomGlow;
    ctx.fillRect(0, H - 500, W, 500);

    // 2. Darker Forest Green Header Band (#003D29)
    const headerGrad = ctx.createLinearGradient(0, 0, W, 380);
    headerGrad.addColorStop(0, QRIS_BRAND_COLORS.forestDark);
    headerGrad.addColorStop(0.55, QRIS_BRAND_COLORS.forest);
    headerGrad.addColorStop(1, '#065038');
    ctx.fillStyle = headerGrad;

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(W, 0);
    ctx.lineTo(W, 338);
    ctx.quadraticCurveTo(W / 2, 386, 0, 338);
    ctx.closePath();
    ctx.fill();

    // Subtle architectural accent rings inside header
    ctx.save();
    ctx.strokeStyle = 'rgba(230, 242, 238, 0.09)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(W - 95, 76, 150, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(92, 260, 120, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Header Badge: "QRIS PEMBAYARAN RESMI"
    const badgeW = 396;
    const badgeH = 46;
    const badgeX = (W - badgeW) / 2;
    const badgeY = 54;
    drawRoundedRectPath(ctx, badgeX, badgeY, badgeW, badgeH, 23);
    ctx.fillStyle = 'rgba(230, 242, 238, 0.16)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(230, 242, 238, 0.34)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = QRIS_BRAND_COLORS.accent;
    ctx.font = `700 20px ${sansFont}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('QRIS PEMBAYARAN RESMI', W / 2, badgeY + badgeH / 2 + 1);

    // Brand Title: CHESCOFFE
    ctx.fillStyle = QRIS_BRAND_COLORS.white;
    ctx.font = `800 62px ${sansFont}`;
    ctx.fillText('C H E S C O F F E', W / 2, 166);

    // Brand Subtitle
    ctx.fillStyle = 'rgba(230, 242, 238, 0.9)';
    ctx.font = `500 25px ${sansFont}`;
    ctx.fillText('Freshly Brewed Coffee & Matcha', W / 2, 224);

    // 3. Elevated Clean White Rounded Card
    const cardX = 86;
    const cardY = 276;
    const cardW = W - cardX * 2;
    const cardH = 972;

    ctx.save();
    ctx.shadowColor = 'rgba(0, 61, 41, 0.14)';
    ctx.shadowBlur = 42;
    ctx.shadowOffsetY = 18;
    drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, 44);
    ctx.fillStyle = QRIS_BRAND_COLORS.white;
    ctx.fill();
    ctx.restore();

    drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, 44);
    ctx.strokeStyle = 'rgba(0, 61, 41, 0.09)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Order Code Pill inside Top of Card
    const codePillW = 360;
    const codePillH = 52;
    const codePillX = (W - codePillW) / 2;
    const codePillY = cardY + 38;
    drawRoundedRectPath(ctx, codePillX, codePillY, codePillW, codePillH, 26);
    ctx.fillStyle = QRIS_BRAND_COLORS.accent;
    ctx.fill();

    ctx.fillStyle = QRIS_BRAND_COLORS.forest;
    ctx.font = `700 24px ${monoFont}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(orderCodeLabel, W / 2, codePillY + codePillH / 2 + 1);

    // 4. Crisp QR Code Quiet-Zone Container (generous padding for effortless scanning)
    const qrOuterSize = 576;
    const qrOuterX = (W - qrOuterSize) / 2;
    const qrOuterY = codePillY + codePillH + 34;

    drawRoundedRectPath(ctx, qrOuterX, qrOuterY, qrOuterSize, qrOuterSize, 32);
    ctx.fillStyle = QRIS_BRAND_COLORS.white;
    ctx.fill();
    ctx.strokeStyle = QRIS_BRAND_COLORS.border;
    ctx.lineWidth = 3;
    ctx.stroke();

    // Subtle forest corner brackets around QR quiet zone
    const cornerLen = 36;
    const cPad = 14;
    ctx.save();
    ctx.strokeStyle = QRIS_BRAND_COLORS.forest;
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    // Top-left
    ctx.beginPath();
    ctx.moveTo(qrOuterX + cPad, qrOuterY + cPad + cornerLen);
    ctx.lineTo(qrOuterX + cPad, qrOuterY + cPad);
    ctx.lineTo(qrOuterX + cPad + cornerLen, qrOuterY + cPad);
    ctx.stroke();
    // Top-right
    ctx.beginPath();
    ctx.moveTo(qrOuterX + qrOuterSize - cPad - cornerLen, qrOuterY + cPad);
    ctx.lineTo(qrOuterX + qrOuterSize - cPad, qrOuterY + cPad);
    ctx.lineTo(qrOuterX + qrOuterSize - cPad, qrOuterY + cPad + cornerLen);
    ctx.stroke();
    // Bottom-left
    ctx.beginPath();
    ctx.moveTo(qrOuterX + cPad, qrOuterY + qrOuterSize - cPad - cornerLen);
    ctx.lineTo(qrOuterX + cPad, qrOuterY + qrOuterSize - cPad);
    ctx.lineTo(qrOuterX + cPad + cornerLen, qrOuterY + qrOuterSize - cPad);
    ctx.stroke();
    // Bottom-right
    ctx.beginPath();
    ctx.moveTo(
      qrOuterX + qrOuterSize - cPad - cornerLen,
      qrOuterY + qrOuterSize - cPad
    );
    ctx.lineTo(qrOuterX + qrOuterSize - cPad, qrOuterY + qrOuterSize - cPad);
    ctx.lineTo(
      qrOuterX + qrOuterSize - cPad,
      qrOuterY + qrOuterSize - cPad - cornerLen
    );
    ctx.stroke();
    ctx.restore();

    // Draw actual QR code centered with generous 48px quiet zone
    const qrInnerPadding = 48;
    const qrDrawSize = qrOuterSize - qrInnerPadding * 2;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      qrImage,
      qrOuterX + qrInnerPadding,
      qrOuterY + qrInnerPadding,
      qrDrawSize,
      qrDrawSize
    );
    ctx.restore();

    // Dashed receipt separator line
    const dividerY = qrOuterY + qrOuterSize + 38;
    ctx.save();
    ctx.setLineDash([10, 10]);
    ctx.strokeStyle = '#D1D5DB';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cardX + 46, dividerY);
    ctx.lineTo(cardX + cardW - 46, dividerY);
    ctx.stroke();
    ctx.restore();

    // 5. Transaction Details (Total Bayar + Deadline)
    ctx.fillStyle = QRIS_BRAND_COLORS.muted;
    ctx.font = `600 22px ${sansFont}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('TOTAL BAYAR', W / 2, dividerY + 40);

    ctx.fillStyle = QRIS_BRAND_COLORS.ink;
    ctx.font = `800 66px ${monoFont}`;
    ctx.fillText(totalLabel, W / 2, dividerY + 106);

    const hasUniqueCode =
      typeof params.uniqueCode === 'number' && params.uniqueCode > 0;
    if (hasUniqueCode) {
      ctx.fillStyle = QRIS_BRAND_COLORS.forest;
      ctx.font = `600 21px ${sansFont}`;
      ctx.fillText(
        `Bayar persis sampai 3 digit terakhir (termasuk kode unik +${params.uniqueCode})`,
        W / 2,
        dividerY + 162
      );
    }

    // Payment Deadline Bar
    const deadlinePillW = 680;
    const deadlinePillH = 54;
    const deadlinePillX = (W - deadlinePillW) / 2;
    const deadlinePillY = hasUniqueCode ? dividerY + 190 : dividerY + 166;

    drawRoundedRectPath(
      ctx,
      deadlinePillX,
      deadlinePillY,
      deadlinePillW,
      deadlinePillH,
      18
    );
    ctx.fillStyle = QRIS_BRAND_COLORS.canvas;
    ctx.fill();
    ctx.strokeStyle = 'rgba(0, 61, 41, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = QRIS_BRAND_COLORS.forest;
    ctx.font = `600 23px ${sansFont}`;
    ctx.fillText(
      `Batas Waktu: ${deadlineLabel}`,
      W / 2,
      deadlinePillY + deadlinePillH / 2 + 1
    );

    // 6. Footer Instructions
    ctx.fillStyle = QRIS_BRAND_COLORS.ink;
    ctx.font = `700 24px ${sansFont}`;
    ctx.fillText(
      'Buka aplikasi e-wallet / m-Banking -> Scan QR -> Pilih dari Galeri',
      W / 2,
      1312
    );

    ctx.fillStyle = QRIS_BRAND_COLORS.muted;
    ctx.font = `500 21px ${sansFont}`;
    ctx.fillText(
      'Didukung oleh GoPay · OVO · DANA · ShopeePay · Semua m-Banking',
      W / 2,
      1358
    );

    ctx.fillStyle = 'rgba(0, 61, 41, 0.6)';
    ctx.font = `600 18px ${sansFont}`;
    ctx.fillText('chescoffe.id · Pembayaran Terverifikasi Otomatis', W / 2, 1398);

    // 7. Export PNG & Trigger Download
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((result) => resolve(result), 'image/png', 0.96)
    );

    if (blob) {
      triggerDownloadFromBlob(blob, filename);
    } else {
      const dataUrl = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }

    return { filename };
  } finally {
    cleanup?.();
  }
}
