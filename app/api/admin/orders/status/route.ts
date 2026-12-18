import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminRequest } from '@/lib/verifyAdmin';
import { updateAdminOrderStatusAtomically } from '@/lib/admin-order-status-sync';
import type { OrderStatus } from '@/types';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const auth = await verifyAdminRequest(req);
  if (!auth.ok) return auth.response;

  let body: {
    orderId?: unknown;
    orderCode?: unknown;
    status?: unknown;
    deliveryProofPhoto?: unknown;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { error: 'Payload JSON tidak valid.' },
      { status: 400 }
    );
  }

  const rawCode =
    typeof body.orderCode === 'string' && body.orderCode.trim()
      ? body.orderCode.trim()
      : typeof body.orderId === 'string' && body.orderId.trim()
        ? body.orderId.trim()
        : '';

  if (!rawCode) {
    return NextResponse.json(
      { error: 'Kode pesanan wajib diisi.' },
      { status: 400 }
    );
  }

  const nextStatus =
    typeof body.status === 'string'
      ? (body.status.trim() as OrderStatus)
      : null;

  if (!nextStatus) {
    return NextResponse.json(
      { error: 'Status pesanan wajib diisi.' },
      { status: 400 }
    );
  }

  try {
    const result = await updateAdminOrderStatusAtomically({
      orderCode: rawCode,
      nextStatus,
      deliveryProofPhoto: body.deliveryProofPhoto,
      adminEmail: auth.admin.email,
    });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status }
      );
    }

    return NextResponse.json({
      ok: true,
      order_code: result.orderCode,
      status: result.status,
      stageTimestamp: result.stageTimestamp,
      stamp_awarded: result.stampAwarded,
      updated_by: result.updatedBy,
    });
  } catch (error) {
    console.error('Admin atomic order status update error:', error);
    return NextResponse.json(
      { error: 'Gagal memperbarui status pesanan di Firestore.' },
      { status: 500 }
    );
  }
}
