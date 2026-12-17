import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCourierArrivedWhatsAppLink,
  buildCourierOtwWhatsAppLink,
  calculateDistanceMeters,
  computeNextLoyaltyAfterCompletedOrder,
  DELIVERY_GEOFENCE_RADIUS_METERS,
  evaluateDeliveryGeofence,
} from '@/lib/courier-utils';

test('calculateDistanceMeters and evaluateDeliveryGeofence enforce 100m arrival radius', () => {
  assert.equal(DELIVERY_GEOFENCE_RADIUS_METERS, 100);

  const buyer = { lat: -6.378635, lng: 106.633501 };
  const closeCourier = { lat: -6.3789, lng: 106.6336 }; // ~31m
  const farCourier = { lat: -6.376, lng: 106.633501 }; // ~293m

  const closeMeters = calculateDistanceMeters(closeCourier, buyer);
  assert.ok(closeMeters < 100, `Expected <100m, got ${closeMeters}`);

  const closeEval = evaluateDeliveryGeofence(closeCourier, buyer);
  assert.equal(closeEval.hasFix, true);
  assert.equal(closeEval.withinRadius, true);

  const farEval = evaluateDeliveryGeofence(farCourier, buyer);
  assert.equal(farEval.hasFix, true);
  assert.equal(farEval.withinRadius, false);
  assert.ok((farEval.distanceMeters ?? 0) > 200);

  const noFix = evaluateDeliveryGeofence(null, buyer);
  assert.equal(noFix.hasFix, false);
  assert.equal(noFix.withinRadius, false);
});

test('1-click WA OTW and Arrived templates format 08... to 628... with exact copy', () => {
  const otw = buildCourierOtwWhatsAppLink(
    '0812-3456-7890',
    'Rani',
    'CHES-8492A',
    'https://chescoffe.id/track/CHES-8492A'
  );
  assert.match(otw, /^https:\/\/wa\.me\/6281234567890\?text=/);
  const otwDecoded = decodeURIComponent(otw);
  assert.match(otwDecoded, /Halo Kak Rani, saya kurir Chescoffe/);
  assert.match(otwDecoded, /CHES-8492A sedang meluncur ke alamat ya/);
  assert.match(otwDecoded, /https:\/\/chescoffe\.id\/track\/CHES-8492A/);

  const arrived = buildCourierArrivedWhatsAppLink(
    '081234567890',
    'Rani',
    'CHES-8492A'
  );
  assert.match(arrived, /^https:\/\/wa\.me\/6281234567890\?text=/);
  const arrivedDecoded = decodeURIComponent(arrived);
  assert.match(
    arrivedDecoded,
    /Halo Kak Rani, pesanan Chescoffe CHES-8492A sudah sampai di lokasi ya\. Terima kasih sudah order!/
  );
});

test('computeNextLoyaltyAfterCompletedOrder increments stamps and rolls over at 10 to +1 free drink', () => {
  assert.deepEqual(computeNextLoyaltyAfterCompletedOrder(2, 0), {
    nextStamps: 3,
    nextFreeDrinksAvailable: 0,
    earnedFreeDrink: false,
  });

  assert.deepEqual(computeNextLoyaltyAfterCompletedOrder(9, 0), {
    nextStamps: 0,
    nextFreeDrinksAvailable: 1,
    earnedFreeDrink: true,
  });

  assert.deepEqual(computeNextLoyaltyAfterCompletedOrder(9, 2), {
    nextStamps: 0,
    nextFreeDrinksAvailable: 3,
    earnedFreeDrink: true,
  });
});
