import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    if (!adminDb) {
      return NextResponse.json(
        { isOpen: true, closedMessage: 'Chescoffe sedang tutup sementara.' },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const doc = await adminDb.collection('settings').doc('store').get();
    if (!doc.exists) {
      return NextResponse.json(
        { isOpen: true, closedMessage: 'Chescoffe sedang tutup sementara.' },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const data = doc.data() as Record<string, unknown> | undefined;
    const isOpen = data?.isOpen !== false && data?.is_open !== false;
    const closedMessage =
      typeof data?.closedMessage === 'string' && data.closedMessage.trim()
        ? data.closedMessage
        : typeof data?.closed_message === 'string' && data.closed_message.trim()
          ? data.closed_message
          : 'Chescoffe sedang tutup sementara.';

    return NextResponse.json(
      { isOpen, closedMessage },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('GET /api/store-status error:', error);
    return NextResponse.json(
      { isOpen: true, closedMessage: 'Chescoffe sedang tutup sementara.' },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
