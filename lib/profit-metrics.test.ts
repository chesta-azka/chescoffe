import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeProfitDashboardMetrics,
  isUrgentOrderStatus,
  type AdminOrderRecord,
} from './admin-utils';

function makeOrder(overrides: Partial<AdminOrderRecord>): AdminOrderRecord {
  return {
    id: 'CHES-1001A',
    order_code: 'CHES-1001A',
    customer_uid: 'u1',
    customer_name: 'Budi',
    customer_phone: '628123456789',
    is_member: true,
    fulfillment_type: 'delivery',
    delivery_address: 'Jl. Melati 1',
    item_count: 2,
    subtotal: 50000,
    member_discount_rate: 0.1,
    member_discount_amount: 5000,
    delivery_fee: 0,
    grand_total: 45000,
    totalHpp: 20000,
    totalSubsidy: 8000,
    estimatedProfit: 22000,
    status: 'SELESAI',
    payment_method: 'qris',
    items_summary: [],
    created_at_ms: new Date('2026-05-10T10:00:00Z').getTime(),
    updated_at_ms: new Date('2026-05-10T10:30:00Z').getTime(),
    ...overrides,
  };
}

test('computeProfitDashboardMetrics filters by period and excludes unpaid/cancelled orders', () => {
  const now = new Date('2026-05-10T15:00:00Z');
  const orders: AdminOrderRecord[] = [
    makeOrder({
      id: 'CHES-TODAY1',
      order_code: 'CHES-TODAY1',
      status: 'SELESAI',
      grand_total: 50000,
      totalHpp: 20000,
      totalSubsidy: 5000,
      estimatedProfit: 27000,
      created_at_ms: new Date('2026-05-10T11:00:00Z').getTime(),
    }),
    makeOrder({
      id: 'CHES-EXPIRED',
      order_code: 'CHES-EXPIRED',
      status: 'EXPIRED',
      grand_total: 90000,
      totalHpp: 30000,
      totalSubsidy: 0,
      estimatedProfit: 60000,
      created_at_ms: new Date('2026-05-10T12:00:00Z').getTime(),
    }),
    makeOrder({
      id: 'CHES-5D',
      order_code: 'CHES-5D',
      status: 'DITERIMA',
      grand_total: 80000,
      totalHpp: 32000,
      totalSubsidy: 3000,
      estimatedProfit: 45000,
      created_at_ms: new Date('2026-05-06T09:00:00Z').getTime(),
    }),
    makeOrder({
      id: 'CHES-20D',
      order_code: 'CHES-20D',
      status: 'SELESAI',
      grand_total: 100000,
      totalHpp: 40000,
      totalSubsidy: 5000,
      estimatedProfit: 55000,
      created_at_ms: new Date('2026-04-22T09:00:00Z').getTime(),
    }),
  ];

  const today = computeProfitDashboardMetrics(orders, 'today', now);
  assert.equal(today.orderCount, 1);
  assert.equal(today.totalRevenue, 50000);
  assert.equal(today.totalCostAndSubsidy, 25000);
  assert.equal(today.estimatedNetProfit, 27000);

  const sevenDays = computeProfitDashboardMetrics(orders, '7d', now);
  assert.equal(sevenDays.orderCount, 2);
  assert.equal(sevenDays.totalRevenue, 130000);
  assert.equal(sevenDays.estimatedNetProfit, 72000);

  const thirtyDays = computeProfitDashboardMetrics(orders, '30d', now);
  assert.equal(thirtyDays.orderCount, 3);
  assert.equal(thirtyDays.totalRevenue, 230000);
  assert.equal(thirtyDays.estimatedNetProfit, 127000);
});

test('isUrgentOrderStatus flags PERLU_CEK_ADMIN and STOK_HABIS_REFUND only', () => {
  assert.equal(isUrgentOrderStatus('PERLU_CEK_ADMIN'), true);
  assert.equal(isUrgentOrderStatus('STOK_HABIS_REFUND'), true);
  assert.equal(isUrgentOrderStatus('MENUNGGU'), false);
  assert.equal(isUrgentOrderStatus('SELESAI'), false);
});
