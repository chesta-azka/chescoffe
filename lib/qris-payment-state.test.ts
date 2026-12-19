import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isOrderQrisPaymentPending,
  isQrisWindowExpired,
  resolveConfirmedQrisStatus,
  resolvePaymentExpiryEpochMs,
} from '@/lib/qris-payment-state';
import {
  computeProfitDashboardMetrics,
  computeTodaySummary,
  isUnpaidQrisOrder,
  type AdminOrderRecord,
} from '@/lib/admin-utils';
import {
  createInitialOrderAlertState,
  detectNewAlertOrders,
} from '@/lib/admin-alerts';

function makeOrder(overrides: Partial<AdminOrderRecord>): AdminOrderRecord {
  const nowMs = Date.now();
  return {
    id: overrides.order_code || 'CHES-1001A',
    order_code: 'CHES-1001A',
    customer_uid: 'user-1',
    customer_name: 'Nadia',
    customer_phone: '628123456789',
    is_member: true,
    fulfillment_type: 'delivery',
    delivery_address: 'Cisauk',
    item_count: 1,
    subtotal: 28000,
    member_discount_rate: 0.1,
    member_discount_amount: 2800,
    delivery_fee: 3000,
    grand_total: 28200,
    status: 'MENUNGGU',
    payment_method: 'qris',
    payment_status: 'PAID',
    items_summary: [],
    created_at_ms: nowMs,
    updated_at_ms: nowMs,
    ...overrides,
  };
}

test('resolveConfirmedQrisStatus maps on-time settlement to MENUNGGU while preserving urgent review states', () => {
  assert.equal(
    resolveConfirmedQrisStatus({ nextStatus: 'DITERIMA', needsAdminReview: false }),
    'MENUNGGU'
  );
  assert.equal(
    resolveConfirmedQrisStatus({ nextStatus: 'PERLU_CEK_ADMIN', needsAdminReview: true }),
    'PERLU_CEK_ADMIN'
  );
  assert.equal(
    resolveConfirmedQrisStatus({ nextStatus: 'STOK_HABIS_REFUND', needsAdminReview: true }),
    'STOK_HABIS_REFUND'
  );
});

test('isOrderQrisPaymentPending and isUnpaidQrisOrder isolate unpaid QRIS orders strictly', () => {
  assert.equal(
    isOrderQrisPaymentPending({ status: 'BELUM_BAYAR', payment_method: 'qris', payment_status: 'UNPAID' }),
    true
  );
  assert.equal(
    isOrderQrisPaymentPending({ status: 'MENUNGGU', payment_method: 'qris', payment_status: 'UNPAID' }),
    true
  );
  assert.equal(
    isOrderQrisPaymentPending({ status: 'MENUNGGU', payment_method: 'cod', payment_status: 'UNPAID' }),
    false
  );
  assert.equal(
    isOrderQrisPaymentPending({ status: 'EXPIRED', payment_method: 'qris', payment_status: 'UNPAID' }),
    false
  );
  assert.equal(
    isOrderQrisPaymentPending({ status: 'MENUNGGU', payment_method: 'qris', payment_status: 'PAID' }),
    false
  );

  assert.equal(
    isUnpaidQrisOrder({ status: 'BELUM_BAYAR', payment_method: 'qris', payment_status: 'UNPAID' }),
    true
  );
  assert.equal(
    isUnpaidQrisOrder({ status: 'MENUNGGU', payment_method: 'qris', payment_status: 'PAID' }),
    false
  );
  assert.equal(
    isUnpaidQrisOrder({ status: 'MENUNGGU', payment_method: 'cod', payment_status: 'UNPAID' }),
    false
  );
});

test('resolvePaymentExpiryEpochMs and isQrisWindowExpired handle ISO timestamps and deadlines accurately', () => {
  const baseMs = 1_750_000_000_000;
  const iso = new Date(baseMs + 900_000).toISOString();
  assert.equal(resolvePaymentExpiryEpochMs(iso, baseMs), baseMs + 900_000);
  assert.equal(resolvePaymentExpiryEpochMs(null, baseMs, 60_000), baseMs + 60_000);

  assert.equal(isQrisWindowExpired(baseMs + 900_000, baseMs + 899_999), false);
  assert.equal(isQrisWindowExpired(baseMs + 900_000, baseMs + 900_000), true);
  assert.equal(isQrisWindowExpired(null, baseMs), false);
});

test('detectNewAlertOrders stays silent for BELUM_BAYAR orders and rings only after QRIS becomes PAID', () => {
  const unpaidQris = makeOrder({
    order_code: 'CHES-7701Q',
    status: 'BELUM_BAYAR',
    payment_method: 'qris',
    payment_status: 'UNPAID',
  });
  const paidCod = makeOrder({
    order_code: 'CHES-7702C',
    status: 'MENUNGGU',
    payment_method: 'cod',
    payment_status: 'UNPAID',
  });

  // Initial hydration sees COD order but ignores unpaid QRIS
  const initEval = detectNewAlertOrders(createInitialOrderAlertState(), [paidCod, unpaidQris]);
  assert.equal(initEval.newlyIncoming.length, 0);
  assert.equal(initEval.nextState.seenStatusByCode.has('CHES-7701Q'), false);

  // Subsequent poll while QRIS is still BELUM_BAYAR -> still silent
  const stillUnpaidEval = detectNewAlertOrders(initEval.nextState, [paidCod, unpaidQris]);
  assert.equal(stillUnpaidEval.newlyIncoming.length, 0);

  // QRIS webhook confirms PAID -> status becomes MENUNGGU + PAID -> alarm triggers once!
  const confirmedQris = makeOrder({
    order_code: 'CHES-7701Q',
    status: 'MENUNGGU',
    payment_method: 'qris',
    payment_status: 'PAID',
  });
  const paidEval = detectNewAlertOrders(stillUnpaidEval.nextState, [paidCod, confirmedQris]);
  assert.equal(paidEval.newlyIncoming.length, 1);
  assert.equal(paidEval.newlyIncoming[0].order_code, 'CHES-7701Q');
});

test('computeTodaySummary and computeProfitDashboardMetrics exclude unpaid BELUM_BAYAR QRIS revenue', () => {
  const now = new Date(2026, 11, 18, 12, 0, 0);
  const createdMs = new Date(2026, 11, 18, 10, 0, 0).getTime();

  const unpaid = makeOrder({
    order_code: 'CHES-UNPD1',
    status: 'BELUM_BAYAR',
    payment_method: 'qris',
    payment_status: 'UNPAID',
    grand_total: 120000,
    created_at_ms: createdMs,
  });
  const paid = makeOrder({
    order_code: 'CHES-PAID1',
    status: 'DITERIMA',
    payment_method: 'qris',
    payment_status: 'PAID',
    subtotal: 40000,
    grand_total: 40000,
    created_at_ms: createdMs,
  });

  const summary = computeTodaySummary([unpaid, paid], now);
  assert.equal(summary.totalIncomingOrders, 1);
  assert.equal(summary.totalRevenueToday, 40000);

  const profit = computeProfitDashboardMetrics([unpaid, paid], 'today', now);
  assert.equal(profit.orderCount, 1);
  assert.equal(profit.totalRevenue, 40000);
});
