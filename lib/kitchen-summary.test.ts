import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildKitchenSummary,
  buildReplaceRefundWhatsAppUrl,
  isKitchenPrepStatus,
} from './kitchen-summary';
import type { AdminOrderRecord } from './admin-utils';

function makeOrder(
  overrides: Partial<AdminOrderRecord> & Pick<AdminOrderRecord, 'id' | 'status'>
): AdminOrderRecord {
  return {
    order_code: overrides.id,
    customer_uid: 'guest',
    customer_name: 'Budi',
    customer_phone: '08123456789',
    is_member: false,
    fulfillment_type: 'pickup',
    delivery_address: '',
    item_count: 1,
    subtotal: 20000,
    member_discount_rate: 0,
    member_discount_amount: 0,
    delivery_fee: 0,
    grand_total: 20000,
    payment_method: 'qris',
    items_summary: [],
    created_at_ms: Date.now(),
    updated_at_ms: Date.now(),
    ...overrides,
  };
}

test('isKitchenPrepStatus only matches MENUNGGU, DITERIMA, and DIBUAT', () => {
  assert.equal(isKitchenPrepStatus('MENUNGGU'), true);
  assert.equal(isKitchenPrepStatus('DITERIMA'), true);
  assert.equal(isKitchenPrepStatus('PAID'), true);
  assert.equal(isKitchenPrepStatus('DIBUAT'), true);
  assert.equal(isKitchenPrepStatus('SIAP_ANTAR'), false);
  assert.equal(isKitchenPrepStatus('KURIR_JALAN'), false);
  assert.equal(isKitchenPrepStatus('SELESAI'), false);
  assert.equal(isKitchenPrepStatus('BELUM_BAYAR'), false);
});

test('buildKitchenSummary aggregates matching drinks and modifiers', () => {
  const orders: AdminOrderRecord[] = [
    makeOrder({
      id: 'CC-1',
      status: 'DITERIMA',
      items_summary: [
        {
          product_id: 'matcha',
          product_name: 'Uji Matcha',
          temperature: 'Ice',
          sugar_level: 'Less Sugar',
          quantity: 1,
          unit_price: 22000,
          line_total: 22000,
        },
        {
          product_id: 'aren',
          product_name: 'Aren Latte',
          temperature: 'Ice',
          sugar_level: 'Normal Sugar',
          selected_addons: [{ id: 'oat', label: 'Oat Milk', price_delta: 6000 }],
          quantity: 1,
          unit_price: 24000,
          line_total: 24000,
        },
      ],
    }),
    makeOrder({
      id: 'CC-2',
      status: 'DIBUAT',
      items_summary: [
        {
          product_id: 'matcha',
          product_name: 'Uji Matcha',
          temperature: 'Ice',
          sugar_level: 'Less Sugar',
          quantity: 1,
          unit_price: 22000,
          line_total: 22000,
        },
      ],
    }),
    makeOrder({
      id: 'CC-3',
      status: 'SELESAI',
      items_summary: [
        {
          product_id: 'latte',
          product_name: 'Kopi Susu',
          temperature: 'Ice',
          sugar_level: 'Normal Sugar',
          quantity: 5,
          unit_price: 18000,
          line_total: 90000,
        },
      ],
    }),
  ];

  const summary = buildKitchenSummary(orders);
  assert.equal(summary.activeOrderCount, 2);
  assert.equal(summary.totalCupCount, 3);
  assert.equal(summary.entries[0]?.label, 'Uji Matcha (Less Sugar)');
  assert.equal(summary.entries[0]?.quantity, 2);
  assert.equal(summary.entries[1]?.label, 'Aren Latte (Oat Milk)');
  assert.equal(summary.entries[1]?.quantity, 1);
  assert.match(summary.formattedText, /2x Uji Matcha \(Less Sugar\)/);
});

test('buildReplaceRefundWhatsAppUrl encodes phone 62, order code, and items without emojis', () => {
  const url = buildReplaceRefundWhatsAppUrl('081234567890', 'CC-9988', 'Sinta', [
    'Uji Matcha',
  ]);
  assert.ok(url.startsWith('https://wa.me/6281234567890?text='));
  const decoded = decodeURIComponent(url.split('?text=')[1] ?? '');
  assert.match(decoded, /CC-9988/);
  assert.match(decoded, /Uji Matcha/);
  assert.match(decoded, /refund penuh/i);
});
