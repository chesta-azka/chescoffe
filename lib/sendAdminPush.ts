import type { BatchResponse } from 'firebase-admin/messaging';
import { adminDb, adminMessaging } from '@/lib/firebase/admin';
import { formatRupiah } from '@/lib/cart-utils';

export interface AdminPushOrderInput {
  orderCode: string;
  grandTotal: number;
  customerName?: string;
  paymentMethod?: string;
  itemCount?: number;
  fulfillmentType?: 'pickup' | 'delivery';
}

export interface AdminPushPayload {
  title: string;
  body: string;
  url: string;
  data: Record<string, string>;
}

export interface SendAdminPushResult {
  sent: number;
  failed: number;
  cleanedTokens: number;
  skippedReason?: string;
}

const INVALID_FCM_TOKEN_ERROR_CODES: ReadonlySet<string> = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
  'messaging/mismatched-credential',
  'messaging/invalid-argument',
]);

export function isInvalidFcmTokenErrorCode(code: string | undefined): boolean {
  if (!code) return false;
  return INVALID_FCM_TOKEN_ERROR_CODES.has(code);
}

/**
 * Pure builder for Chescoffe background push notification copy and deep-link metadata.
 */
export function buildAdminPushPayload(
  input: AdminPushOrderInput
): AdminPushPayload {
  const safeCode = input.orderCode.trim().replace(/^#/, '');
  const amountText = formatRupiah(
    Number.isFinite(input.grandTotal) ? Math.max(0, Math.round(input.grandTotal)) : 0
  );
  const methodBadge =
    input.paymentMethod === 'cod'
      ? 'COD'
      : input.paymentMethod === 'qris'
        ? 'QRIS Lunas'
        : input.paymentMethod?.toUpperCase() || '';

  const customerPart = input.customerName?.trim()
    ? ` · ${input.customerName.trim().slice(0, 40)}`
    : '';
  const methodPart = methodBadge ? ` (${methodBadge})` : '';

  const title = 'Orderan Baru Chescoffe!';
  const body = `#${safeCode} — ${amountText}${methodPart}${customerPart}`;

  return {
    title,
    body,
    url: '/admin',
    data: {
      orderCode: safeCode,
      amount: String(Math.max(0, Math.round(input.grandTotal || 0))),
      paymentMethod: input.paymentMethod || 'qris',
      fulfillmentType: input.fulfillmentType || 'delivery',
      itemCount: String(Math.max(1, Math.round(input.itemCount || 1))),
      title,
      body,
      url: '/admin',
    },
  };
}

export interface TokenDocEntry {
  docId: string;
  token: string;
}

/**
 * Pure classifier that extracts Firestore doc IDs of dead/unregistered FCM tokens
 * from a Firebase Admin `sendEachForMulticast` BatchResponse.
 */
export function extractInvalidFcmTokenDocIds(
  entries: readonly TokenDocEntry[],
  responses: ReadonlyArray<{
    success: boolean;
    error?: { code?: string };
  }>
): string[] {
  const invalidDocIds: string[] = [];
  const count = Math.min(entries.length, responses.length);
  for (let i = 0; i < count; i += 1) {
    const res = responses[i];
    if (!res.success && isInvalidFcmTokenErrorCode(res.error?.code)) {
      invalidDocIds.push(entries[i].docId);
    }
  }
  return invalidDocIds;
}

/**
 * Sends a multicast FCM web push notification to all registered admin devices
 * stored in Firestore `admin_fcm_tokens`.
 *
 * Non-blocking and fault-tolerant: NEVER throws to callers so checkout & RBPay
 * webhook flows remain 100% reliable even if push delivery fails or FCM is unset.
 */
export async function sendAdminPush(
  input: AdminPushOrderInput
): Promise<SendAdminPushResult> {
  if (!adminDb || !adminMessaging) {
    return {
      sent: 0,
      failed: 0,
      cleanedTokens: 0,
      skippedReason: 'firebase_admin_not_configured',
    };
  }

  try {
    const snap = await adminDb.collection('admin_fcm_tokens').get();
    if (snap.empty) {
      return {
        sent: 0,
        failed: 0,
        cleanedTokens: 0,
        skippedReason: 'no_admin_tokens',
      };
    }

    const entries: TokenDocEntry[] = [];
    const seenTokens = new Set<string>();
    for (const docSnap of snap.docs) {
      const data = docSnap.data() as { token?: unknown };
      const token = typeof data.token === 'string' ? data.token.trim() : '';
      if (token.length >= 20 && !seenTokens.has(token)) {
        seenTokens.add(token);
        entries.push({ docId: docSnap.id, token });
      }
    }

    if (entries.length === 0) {
      return {
        sent: 0,
        failed: 0,
        cleanedTokens: 0,
        skippedReason: 'no_valid_tokens',
      };
    }

    const payload = buildAdminPushPayload(input);
    const appBaseUrl = (
      process.env.APP_URL ||
      process.env.NEXT_PUBLIC_APP_URL ||
      ''
    )
      .trim()
      .replace(/\/$/, '');
    const clickLink = appBaseUrl ? `${appBaseUrl}/admin` : '/admin';

    let totalSent = 0;
    let totalFailed = 0;
    const invalidDocIds: string[] = [];

    // FCM sendEachForMulticast supports up to 500 tokens per call
    const CHUNK_SIZE = 500;
    for (let offset = 0; offset < entries.length; offset += CHUNK_SIZE) {
      const chunk = entries.slice(offset, offset + CHUNK_SIZE);
      const batchResponse: BatchResponse =
        await adminMessaging.sendEachForMulticast({
          tokens: chunk.map((entry) => entry.token),
          notification: {
            title: payload.title,
            body: payload.body,
          },
          data: payload.data,
          webpush: {
            headers: {
              Urgency: 'high',
              TTL: '3600',
            },
            notification: {
              title: payload.title,
              body: payload.body,
              icon: '/pwa-192x192.png',
              badge: '/pwa-192x192.png',
              tag: `chescoffe-order-${payload.data.orderCode}`,
              renotify: true,
              requireInteraction: true,
            },
            fcmOptions: {
              link: clickLink,
            },
          },
        });

      totalSent += batchResponse.successCount;
      totalFailed += batchResponse.failureCount;

      if (batchResponse.failureCount > 0) {
        const chunkInvalid = extractInvalidFcmTokenDocIds(
          chunk,
          batchResponse.responses
        );
        invalidDocIds.push(...chunkInvalid);
      }
    }

    // Automatically prune expired / unregistered FCM tokens
    if (invalidDocIds.length > 0) {
      try {
        const batch = adminDb.batch();
        for (const docId of invalidDocIds) {
          batch.delete(adminDb.collection('admin_fcm_tokens').doc(docId));
        }
        await batch.commit();
      } catch (cleanupErr) {
        console.warn('FCM invalid token cleanup warning:', cleanupErr);
      }
    }

    return {
      sent: totalSent,
      failed: totalFailed,
      cleanedTokens: invalidDocIds.length,
    };
  } catch (error) {
    console.warn(
      'sendAdminPush failed (non-blocking):',
      error instanceof Error ? error.message : String(error)
    );
    return {
      sent: 0,
      failed: 0,
      cleanedTokens: 0,
      skippedReason: 'push_send_error',
    };
  }
}
