import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminRequest } from '@/lib/verifyAdmin';
import { logAuditEvent } from '@/lib/auditLog';
import { normalizeBotPairingPhone } from '@/lib/wa-bot-utils';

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

function extractPairingCode(data: Record<string, unknown>): string | null {
  const candidates = [data.pairingCode, data.pairing_code, data.code];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate.trim();
    }
  }
  return null;
}

async function safeParseJson(res: Response): Promise<Record<string, unknown>> {
  try {
    const parsed = (await res.json()) as unknown;
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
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
        pairingCode: null,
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
          pairingCode: null,
          qr: null,
          memoryMB: null,
          possibleBan: false,
          error: `Bot WA merespons HTTP ${res.status}.`,
        },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    const data = await safeParseJson(res);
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
        pairingCode: extractPairingCode(data),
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
        pairingCode: null,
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

  let body: { action?: unknown; phone?: unknown };
  try {
    body = (await req.json()) as { action?: unknown; phone?: unknown };
  } catch {
    return NextResponse.json(
      { error: 'Payload JSON tidak valid.' },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const action = typeof body.action === 'string' ? body.action.trim().toLowerCase() : '';
  if (action !== 'pair' && action !== 'logout' && action !== 'reset') {
    return NextResponse.json(
      { error: 'Aksi tidak dikenali. Gunakan action: "pair" atau "logout".' },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const baseUrl = resolveBotBaseUrl();
  if (!baseUrl) {
    return NextResponse.json(
      { error: 'WHATSAPP_BOT_BASE_URL belum dikonfigurasi pada environment server.' },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);

  try {
    if (action === 'pair') {
      const rawPhone = typeof body.phone === 'string' ? body.phone : '';
      const normalizedPhone = normalizeBotPairingPhone(rawPhone);
      if (!normalizedPhone) {
        return NextResponse.json(
          {
            error:
              'Nomor WA Bot tidak valid. Gunakan format angka diawali 628xxx atau 08xxx (10–15 digit).',
          },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }

      const res = await fetch(`${baseUrl}/pair`, {
        method: 'POST',
        headers: buildBotHeaders(),
        body: JSON.stringify({
          phone: normalizedPhone,
          requestedBy: auth.admin.email,
        }),
        signal: controller.signal,
      });

      const data = await safeParseJson(res);
      if (!res.ok) {
        const botErr =
          typeof data.error === 'string' && data.error.trim()
            ? data.error.trim()
            : typeof data.message === 'string' && data.message.trim()
              ? data.message.trim()
              : `Server Bot WA gagal membuat Pairing Code (HTTP ${res.status}).`;
        return NextResponse.json(
          { error: botErr },
          { status: 502, headers: NO_STORE_HEADERS }
        );
      }

      const pairingCode = extractPairingCode(data);
      if (!pairingCode) {
        return NextResponse.json(
          {
            error:
              'Server Bot WA merespons sukses tetapi tidak mengembalikan 8 digit Pairing Code.',
          },
          { status: 502, headers: NO_STORE_HEADERS }
        );
      }

      void logAuditEvent({
        category: 'ADMIN',
        action: 'WA_BOT_PAIRING_REQUESTED',
        actor: auth.admin.email,
        metadata: { phone: normalizedPhone, status: res.status },
      });

      return NextResponse.json(
        {
          ok: true,
          pairingCode,
          phone: normalizedPhone,
          message:
            typeof data.message === 'string' && data.message.trim()
              ? data.message.trim()
              : 'Pairing Code berhasil dibuat. Segera masukkan di WhatsApp HP Bot.',
        },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    // action === 'logout' | 'reset'
    let res = await fetch(`${baseUrl}/logout`, {
      method: 'POST',
      headers: buildBotHeaders(),
      body: JSON.stringify({ requestedBy: auth.admin.email }),
      signal: controller.signal,
    });

    // Backward-compatible fallback if the bot service exposes /reset instead of /logout
    if (res.status === 404) {
      res = await fetch(`${baseUrl}/reset`, {
        method: 'POST',
        headers: buildBotHeaders(),
        body: JSON.stringify({ requestedBy: auth.admin.email }),
        signal: controller.signal,
      });
    }

    const data = await safeParseJson(res);
    if (!res.ok) {
      const botErr =
        typeof data.error === 'string' && data.error.trim()
          ? data.error.trim()
          : `Bot WA gagal reset sesi (HTTP ${res.status}).`;
      return NextResponse.json(
        { error: botErr },
        { status: 502, headers: NO_STORE_HEADERS }
      );
    }

    void logAuditEvent({
      category: 'ADMIN',
      action: 'WA_BOT_SESSION_RESET',
      actor: auth.admin.email,
      metadata: { action, status: res.status },
    });

    return NextResponse.json(
      {
        ok: true,
        message:
          typeof data.message === 'string' && data.message.trim()
            ? data.message.trim()
            : 'Sesi Bot WA berhasil direset. Masukkan nomor bot baru untuk meminta Pairing Code.',
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error(`POST /api/admin/wa (${action}) error:`, error);
    return NextResponse.json(
      {
        error:
          action === 'pair'
            ? 'Gagal menghubungi server Bot WhatsApp untuk meminta Pairing Code.'
            : 'Gagal menghubungi server Bot WhatsApp untuk reset sesi.',
      },
      { status: 502, headers: NO_STORE_HEADERS }
    );
  } finally {
    clearTimeout(timer);
  }
}
