import { NextRequest, NextResponse } from 'next/server';
import { adminAuth } from '@/lib/firebase/admin';
import {
  DEFAULT_ADMIN_EMAIL,
  isEmailInAdminList,
  parseAdminEmailList,
} from '@/lib/auth/admin-config';
import { logAuditEvent } from '@/lib/auditLog';
import { extractClientIp } from '@/lib/rateLimit';

export interface VerifiedAdminContext {
  uid: string;
  email: string;
  name: string | null;
}

export type VerifyAdminResult =
  | { ok: true; admin: VerifiedAdminContext }
  | { ok: false; response: NextResponse };

export function getServerAdminEmails(): string[] {
  const combined = [
    process.env.ADMIN_EMAIL?.trim() || '',
    process.env.NEXT_PUBLIC_ADMIN_EMAIL?.trim() || '',
  ]
    .filter(Boolean)
    .join(',');
  return parseAdminEmailList(combined || undefined);
}


/**
 * Verifies an incoming Next.js Node.js API Route request against Firebase Admin SDK.
 * NOTE: Must ONLY be used in Node.js runtime API routes (never in Edge middleware.ts).
 */
export async function verifyAdminRequest(
  req: NextRequest
): Promise<VerifyAdminResult> {
  const authHeader = req.headers.get('authorization');
  const pathname = req.nextUrl?.pathname || '/api/admin';
  const clientIp = extractClientIp(req);

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    void logAuditEvent({
      category: 'SECURITY',
      action: 'UNAUTHORIZED_ADMIN_ACCESS',
      actor: clientIp,
      metadata: { path: pathname, method: req.method, reason: 'missing_bearer' },
    });
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Akses ditolak: token autentikasi tidak ditemukan.' },
        { status: 401 }
      ),
    };
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    void logAuditEvent({
      category: 'SECURITY',
      action: 'UNAUTHORIZED_ADMIN_ACCESS',
      actor: clientIp,
      metadata: { path: pathname, method: req.method, reason: 'empty_bearer' },
    });
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Akses ditolak: token autentikasi kosong.' },
        { status: 401 }
      ),
    };
  }

  if (!adminAuth) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Sambungan database Firebase sedang diputuskan.' },
        { status: 503 }
      ),
    };
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const email = decoded.email?.trim().toLowerCase() ?? '';
    const allowedEmails = getServerAdminEmails();

    const isPrimaryAdmin = email === DEFAULT_ADMIN_EMAIL;
    if (
      !email ||
      (!isPrimaryAdmin && decoded.email_verified !== true) ||
      !isEmailInAdminList(email, allowedEmails)
    ) {
      void logAuditEvent({
        category: 'SECURITY',
        action: 'FORBIDDEN_ADMIN_ACCESS',
        actor: email || decoded.uid || clientIp,
        metadata: { path: pathname, method: req.method, ip: clientIp },
      });
      return {
        ok: false,
        response: NextResponse.json(
          { error: 'Forbidden: akun Anda tidak memiliki hak akses Admin Chescoffe.' },
          { status: 403 }
        ),
      };
    }

    return {
      ok: true,
      admin: {
        uid: decoded.uid,
        email,
        name: typeof decoded.name === 'string' ? decoded.name : null,
      },
    };
  } catch {
    void logAuditEvent({
      category: 'SECURITY',
      action: 'INVALID_ADMIN_TOKEN',
      actor: clientIp,
      metadata: { path: pathname, method: req.method },
    });
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Forbidden: sesi login tidak valid atau telah kedaluwarsa.' },
        { status: 403 }
      ),
    };
  }
}
