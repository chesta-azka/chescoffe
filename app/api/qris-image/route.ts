import { NextRequest, NextResponse } from 'next/server';
import { isAllowedQrisImageProxyUrl } from '@/lib/qris-card-layout';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2MB hard ceiling

function extractConfiguredRbpayHost(): string | null {
  const baseUrl = process.env.RBPAY_BASE_URL?.trim();
  if (!baseUrl) return null;
  try {
    return new URL(baseUrl).hostname.toLowerCase();
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  const rawUrl = req.nextUrl.searchParams.get('url')?.trim() || '';
  const extraHost = extractConfiguredRbpayHost();

  if (!isAllowedQrisImageProxyUrl(rawUrl, extraHost)) {
    return NextResponse.json(
      { error: 'URL gambar QRIS tidak valid atau tidak diizinkan.' },
      { status: 400 }
    );
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);

  try {
    const upstream = await fetch(rawUrl, {
      method: 'GET',
      redirect: 'error',
      signal: controller.signal,
      headers: {
        Accept: 'image/png,image/jpeg,image/webp,image/*;q=0.8',
      },
    });

    if (!upstream.ok) {
      return NextResponse.json(
        { error: 'Gagal memuat gambar QRIS dari server pembayaran.' },
        { status: 502 }
      );
    }

    const contentType = (upstream.headers.get('content-type') || '')
      .split(';')[0]
      .trim()
      .toLowerCase();

    if (!contentType.startsWith('image/')) {
      return NextResponse.json(
        { error: 'Respons server bukan berupa gambar QRIS.' },
        { status: 415 }
      );
    }

    const contentLengthHeader = upstream.headers.get('content-length');
    if (contentLengthHeader) {
      const parsedLength = Number(contentLengthHeader);
      if (Number.isFinite(parsedLength) && parsedLength > MAX_IMAGE_BYTES) {
        return NextResponse.json(
          { error: 'Ukuran gambar QRIS melebihi batas maksimal.' },
          { status: 413 }
        );
      }
    }

    const buffer = await upstream.arrayBuffer();
    if (buffer.byteLength === 0 || buffer.byteLength > MAX_IMAGE_BYTES) {
      return NextResponse.json(
        { error: 'Ukuran gambar QRIS tidak valid.' },
        { status: 413 }
      );
    }

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'private, max-age=300',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return NextResponse.json(
      { error: 'Koneksi ke gambar QRIS terputus.' },
      { status: 504 }
    );
  } finally {
    clearTimeout(timeoutId);
  }
}
