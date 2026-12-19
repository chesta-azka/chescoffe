import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeBusyHoursHistogram,
  computeDailyClosingSummary,
} from './profit-closing';
import type { AdminOrderRecord } from './admin-utils';

function makeProfitOrder(
  overrides: Partial<AdminOrderRecord> & Pick<AdminOrderRecord, 'id' | 'status'>
): AdminOrderRecord {
  return {
    order_code: overrides.id,
    customer_uid: 'u1',
    customer_name: 'Nadia',
    customer_phone: '08123456789',
    is_member: true,
    fulfillment_type: 'delivery',
    delivery_address: 'Jl. Mawar',
    item_count: 1,
    subtotal: 25000,
    member_discount_rate: 0,
    member_discount_amount: 0,
    delivery_fee: 5000,
    grand_total: 30000,
    totalHpp: 10000,
    estimatedProfit: 20000,
    payment_method: 'qris',
    items_summary: [
      {
        product_id: 'matcha',
        product_name: 'Uji Matcha',
        temperature: 'Ice',
        sugar_level: 'Normal Sugar',
        quantity: 2,
        unit_price: 20000,
        line_total: 40000,
      },
    ],
    created_at_ms: new Date(2026, 11, 18, 12, 30, 0).getTime(),
    updated_at_ms: new Date(2026, 11, 18, 12, 35, 0).getTime(),
    ...overrides,
  };
}

test('computeDailyClosingSummary aggregates today omzet, net profit, courier tip, and best seller', () => {
  const now = new Date(2026, 11, 18, 18, 0, 0);
  const orders: AdminOrderRecord[] = [
    makeProfitOrder({
      id: 'CC-1',
      status: 'SELESAI',
      grand_total: 40000,
      estimatedProfit: 22000,
      courier_tip: 5000,
      created_at_ms: new Date(2026, 11, 18, 9, 15, 0).getTime(),
    }),
    makeProfitOrder({
      id: 'CC-2',
      status: 'DITERIMA',
      grand_total: 25000,
      estimatedProfit: 13000,
      items_summary: [
        {
          product_id: 'aren',
          product_name: 'Aren Latte',
          temperature: 'Ice',
          sugar_level: 'Normal Sugar',
          quantity: 1,
          unit_price: 25000,
          line_total: 25000,
        },
      ],
      created_at_ms: new Date(2026, 11, 18, 13, 0, 0).getTime(),
    }),
    makeProfitOrder({
      id: 'CC-UNPAID',
      status: 'BELUM_BAYAR',
      grand_total: 99000,
      created_at_ms: new Date(2026, 11, 18, 14, 0, 0).getTime(),
    }),
    makeProfitOrder({
      id: 'CC-YESTERDAY',
      status: 'SELESAI',
      grand_total: 70000,
      created_at_ms: new Date(2026, 11, 17, 15, 0, 0).getTime(),
    }),
  ];

  const summary = computeDailyClosingSummary(orders, now);
  assert.equal(summary.settledOrderCountToday, 2);
  assert.equal(summary.totalOmzetToday, 65000);
  assert.equal(summary.netProfitToday, 35000);
  assert.equal(summary.totalCourierTipToday, 5000);
  assert.deepEqual(summary.bestSellingMenuToday, {
    name: 'Uji Matcha',
    quantity: 2,
  });
});

test('computeBusyHoursHistogram buckets completed orders into 08-11, 11-14, 14-17, 17-21', () => {
  const orders: AdminOrderRecord[] = [
    makeProfitOrder({
      id: 'A',
      status: 'SELESAI',
      created_at_ms: new Date(2026, 11, 18, 9, 0, 0).getTime(),
    }),
    makeProfitOrder({
      id: 'B',
      status: 'SELESAI',
      created_at_ms: new Date(2026, 11, 18, 11, 45, 0).getTime(),
    }),
    makeProfitOrder({
      id: 'C',
      status: 'SELESAI',
      created_at_ms: new Date(2026, 11, 18, 13, 59, 0).getTime(),
    }),
    makeProfitOrder({
      id: 'D',
      status: 'SELESAI',
      created_at_ms: new Date(2026, 11, 18, 18, 10, 0).getTime(),
    }),
    makeProfitOrder({
      id: 'E-IGNORED',
      status: 'DIBUAT',
      created_at_ms: new Date(2026, 11, 18, 15, 0, 0).getTime(),
    }),
  ];

  const histogram = computeBusyHoursHistogram(orders);
  assert.deepEqual(
    histogram.map((b) => ({ id: b.id, orderCount: b.orderCount })),
    [
      { id: '08-11', orderCount: 1 },
      { id: '11-14', orderCount: 2 },
      { id: '14-17', orderCount: 0 },
      { id: '17-21', orderCount: 1 },
    ]
  );
  assert.equal(histogram[1].percentage, 100);
  assert.equal(histogram[2].percentage, 0);
});
