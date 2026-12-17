import { NextRequest, NextResponse } from 'next/server';
import { adminAuth } from '@/lib/firebase/admin';
import {
  isEmailInAdminList,
  parseAdminEmailList,
} from '@/lib/auth/admin-config';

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

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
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

    if (
      !email ||
      decoded.email_verified !== true ||
      !isEmailInAdminList(email, allowedEmails)
    ) {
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
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Forbidden: sesi login tidak valid atau telah kedaluwarsa.' },
        { status: 403 }
      ),
    };
  }
}
