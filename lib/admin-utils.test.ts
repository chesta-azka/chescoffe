import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ADMIN_EMAIL,
  isEmailInAdminList,
  parseAdminEmailList,
} from '@/lib/auth/admin-config';
import {
  buildGoogleMapsLink,
  buildWhatsAppOrderLink,
  computeTodaySummary,
  getNextOrderStatusAction,
  isSafeImageUrl,
  slugifyProductName,
  sortOrdersForAdmin,
  type AdminOrderRecord,
} from '@/lib/admin-utils';

test('parseAdminEmailList and isEmailInAdminList default to chestacoffe@gmail.com case-insensitively', () => {
  const defaults = parseAdminEmailList('');
  assert.deepEqual(defaults, [DEFAULT_ADMIN_EMAIL]);
  assert.equal(isEmailInAdminList('ChestaCoffe@Gmail.com', defaults), true);
  assert.equal(isEmailInAdminList('guest@gmail.com', defaults), false);
  assert.equal(isEmailInAdminList(null, defaults), false);

  const custom = parseAdminEmailList('chestacoffe@gmail.com, owner@chescoffe.id');
  assert.equal(isEmailInAdminList('owner@chescoffe.id', custom), true);
});

test('sortOrdersForAdmin prioritizes PESANAN_MASUK at the top followed by active orders', () => {
  const base: Omit<AdminOrderRecord, 'id' | 'order_code' | 'status' | 'created_at_ms'> = {
    customer_uid: 'guest',
    customer_name: 'Rani',
    customer_phone: '628123456789',
    is_member: false,
    fulfillment_type: 'delivery',
    delivery_address: 'Cisauk',
    item_count: 1,
    subtotal: 28000,
    member_discount_rate: 0,
    member_discount_amount: 0,
    delivery_fee: 3000,
    grand_total: 31000,
    payment_method: 'qris',
    items_summary: [],
    updated_at_ms: 1000,
  };

  const sorted = sortOrdersForAdmin([
    { ...base, id: '1', order_code: 'CHES-1001A', status: 'SELESAI', created_at_ms: 5000 },
    { ...base, id: '2', order_code: 'CHES-1002B', status: 'LAGI_DIPACK', created_at_ms: 4000 },
    { ...base, id: '3', order_code: 'CHES-1003C', status: 'PESANAN_MASUK', created_at_ms: 3000 },
    { ...base, id: '4', order_code: 'CHES-1004D', status: 'PESANAN_MASUK', created_at_ms: 6000 },
  ]);

  assert.deepEqual(
    sorted.map((o) => o.order_code),
    ['CHES-1004D', 'CHES-1003C', 'CHES-1002B', 'CHES-1001A']
  );
});

test('computeTodaySummary counts paid orders and revenue for today and active courier deliveries', () => {
  const now = new Date(2026, 11, 16, 14, 0, 0);
  const todayMorning = new Date(2026, 11, 16, 9, 30, 0).getTime();
  const yesterday = new Date(2026, 11, 15, 18, 0, 0).getTime();

  const makeOrder = (
    status: AdminOrderRecord['status'],
    grandTotal: number,
    createdMs: number
  ): AdminOrderRecord => ({
    id: `${status}-${createdMs}`,
    order_code: 'CHES-9999Z',
    customer_uid: 'u1',
    customer_name: 'Budi',
    customer_phone: '6281234567890',
    is_member: true,
    fulfillment_type: 'delivery',
    delivery_address: 'Cisauk',
    item_count: 1,
    subtotal: grandTotal,
    member_discount_rate: 0.1,
    member_discount_amount: 0,
    delivery_fee: 3000,
    grand_total: grandTotal,
    status,
    payment_method: 'qris',
    items_summary: [],
    created_at_ms: createdMs,
    updated_at_ms: createdMs,
  });

  const summary = computeTodaySummary(
    [
      makeOrder('PESANAN_MASUK', 45000, todayMorning),
      makeOrder('DIANTAR_KURIR', 55000, todayMorning),
      makeOrder('MENUNGGU_PEMBAYARAN', 90000, todayMorning),
      makeOrder('DIBATALKAN', 30000, todayMorning),
      makeOrder('SELESAI', 100000, yesterday),
    ],
    now
  );

  assert.equal(summary.totalIncomingOrders, 2);
  assert.equal(summary.totalRevenueToday, 100000);
  assert.equal(summary.onDeliveryCount, 1);
  assert.equal(summary.pendingPackCount, 1);
});

test('buildWhatsAppOrderLink, buildGoogleMapsLink, isSafeImageUrl, and slugifyProductName sanitize properly', () => {
  const wa = buildWhatsAppOrderLink('0812-3456-7890', 'CHES-8492A', 'Sinta', 'LAGI_DIPACK');
  assert.match(wa, /^https:\/\/wa\.me\/6281234567890\?text=/);
  assert.match(decodeURIComponent(wa), /CHES-8492A/);

  assert.equal(
    buildGoogleMapsLink(-6.378635, 106.633501),
    'https://www.google.com/maps?q=-6.378635,106.633501'
  );
  assert.equal(buildGoogleMapsLink(999, 106), null);

  assert.equal(isSafeImageUrl('https://res.cloudinary.com/demo/image/upload/latte.jpg'), true);
  assert.equal(isSafeImageUrl('/images/coffee-aren-latte.jpg'), true);
  assert.equal(isSafeImageUrl('javascript:alert(1)'), false);
  assert.equal(isSafeImageUrl('data:image/svg+xml;base64,abc'), false);
  assert.equal(isSafeImageUrl('http://insecure.example.com/a.jpg'), false);

  assert.equal(slugifyProductName('Es Kopi Susu Aren 1L!'), 'es-kopi-susu-aren-1l');
});

test('getNextOrderStatusAction advances orders sequentially through standardized delivery & pickup statuses', () => {
  assert.equal(getNextOrderStatusAction('MENUNGGU')?.nextStatus, 'DIBUAT');
  assert.equal(getNextOrderStatusAction('DITERIMA')?.nextStatus, 'DIBUAT');
  assert.equal(getNextOrderStatusAction('DIBUAT', 'delivery')?.nextStatus, 'SIAP_ANTAR');
  assert.equal(getNextOrderStatusAction('DIBUAT', 'pickup')?.nextStatus, 'SIAP_DIAMBIL');
  assert.equal(getNextOrderStatusAction('SIAP_ANTAR')?.nextStatus, 'KURIR_JALAN');
  assert.equal(getNextOrderStatusAction('SIAP_DIAMBIL')?.nextStatus, 'SELESAI');
  assert.equal(getNextOrderStatusAction('KURIR_JALAN')?.nextStatus, 'SELESAI');
  assert.equal(getNextOrderStatusAction('SELESAI'), null);
});

