import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createInitialOrderAlertState,
  detectNewAlertOrders,
} from './admin-alerts';
import type { AdminOrderRecord } from './admin-utils';
import type { OrderStatus } from '../types';

function makeOrder(
  orderCode: string,
  status: OrderStatus,
  createdMs = 1700000000000
): AdminOrderRecord {
  return {
    id: orderCode,
    order_code: orderCode,
    customer_uid: 'guest',
    customer_name: 'Budi Santoso',
    customer_phone: '6281234567890',
    is_member: false,
    fulfillment_type: 'delivery',
    delivery_address: 'Jl. Melati No. 12',
    item_count: 1,
    subtotal: 25000,
    member_discount_rate: 0,
    member_discount_amount: 0,
    delivery_fee: 0,
    grand_total: 25000,
    status,
    payment_method: 'qris',
    items_summary: [],
    created_at_ms: createdMs,
    updated_at_ms: createdMs,
  };
}

test('initial hydration never triggers sound alarm', () => {
  const initial = createInitialOrderAlertState();
  const res = detectNewAlertOrders(initial, [
    makeOrder('CHES-1001', 'MENUNGGU'),
    makeOrder('CHES-1002', 'PAID'),
    makeOrder('CHES-1003', 'PERLU_CEK_ADMIN'),
  ]);

  assert.equal(res.nextState.initialized, true);
  assert.equal(res.newlyIncoming.length, 0);
  assert.equal(res.newlyUrgent.length, 0);
});

test('brand-new PAID or MENUNGGU order triggers incoming alert once and does not duplicate on next poll', () => {
  const step1 = detectNewAlertOrders(createInitialOrderAlertState(), [
    makeOrder('CHES-1001', 'DIBUAT'),
  ]);

  // New PAID order arrives via onSnapshot or 10s polling
  const step2 = detectNewAlertOrders(step1.nextState, [
    makeOrder('CHES-1002', 'PAID'),
    makeOrder('CHES-1001', 'DIBUAT'),
  ]);
  assert.equal(step2.newlyIncoming.length, 1);
  assert.equal(step2.newlyIncoming[0].order_code, 'CHES-1002');
  assert.equal(step2.newlyUrgent.length, 0);

  // Repeating identical poll does not re-trigger chime
  const step3 = detectNewAlertOrders(step2.nextState, [
    makeOrder('CHES-1002', 'PAID'),
    makeOrder('CHES-1001', 'DIBUAT'),
  ]);
  assert.equal(step3.newlyIncoming.length, 0);
  assert.equal(step3.newlyUrgent.length, 0);
});

test('existing MENUNGGU QRIS order transitioning to PAID/DITERIMA triggers incoming chime', () => {
  const step1 = detectNewAlertOrders(createInitialOrderAlertState(), [
    makeOrder('CHES-2001', 'MENUNGGU'),
  ]);

  const step2 = detectNewAlertOrders(step1.nextState, [
    makeOrder('CHES-2001', 'DITERIMA'),
  ]);
  assert.equal(step2.newlyIncoming.length, 1);
  assert.equal(step2.newlyIncoming[0].order_code, 'CHES-2001');
});

test('completed or cancelled orders never trigger incoming chime', () => {
  const step1 = detectNewAlertOrders(createInitialOrderAlertState(), []);
  const step2 = detectNewAlertOrders(step1.nextState, [
    makeOrder('CHES-3001', 'SELESAI'),
    makeOrder('CHES-3002', 'DIBATALKAN'),
    makeOrder('CHES-3003', 'EXPIRED'),
  ]);
  assert.equal(step2.newlyIncoming.length, 0);
  assert.equal(step2.newlyUrgent.length, 0);
});

test('newly urgent order triggers urgent alarm separately from normal chime', () => {
  const step1 = detectNewAlertOrders(createInitialOrderAlertState(), [
    makeOrder('CHES-4001', 'MENUNGGU'),
  ]);
  const step2 = detectNewAlertOrders(step1.nextState, [
    makeOrder('CHES-4001', 'PERLU_CEK_ADMIN'),
  ]);
  assert.equal(step2.newlyUrgent.length, 1);
  assert.equal(step2.newlyUrgent[0].order_code, 'CHES-4001');
  assert.equal(step2.newlyIncoming.length, 0);
});
