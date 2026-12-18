import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import { verifyAdminRequest } from '@/lib/verifyAdmin';
import { logAuditEvent } from '@/lib/auditLog';
import { sanitizeTextInput } from '@/lib/security';
import { LOYALTY_TARGET_STAMPS } from '@/lib/loyalty';
import type { StampHistoryEntry } from '@/types';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const auth = await verifyAdminRequest(req);
  if (!auth.ok) return auth.response;

  if (!adminDb) {
    return NextResponse.json(
      { error: 'Sambungan database Firebase sedang tidak tersedia.' },
      { status: 503 }
    );
  }

  let body: {
    uid?: unknown;
    delta?: unknown;
    reason?: unknown;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { error: 'Payload JSON tidak valid.' },
      { status: 400 }
    );
  }

  const uid = typeof body.uid === 'string' ? body.uid.trim() : '';
  if (!uid || uid.length > 128 || uid === 'guest') {
    return NextResponse.json(
      { error: 'ID pelanggan tidak valid.' },
      { status: 400 }
    );
  }

  const deltaNum = Number(body.delta);
  if (
    !Number.isInteger(deltaNum) ||
    deltaNum === 0 ||
    deltaNum < -10 ||
    deltaNum > 10
  ) {
    return NextResponse.json(
      { error: 'Perubahan stempel harus bilangan bulat antara -10 hingga +10.' },
      { status: 400 }
    );
  }

  const reason = sanitizeTextInput(body.reason, 140);
  if (reason.length < 3) {
    return NextResponse.json(
      { error: 'Alasan penyesuaian stempel minimal 3 karakter.' },
      { status: 400 }
    );
  }

  try {
    const db = adminDb;
    const userRef = db.collection('users').doc(uid);
    const nowIso = new Date().toISOString();
    const historyEntry: StampHistoryEntry = {
      id: `adj_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      delta: deltaNum,
      reason,
      orderCode: null,
      actor: auth.admin.email,
      createdAt: nowIso,
    };

    const result = await db.runTransaction(async (tx) => {
      // Strictly execute tx.get BEFORE any tx.update/tx.set
      const snap = await tx.get(userRef);
      if (!snap.exists) {
        return null;
      }

      const data = snap.data() as Record<string, unknown>;
      const prevStamps = Math.max(0, Math.floor(Number(data.stamps ?? 0) || 0));
      const prevFreeDrinks = Math.max(
        0,
        Math.floor(Number(data.freeDrinksAvailable ?? 0) || 0)
      );

      let nextStamps = prevStamps + deltaNum;
      let nextFreeDrinks = prevFreeDrinks;

      if (nextStamps >= LOYALTY_TARGET_STAMPS) {
        const earnedFree = Math.floor(nextStamps / LOYALTY_TARGET_STAMPS);
        nextFreeDrinks += earnedFree;
        nextStamps = nextStamps % LOYALTY_TARGET_STAMPS;
      } else if (nextStamps < 0) {
        nextStamps = 0;
      }

      const existingHistory = Array.isArray(data.stamp_history)
        ? (data.stamp_history as StampHistoryEntry[])
        : [];
      const nextHistory = [historyEntry, ...existingHistory].slice(0, 50);

      tx.update(userRef, {
        stamps: nextStamps,
        freeDrinksAvailable: nextFreeDrinks,
        stamp_history: nextHistory,
        updatedAt: FieldValue.serverTimestamp(),
      });

      const subDocRef = userRef.collection('stamp_history').doc(historyEntry.id);
      tx.set(subDocRef, {
        ...historyEntry,
        createdAtServer: FieldValue.serverTimestamp(),
      });

      return {
        prevStamps,
        nextStamps,
        nextFreeDrinks,
        stampHistory: nextHistory,
      };
    });

    if (!result) {
      return NextResponse.json(
        { error: 'Akun pelanggan tidak ditemukan.' },
        { status: 404 }
      );
    }

    void logAuditEvent({
      category: 'ADMIN',
      action: 'MANUAL_STAMP_ADJUSTMENT',
      actor: auth.admin.email,
      metadata: {
        uid,
        delta: deltaNum,
        reason,
        prevStamps: result.prevStamps,
        nextStamps: result.nextStamps,
        nextFreeDrinks: result.nextFreeDrinks,
      },
    });

    return NextResponse.json(
      {
        ok: true,
        uid,
        stamps: result.nextStamps,
        freeDrinksAvailable: result.nextFreeDrinks,
        entry: historyEntry,
        stampHistory: result.stampHistory,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('POST /api/admin/customers/stamps error:', error);
    return NextResponse.json(
      { error: 'Gagal memperbarui stempel pelanggan.' },
      { status: 500 }
    );
  }
}
