import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COURIER_REALTIME_MIN_MOVEMENT_METERS,
  COURIER_REALTIME_THROTTLE_MS,
  evaluateNearbyAlarmRadius,
  shouldAcceptCourierGpsPoint,
} from '@/lib/gps-filter';

test('shouldAcceptCourierGpsPoint accepts initial point immediately even without previous coordinates', () => {
  const result = shouldAcceptCourierGpsPoint(null, {
    lat: -6.378635,
    lng: 106.633501,
    heading: 90,
    speed: 5.5,
    accuracy: 12,
    updatedAt: 1750000000000,
  });

  assert.equal(result.accepted, true);
  if (result.accepted) {
    assert.equal(result.point.lat, -6.37863);
    assert.equal(result.point.lng, 106.6335);
    assert.equal(result.point.heading, 90);
    assert.equal(result.point.speed, 5.5);
    assert.equal(result.point.accuracy, 12);
  }
});

test('shouldAcceptCourierGpsPoint rejects noisy GPS updates with accuracy > 40 meters', () => {
  const result = shouldAcceptCourierGpsPoint(null, {
    lat: -6.378635,
    lng: 106.633501,
    accuracy: 42.5,
  });

  assert.equal(result.accepted, false);
  if (!result.accepted) {
    assert.equal(result.reason, 'low_accuracy');
  }
});

test('shouldAcceptCourierGpsPoint rejects jitter movements < 3 meters after start, accepts >= 3 meters', () => {
  const start = { lat: -6.378635, lng: 106.633501 };

  // ~1.1 meters north
  const jitter = shouldAcceptCourierGpsPoint(start, {
    lat: -6.378625,
    lng: 106.633501,
    accuracy: 8,
  });
  assert.equal(jitter.accepted, false);
  if (!jitter.accepted) {
    assert.equal(jitter.reason, 'jitter_under_3m');
  }

  // ~11 meters north
  const validMove = shouldAcceptCourierGpsPoint(start, {
    lat: -6.378535,
    lng: 106.633501,
    accuracy: 8,
  });
  assert.equal(validMove.accepted, true);
});

test('shouldAcceptCourierGpsPoint supports 2m courier realtime threshold and computes bearing when heading is null', () => {
  assert.equal(COURIER_REALTIME_MIN_MOVEMENT_METERS, 2);
  assert.ok(
    COURIER_REALTIME_THROTTLE_MS >= 1500 && COURIER_REALTIME_THROTTLE_MS <= 2000
  );

  const start = { lat: -6.378635, lng: 106.633501 };

  // ~1.1m north -> rejected under 2m threshold
  const microJitter = shouldAcceptCourierGpsPoint(
    start,
    { lat: -6.378625, lng: 106.633501, heading: null, accuracy: 8 },
    { minMovementMeters: COURIER_REALTIME_MIN_MOVEMENT_METERS }
  );
  assert.equal(microJitter.accepted, false);

  // ~22m east with null heading -> accepted and heading computed (~90 degrees)
  const eastMove = shouldAcceptCourierGpsPoint(
    start,
    { lat: -6.378635, lng: 106.633701, heading: null, accuracy: 9 },
    { minMovementMeters: COURIER_REALTIME_MIN_MOVEMENT_METERS }
  );
  assert.equal(eastMove.accepted, true);
  if (eastMove.accepted) {
    assert.ok(
      eastMove.point.heading !== null &&
        Math.abs(eastMove.point.heading - 90) <= 2,
      `Expected heading ~90 deg, got ${eastMove.point.heading}`
    );
  }
});

test('evaluateNearbyAlarmRadius triggers strictly below 200 meters', () => {
  const customer = { lat: -6.378635, lng: 106.633501 };

  // ~111 meters away
  const near = evaluateNearbyAlarmRadius(
    { lat: -6.377635, lng: 106.633501 },
    customer
  );
  assert.equal(near.withinRadius, true);
  assert.ok(near.distanceMeters !== null && near.distanceMeters < 200);

  // ~444 meters away
  const far = evaluateNearbyAlarmRadius(
    { lat: -6.374635, lng: 106.633501 },
    customer
  );
  assert.equal(far.withinRadius, false);
  assert.ok(far.distanceMeters !== null && far.distanceMeters >= 200);
});
