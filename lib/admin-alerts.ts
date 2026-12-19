import {
  isIncomingOrderStatus,
  isUnpaidQrisOrder,
  isUrgentOrderStatus,
  normalizeToStandardStatus,
  type AdminOrderRecord,
} from '@/lib/admin-utils';

export interface OrderAlertTrackerState {
  initialized: boolean;
  seenStatusByCode: Map<string, string>;
}

export interface OrderAlertEvaluation {
  nextState: OrderAlertTrackerState;
  newlyUrgent: AdminOrderRecord[];
  newlyIncoming: AdminOrderRecord[];
}

export function createInitialOrderAlertState(): OrderAlertTrackerState {
  return {
    initialized: false,
    seenStatusByCode: new Map(),
  };
}

/**
 * Pure detector for incoming/urgent order audio & toast alerts.
 * Works identically across Firestore onSnapshot updates AND 10-second API polling fallback.
 *
 * Rules:
 * 1. First hydration load NEVER rings the alarm — it seeds seenStatusByCode.
 * 2. Unpaid QRIS orders (BELUM_BAYAR / UNPAID) are skipped completely until PAID.
 * 3. Subsequent updates trigger `newlyUrgent` if an order newly enters PERLU_CEK_ADMIN or STOK_HABIS_REFUND.
 * 4. Subsequent updates trigger `newlyIncoming` if:
 *    - a brand-new order_code arrives with status PAID, MENUNGGU, or DITERIMA; OR
 *    - a previously seen MENUNGGU order transitions to PAID / DITERIMA.
 */
export function detectNewAlertOrders(
  prevState: OrderAlertTrackerState,
  orders: readonly AdminOrderRecord[]
): OrderAlertEvaluation {
  const nextSeen = new Map<string, string>();
  for (const order of orders) {
    if (isUnpaidQrisOrder(order)) continue;
    nextSeen.set(order.order_code, normalizeToStandardStatus(order.status));
  }

  if (!prevState.initialized) {
    return {
      nextState: {
        initialized: true,
        seenStatusByCode: nextSeen,
      },
      newlyUrgent: [],
      newlyIncoming: [],
    };
  }

  const newlyUrgent: AdminOrderRecord[] = [];
  const newlyIncoming: AdminOrderRecord[] = [];

  for (const order of orders) {
    if (isUnpaidQrisOrder(order)) continue;
    const prevNorm = prevState.seenStatusByCode.get(order.order_code);
    const currNorm = normalizeToStandardStatus(order.status);

    if (isUrgentOrderStatus(order.status)) {
      if (prevNorm !== currNorm) {
        newlyUrgent.push(order);
      }
      continue;
    }

    if (isIncomingOrderStatus(order.status)) {
      const isBrandNew = prevNorm === undefined;
      const justPaidFromPending =
        prevNorm === 'MENUNGGU' && currNorm === 'DITERIMA';
      if (isBrandNew || justPaidFromPending) {
        newlyIncoming.push(order);
      }
    }
  }

  return {
    nextState: {
      initialized: true,
      seenStatusByCode: nextSeen,
    },
    newlyUrgent,
    newlyIncoming,
  };
}
