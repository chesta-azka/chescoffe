import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateDeliveryRules,
  roundToNearest500,
} from '@/lib/deliveryRules';

test('roundToNearest500 rounds to nearest Rp 500 cleanly', () => {
  assert.equal(roundToNearest500(0), 0);
  assert.equal(roundToNearest500(1900), 2000);
  assert.equal(roundToNearest500(3800), 4000);
  assert.equal(roundToNearest500(5700), 5500);
  assert.equal(roundToNearest500(7600), 7500);
});

test('Zone 1 (0-4 km) grants free shipping when subtotal >= Rp 35.000 else flat Rp 3.000', () => {
  const belowMin = evaluateDeliveryRules({
    fulfillmentType: 'delivery',
    distanceKm: 2.5,
    subtotal: 28000,
    items: [{ variant_id: 'cup', category: 'Coffee' }],
  });
  assert.equal(belowMin.zone, 'ZONE_1');
  assert.equal(belowMin.canCheckout, true);
  assert.equal(belowMin.shippingFee, 3000);
  assert.equal(belowMin.freeShippingThresholdSubsidy, 0);
  assert.equal(belowMin.separateIceEligible, false);

  const freeZone1 = evaluateDeliveryRules({
    fulfillmentType: 'delivery',
    distanceKm: 4.0,
    subtotal: 35000,
    items: [{ variant_id: 'cup', category: 'Coffee' }],
  });
  assert.equal(freeZone1.zone, 'ZONE_1');
  assert.equal(freeZone1.canCheckout, true);
  assert.equal(freeZone1.shippingFee, 0);
  assert.equal(freeZone1.freeShippingThresholdSubsidy, 3000);
});

test('Zone 1 (4.1-8 km) calculates Rp 1.900/km rounded to Rp 500 and enables separateIceEligible > 5 km with Cup items', () => {
  const dist65 = evaluateDeliveryRules({
    fulfillmentType: 'delivery',
    distanceKm: 6.5,
    subtotal: 40000,
    items: [{ variant_id: 'cup', category: 'Coffee' }],
  });
  assert.equal(dist65.zone, 'ZONE_1');
  assert.equal(dist65.canCheckout, true);
  // ceil(6.5 - 4) = 3 * 1900 = 5700 -> nearest 500 = 5500
  assert.equal(dist65.shippingFee, 5500);
  assert.equal(dist65.separateIceEligible, true);

  const bottleOnly = evaluateDeliveryRules({
    fulfillmentType: 'delivery',
    distanceKm: 6.5,
    subtotal: 40000,
    items: [{ variant_id: '250ml', category: 'Coffee' }],
  });
  assert.equal(bottleOnly.separateIceEligible, false);
});

test('Zone 2 (8.1-15 km) blocks Cup items and allows 250ml / 1liter bottles', () => {
  const withCup = evaluateDeliveryRules({
    fulfillmentType: 'delivery',
    distanceKm: 10.2,
    subtotal: 60000,
    items: [{ variant_id: 'cup', category: 'Coffee' }],
  });
  assert.equal(withCup.zone, 'ZONE_2');
  assert.equal(withCup.canCheckout, false);
  assert.equal(withCup.blockedReason, 'CUP_NOT_ALLOWED');
  assert.match(withCup.blockingMessage ?? '', /maks\. 8 km/i);

  const bottlesOnly = evaluateDeliveryRules({
    fulfillmentType: 'delivery',
    distanceKm: 10.2,
    subtotal: 60000,
    items: [{ variant_id: '250ml', category: 'Coffee' }],
  });
  assert.equal(bottlesOnly.zone, 'ZONE_2');
  assert.equal(bottlesOnly.canCheckout, true);
  // ceil(10.2 - 4) = 7 * 1900 = 13300 -> nearest 500 = 13500
  assert.equal(bottlesOnly.shippingFee, 13500);
});

test('Zone 3 (15.1-20 km) enforces sealed bottles only AND minimum subtotal Rp 100.000', () => {
  const lowSubtotal = evaluateDeliveryRules({
    fulfillmentType: 'delivery',
    distanceKm: 17.5,
    subtotal: 85000,
    items: [{ variant_id: '1liter', category: 'Literan' }],
  });
  assert.equal(lowSubtotal.zone, 'ZONE_3');
  assert.equal(lowSubtotal.canCheckout, false);
  assert.equal(lowSubtotal.blockedReason, 'MIN_SUBTOTAL_ZONE_3');
  assert.match(lowSubtotal.blockingMessage ?? '', /100\.000/);

  const validZone3 = evaluateDeliveryRules({
    fulfillmentType: 'delivery',
    distanceKm: 17.5,
    subtotal: 120000,
    items: [{ variant_id: '1liter', category: 'Literan' }],
  });
  assert.equal(validZone3.zone, 'ZONE_3');
  assert.equal(validZone3.canCheckout, true);
  // ceil(17.5 - 4) = 14 * 1900 = 26600 -> nearest 500 = 26500
  assert.equal(validZone3.shippingFee, 26500);
});

test('> 20 km blocks delivery and points to Pick-Up option', () => {
  const out = evaluateDeliveryRules({
    fulfillmentType: 'delivery',
    distanceKm: 20.5,
    subtotal: 150000,
    items: [{ variant_id: '1liter', category: 'Literan' }],
  });
  assert.equal(out.zone, 'OUT_OF_RANGE');
  assert.equal(out.canCheckout, false);
  assert.equal(out.blockedReason, 'OUT_OF_RANGE');
  assert.match(out.blockingMessage ?? '', /Ambil di Gerbang/);
});

test('Pick-Up Gerbang Cluster allows Cup variants with Rp 0 shipping and QRIS-only (codAllowed false)', () => {
  const pickup = evaluateDeliveryRules({
    fulfillmentType: 'pickup',
    distanceKm: 25,
    subtotal: 28000,
    items: [{ variant_id: 'cup', category: 'Coffee' }],
  });
  assert.equal(pickup.zone, 'PICKUP');
  assert.equal(pickup.canCheckout, true);
  assert.equal(pickup.shippingFee, 0);
  assert.equal(pickup.codAllowed, false);
});
