import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateFreeShippingProgress,
  FREE_SHIPPING_THRESHOLD,
  normalizeIceLevel,
  normalizeSugarLevel,
  PAID_ADDONS,
  resolveServerAddons,
} from './addons';

test('resolveServerAddons calculates authoritative prices and ignores forged/unknown payloads', () => {
  const result = resolveServerAddons([
    'extra_shot',
    'oat_milk',
    'cheese_foam',
    'unknown_hack',
    { id: 'extra_shot', price_delta: 0 }, // duplicate + forged zero price
  ]);

  assert.equal(result.addons.length, 3);
  assert.equal(result.totalDelta, 4000 + 5000 + 4000);
  assert.deepEqual(
    result.addons.map((a) => a.id),
    ['extra_shot', 'oat_milk', 'cheese_foam']
  );
});

test('resolveServerAddons supports legacy addon ID aliases cleanly', () => {
  const result = resolveServerAddons(['extra-espresso', 'oat-milk']);
  assert.equal(result.addons.length, 2);
  assert.equal(result.totalDelta, 9000);
  assert.deepEqual(
    result.addons.map((a) => a.id),
    ['extra_shot', 'oat_milk']
  );
});

test('PAID_ADDONS contains exact 3 official paid add-ons with canonical pricing', () => {
  assert.equal(PAID_ADDONS.length, 3);
  assert.deepEqual(
    PAID_ADDONS.map((a) => [a.id, a.price_delta]),
    [
      ['extra_shot', 4000],
      ['oat_milk', 5000],
      ['cheese_foam', 4000],
    ]
  );
});

test('normalizeSugarLevel and normalizeIceLevel validate options and limit ice to iced Cup drinks', () => {
  assert.equal(normalizeSugarLevel('Normal'), 'Normal Sugar');
  assert.equal(normalizeSugarLevel('Less Sugar'), 'Less Sugar');
  assert.equal(normalizeSugarLevel('No Sugar'), 'No Sugar');
  assert.equal(normalizeSugarLevel('injected<script>'), 'Normal Sugar');

  assert.equal(normalizeIceLevel('Pisah Es', 'cup', 'Ice'), 'Pisah Es');
  assert.equal(normalizeIceLevel('Less Ice', 'cup', 'Ice'), 'Less Ice');
  assert.equal(normalizeIceLevel('No Ice', 'cup', 'Ice'), 'No Ice');
  assert.equal(normalizeIceLevel('Normal', 'cup', 'Ice'), 'Normal Ice');
  assert.equal(normalizeIceLevel('Normal Ice', 'cup', 'Hot'), undefined);
  assert.equal(normalizeIceLevel('Pisah Es', '1liter', 'Ice'), undefined);
});

test('calculateFreeShippingProgress tracks remaining amount and unlocks at Rp 35.000', () => {
  assert.equal(FREE_SHIPPING_THRESHOLD, 35000);

  const below = calculateFreeShippingProgress(21000);
  assert.equal(below.unlocked, false);
  assert.equal(below.remaining, 14000);
  assert.equal(below.percent, 60);

  const exact = calculateFreeShippingProgress(35000);
  assert.equal(exact.unlocked, true);
  assert.equal(exact.remaining, 0);
  assert.equal(exact.percent, 100);

  const above = calculateFreeShippingProgress(52000);
  assert.equal(above.unlocked, true);
  assert.equal(above.remaining, 0);
  assert.equal(above.percent, 100);
});
