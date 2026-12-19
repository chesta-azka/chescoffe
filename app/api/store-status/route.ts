import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase/admin';
import {
  computeQueueDelayMinutes,
  isStoreOpenFromMode,
  resolveStoreMode,
  type StoreMode,
} from '@/lib/store-mode';
import {
  DEFAULT_COD_MAX_AMOUNT,
  normalizeCodMaxAmount,
} from '@/lib/cod-anti-fiktif';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
  Pragma: 'no-cache',
} as const;

export async function GET() {
  try {
    if (!adminDb) {
      return NextResponse.json(
        {
          storeMode: 'OPEN' as StoreMode,
          isOpen: true,
          closedMessage: 'Chescoffe sedang tutup sementara.',
          activePrepCount: 0,
          queueDelayMinutes: 0,
          codMaxAmount: DEFAULT_COD_MAX_AMOUNT,
        },
        { headers: NO_STORE_HEADERS }
      );
    }

    const [snap, mainSnap, prepSnap] = await Promise.all([
      adminDb.collection('settings').doc('store').get(),
      adminDb.collection('store_settings').doc('main').get().catch(() => null),
      adminDb
        .collection('orders')
        .where('status', 'in', ['MENUNGGU', 'PENDING_COD', 'CONFIRMED_COD', 'DITERIMA', 'DIBUAT'])
        .limit(10)
        .get()
        .catch(() => null),
    ]);

    const activePrepCount = prepSnap ? prepSnap.size : 0;
    const queueDelayMinutes = computeQueueDelayMinutes(activePrepCount);

    const storeData = snap.exists ? (snap.data() as Record<string, unknown>) : undefined;
    const mainData = mainSnap?.exists
      ? (mainSnap.data() as Record<string, unknown>)
      : undefined;

    const storeMode: StoreMode = storeData
      ? resolveStoreMode({
          storeMode: storeData.storeMode ?? mainData?.store_mode,
          store_mode: storeData.store_mode ?? mainData?.store_mode,
          isOpen: storeData.isOpen,
          is_open: storeData.is_open ?? mainData?.is_open,
        })
      : resolveStoreMode({
          store_mode: mainData?.store_mode,
          is_open: mainData?.is_open,
        });

    const isOpen = isStoreOpenFromMode(storeMode);
    const closedMessage =
      typeof storeData?.closedMessage === 'string' && storeData.closedMessage.trim()
        ? storeData.closedMessage
        : typeof storeData?.closed_message === 'string' && storeData.closed_message.trim()
          ? storeData.closed_message
          : 'Chescoffe sedang tutup sementara.';

    const codMaxAmount = normalizeCodMaxAmount(
      storeData?.codMaxAmount ??
        storeData?.cod_max_amount ??
        mainData?.cod_max_amount ??
        mainData?.codMaxAmount
    );

    return NextResponse.json(
      {
        storeMode,
        isOpen,
        closedMessage,
        activePrepCount,
        queueDelayMinutes,
        codMaxAmount,
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error('GET /api/store-status error:', error);
    return NextResponse.json(
      {
        storeMode: 'OPEN' as StoreMode,
        isOpen: true,
        closedMessage: 'Chescoffe sedang tutup sementara.',
        activePrepCount: 0,
        queueDelayMinutes: 0,
        codMaxAmount: DEFAULT_COD_MAX_AMOUNT,
      },
      { headers: NO_STORE_HEADERS }
    );
  }
}
