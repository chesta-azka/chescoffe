import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeTextInput } from './security';
import { calculateShippingCost } from './shipping';

test('sanitizeTextInput removes script tags, HTML tags, event handlers, and control chars', () => {
  assert.equal(
    sanitizeTextInput('  <script>alert(1)</script>Budi Santoso  ', 100),
    'Budi Santoso'
  );
  assert.equal(
    sanitizeTextInput('<img src=x onerror=alert(1)>Jl. Cisauk No. 12, RT 02/RW 01', 240),
    'Jl. Cisauk No. 12, RT 02/RW 01'
  );
  assert.equal(
    sanitizeTextInput('javascript:alert(1) Pagar hijau depan masjid', 180),
    'alert(1) Pagar hijau depan masjid'
  );
  assert.equal(
    sanitizeTextInput('Es sedikit\u0000\u0007, pisahkan gula', 140),
    'Es sedikit , pisahkan gula'
  );
});

test('sanitizeTextInput handles non-strings and enforces maxLength', () => {
  assert.equal(sanitizeTextInput(null, 100), '');
  assert.equal(sanitizeTextInput(12345, 100), '');
  assert.equal(sanitizeTextInput('abcdef', 4), 'abcd');
});

test('calculateShippingCost applies authoritative feeConfig overrides cleanly', () => {
  const inner = calculateShippingCost(0.8, {
    innerZoneFlatFee: 4000,
    perKmFee: 6000,
    maxDeliveryKm: 10,
  });
  assert.equal(inner.inRange, true);
  assert.equal(inner.shippingFee, 4000);

  const outer = calculateShippingCost(2.4, {
    innerZoneFlatFee: 4000,
    perKmFee: 6000,
    maxDeliveryKm: 10,
  });
  assert.equal(outer.inRange, true);
  assert.equal(outer.shippingFee, 18000);

  const tooFar = calculateShippingCost(11.0, {
    maxDeliveryKm: 10,
  });
  assert.equal(tooFar.inRange, false);
  assert.equal(tooFar.shippingFee, 0);
});
