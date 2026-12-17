import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAdminSupportWhatsAppLink,
  buildGoogleMapsNavigationLink,
  buildPublicTrackingPayload,
  calculateRemainingDistanceKm,
  COURIER_THROTTLE_MS,
  estimateCourierEtaMinutes,
  getTrackingStepIndex,
  isCourierOnTheWay,
  isValidOrderCodeFormat,
  maskCustomerName,
  roundCoordinate,
  shouldEmitLocationUpdate,
  TRACKING_STEPS,
} from '@/lib/tracking';

test('TRACKING_STEPS and getTrackingStepIndex map standardized 6 Chescoffe statuses cleanly', () => {
  assert.equal(TRACKING_STEPS.length, 6);
  assert.equal(getTrackingStepIndex('MENUNGGU'), 0);
  assert.equal(getTrackingStepIndex('MENUNGGU_PEMBAYARAN'), 0);
  assert.equal(getTrackingStepIndex('DITERIMA'), 1);
  assert.equal(getTrackingStepIndex('PESANAN_MASUK'), 1);
  assert.equal(getTrackingStepIndex('DIBUAT'), 2);
  assert.equal(getTrackingStepIndex('LAGI_DIPACK'), 2);
  assert.equal(getTrackingStepIndex('DITERIMA_KURIR'), 3);
  assert.equal(getTrackingStepIndex('KURIR_JALAN'), 4);
  assert.equal(getTrackingStepIndex('DIANTAR_KURIR'), 4);
  assert.equal(getTrackingStepIndex('SELESAI'), 5);
  assert.equal(getTrackingStepIndex('DIBATALKAN'), -2);

  assert.equal(isCourierOnTheWay('KURIR_JALAN'), true);
  assert.equal(isCourierOnTheWay('DIANTAR_KURIR'), true);
  assert.equal(isCourierOnTheWay('DITERIMA_KURIR'), false);
  assert.equal(isCourierOnTheWay('DIBUAT'), false);
});

test('maskCustomerName redacts PII cleanly while preserving recognizable initials', () => {
  assert.equal(maskCustomerName('Budi Santoso'), 'Bu** Sa*****');
  assert.equal(maskCustomerName('Ani'), 'An*');
  assert.equal(maskCustomerName('Al'), 'A*');
  assert.equal(maskCustomerName('A'), '*');
  assert.equal(maskCustomerName('   '), 'Pelanggan');
  assert.equal(maskCustomerName(null), 'Pelanggan');
});

test('roundCoordinate and isValidOrderCodeFormat enforce Anti-OSINT boundaries', () => {
  assert.equal(roundCoordinate(-6.37863549, 5), -6.37864);
  assert.equal(roundCoordinate(106.6335012, 5), 106.6335);

  assert.equal(isValidOrderCodeFormat('CHES-8492A'), true);
  assert.equal(isValidOrderCodeFormat('chs-1234'), true);
  assert.equal(isValidOrderCodeFormat('../admin'), false);
  assert.equal(isValidOrderCodeFormat('INVALID'), false);
  assert.equal(isValidOrderCodeFormat(''), false);
});

test('buildPublicTrackingPayload strictly omits phone, email, and street address PII', () => {
  const payload = buildPublicTrackingPayload({
    order_code: 'CHES-8492A',
    customer_name: 'Budi Santoso',
    status: 'KURIR_JALAN',
    delivery_lat: -6.37863549,
    delivery_lng: 106.6335012,
    distance_km: 1.4,
    subtotal: 28000,
    member_discount_amount: 0,
    delivery_fee: 10000,
    grand_total: 38000,
    items_summary: [
      {
        product_name: 'Aren Signature Latte',
        temperature: 'Ice',
        sugar_level: 'Normal',
        selected_addons: [{ label: 'Oat Milk' }],
        quantity: 1,
        line_total: 28000,
      },
    ],
  });

  assert.equal(payload.masked_customer_name, 'Bu** Sa*****');
  assert.equal(payload.delivery_lat, -6.37864);
  assert.equal(payload.delivery_lng, 106.6335);
  assert.equal('customer_phone' in payload, false);
  assert.equal('customer_email' in payload, false);
  assert.equal('delivery_address' in payload, false);
  assert.equal('customer_name' in payload, false);
});

test('shouldEmitLocationUpdate enforces 4-second throttling while sending first fix immediately', () => {
  assert.equal(COURIER_THROTTLE_MS, 4000);
  assert.equal(shouldEmitLocationUpdate(null, 10000), true);
  assert.equal(shouldEmitLocationUpdate(10000, 11500), false);
  assert.equal(shouldEmitLocationUpdate(10000, 13999), false);
  assert.equal(shouldEmitLocationUpdate(10000, 14000), true);
  assert.equal(shouldEmitLocationUpdate(10000, 18500), true);
});

test('calculateRemainingDistanceKm and estimateCourierEtaMinutes compute realistic delivery estimates', () => {
  const outlet = { lat: -6.378635, lng: 106.633501 };
  const nearbyCustomer = { lat: -6.37, lng: 106.64 };

  const km = calculateRemainingDistanceKm(outlet, nearbyCustomer);
  assert.ok(km > 1.0 && km < 2.5, `Expected ~1.5 km, got ${km}`);

  assert.equal(estimateCourierEtaMinutes(0.05), 1);
  assert.equal(estimateCourierEtaMinutes(2.0), 5);
});

test('navigation and admin WhatsApp support links sanitize properly', () => {
  const nav = buildGoogleMapsNavigationLink(-6.378635, 106.633501);
  assert.equal(
    nav,
    'https://www.google.com/maps/dir/?api=1&destination=-6.378635,106.633501&travelmode=driving'
  );
  assert.equal(buildGoogleMapsNavigationLink(120, 106), null);

  const wa = buildAdminSupportWhatsAppLink('0812-8888-9999', 'CHES-8492A');
  assert.match(wa, /^https:\/\/wa\.me\/6281288889999\?text=/);
  assert.match(decodeURIComponent(wa), /CHES-8492A/);
});
