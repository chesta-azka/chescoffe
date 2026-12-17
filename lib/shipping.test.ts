import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateHaversineDistanceKm,
  calculateShippingCost,
  estimateRoadDistanceFallbackKm,
  formatDistanceKm,
  generateChescoffeOrderCode,
  isValidIndonesianWhatsApp,
  OUTLET_LAT,
  OUTLET_LNG,
} from './shipping';

test('calculateShippingCost enforces flat Rp 3.000 for <= 1.0 km (Zona Dalam)', () => {
  const zero = calculateShippingCost(0);
  assert.equal(zero.inRange, true);
  assert.equal(zero.shippingFee, 3000);

  const half = calculateShippingCost(0.65);
  assert.equal(half.inRange, true);
  assert.equal(half.shippingFee, 3000);

  const boundary = calculateShippingCost(1.0);
  assert.equal(boundary.inRange, true);
  assert.equal(boundary.shippingFee, 3000);
});

test('calculateShippingCost rounds up to nearest km * Rp 5.000 between 1.0 and 15.0 km', () => {
  const justOver = calculateShippingCost(1.01);
  assert.equal(justOver.inRange, true);
  assert.equal(justOver.billableKm, 2);
  assert.equal(justOver.shippingFee, 10000);

  const example = calculateShippingCost(2.3);
  assert.equal(example.inRange, true);
  assert.equal(example.billableKm, 3);
  assert.equal(example.shippingFee, 15000);

  const maxEdge = calculateShippingCost(15.0);
  assert.equal(maxEdge.inRange, true);
  assert.equal(maxEdge.billableKm, 15);
  assert.equal(maxEdge.shippingFee, 75000);
});

test('calculateShippingCost marks > 15.0 km as out of delivery range', () => {
  const out = calculateShippingCost(15.1);
  assert.equal(out.inRange, false);
  assert.equal(out.shippingFee, 0);
  assert.ok(out.outOfRangeMessage && out.outOfRangeMessage.includes('15 km'));
});

test('Haversine distance and 1.3x road fallback compute sensible distances from outlet', () => {
  const same = calculateHaversineDistanceKm(
    { lat: OUTLET_LAT, lng: OUTLET_LNG },
    { lat: OUTLET_LAT, lng: OUTLET_LNG }
  );
  assert.equal(same, 0);

  // Roughly ~2.2 km north of outlet
  const nearbyRoad = estimateRoadDistanceFallbackKm({
    lat: OUTLET_LAT + 0.015,
    lng: OUTLET_LNG,
  });
  assert.ok(nearbyRoad > 1.8 && nearbyRoad < 2.6);
});

test('isValidIndonesianWhatsApp validates 08... and 628... numbers only', () => {
  assert.equal(isValidIndonesianWhatsApp('081234567890'), true);
  assert.equal(isValidIndonesianWhatsApp('6281234567890'), true);
  assert.equal(isValidIndonesianWhatsApp('0812-3456-7890'), true);
  assert.equal(isValidIndonesianWhatsApp('+62 812 3456 7890'), true);
  assert.equal(isValidIndonesianWhatsApp('12345'), false);
  assert.equal(isValidIndonesianWhatsApp('02187654321'), false);
  assert.equal(isValidIndonesianWhatsApp('08123'), false);
});

test('formatDistanceKm and generateChescoffeOrderCode match required format', () => {
  assert.equal(formatDistanceKm(2.36), '2.4 km');
  const code = generateChescoffeOrderCode();
  assert.match(code, /^CHES-\d{4}[A-Z]$/);
});
