import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminRequest } from '@/lib/verifyAdmin';
import { logAuditEvent } from '@/lib/auditLog';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
  Pragma: 'no-cache',
} as const;

const METADATA_HOSTS = new Set([
  '169.254.169.254',
  'metadata.google.internal',
]);

function resolveBotBaseUrl(): string | null {
  const raw = (process.env.WHATSAPP_BOT_BASE_URL ?? '').trim().replace(/\/+$/, '');
  if (!raw || raw.length > 500) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    if (METADATA_HOSTS.has(parsed.hostname.toLowerCase())) {
      return null;
    }
    return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

function buildBotHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
  const secret = (process.env.WHATSAPP_WEBHOOK_SECRET ?? '').trim();
  if (secret) {
    headers['x-webhook-secret'] = secret;
  }
  return headers;
}

export async function GET(req: NextRequest) {
  const auth = await verifyAdminRequest(req);
  if (!auth.ok) return auth.response;

  const baseUrl = resolveBotBaseUrl();
  if (!baseUrl) {
    return NextResponse.json(
      {
        configured: false,
        connected: false,
        status: 'NOT_CONFIGURED',
        phone: null,
        qr: null,
        memoryMB: null,
        possibleBan: false,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);

  try {
    const res = await fetch(`${baseUrl}/status`, {
      method: 'GET',
      headers: buildBotHeaders(),
      cache: 'no-store',
      signal: controller.signal,
    });

    if (!res.ok) {
      return NextResponse.json(
        {
          configured: true,
          connected: false,
          status: `OFFLINE_${res.status}`,
          phone: null,
          qr: null,
          memoryMB: null,
          possibleBan: false,
          error: `Bot WA merespons HTTP ${res.status}.`,
        },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    const data = (await res.json()) as Record<string, unknown>;
    const connected = Boolean(data.connected);
    const possibleBan = Boolean(data.possibleBan);
    const memoryMB =
      typeof data.memoryMB === 'number' && Number.isFinite(data.memoryMB)
        ? Math.round(data.memoryMB)
        : null;

    return NextResponse.json(
      {
        configured: true,
        connected,
        status:
          typeof data.status === 'string' && data.status.trim()
            ? data.status.trim()
            : connected
              ? 'CONNECTED'
              : 'DISCONNECTED',
        phone:
          typeof data.phone === 'string' && data.phone.trim()
            ? data.phone.trim()
            : null,
        qr:
          typeof data.qr === 'string' && data.qr.trim() ? data.qr.trim() : null,
        memoryMB,
        possibleBan,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.warn('GET /api/admin/wa unreachable:', error);
    return NextResponse.json(
      {
        configured: true,
        connected: false,
        status: 'UNREACHABLE',
        phone: null,
        qr: null,
        memoryMB: null,
        possibleBan: false,
        error: 'Bot WhatsApp tidak merespons atau sedang mati.',
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } finally {
    clearTimeout(timer);
  }
}

export async function POST(req: NextRequest) {
  const auth = await verifyAdminRequest(req);
  if (!auth.ok) return auth.response;

  let body: { action?: unknown };
  try {
    body = (await req.json()) as { action?: unknown };
  } catch {
    return NextResponse.json(
      { error: 'Payload JSON tidak valid.' },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  if (body.action !== 'reset') {
    return NextResponse.json(
      { error: 'Aksi tidak dikenali. Gunakan action: "reset".' },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const baseUrl = resolveBotBaseUrl();
  if (!baseUrl) {
    return NextResponse.json(
      { error: 'WHATSAPP_BOT_BASE_URL belum dikonfigurasi.' },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetch(`${baseUrl}/reset`, {
      method: 'POST',
      headers: buildBotHeaders(),
      body: JSON.stringify({ requestedBy: auth.admin.email }),
      signal: controller.signal,
    });

    if (!res.ok) {
      return NextResponse.json(
        { error: `Bot WA gagal reset sesi (HTTP ${res.status}).` },
        { status: 502, headers: NO_STORE_HEADERS }
      );
    }

    void logAuditEvent({
      category: 'ADMIN',
      action: 'WA_BOT_SESSION_RESET',
      actor: auth.admin.email,
      metadata: { status: res.status },
    });

    return NextResponse.json(
      {
        ok: true,
        message: 'Sesi WhatsApp berhasil direset. Tunggu QR Code baru muncul.',
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error('POST /api/admin/wa reset error:', error);
    return NextResponse.json(
      { error: 'Gagal menghubungi server Bot WhatsApp untuk reset sesi.' },
      { status: 502, headers: NO_STORE_HEADERS }
    );
  } finally {
    clearTimeout(timer);
  }
}
