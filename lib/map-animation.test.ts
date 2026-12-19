import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateBearingDegrees,
  easeOutCubic,
  getMapboxStyleUrl,
  hasSignificantMovement,
  lerpAngleDegrees,
  lerpCoordinates,
  resolveMapboxStyleMode,
  shouldRefreshDynamicRoute,
} from '@/lib/map-animation';

test('easeOutCubic clamps and eases progress monotonically between 0 and 1', () => {
  assert.equal(easeOutCubic(-0.5), 0);
  assert.equal(easeOutCubic(0), 0);
  assert.equal(easeOutCubic(1), 1);
  assert.equal(easeOutCubic(1.5), 1);
  assert.ok(easeOutCubic(0.5) > 0.5);
});

test('lerpCoordinates interpolates smoothly from start to target GPS', () => {
  const start = { lat: -6.30, lng: 106.60 };
  const end = { lat: -6.31, lng: 106.62 };

  const atZero = lerpCoordinates(start, end, 0);
  assert.equal(atZero.lat, start.lat);
  assert.equal(atZero.lng, start.lng);

  const atHalf = lerpCoordinates(start, end, 0.5);
  assert.ok(atHalf.lat < start.lat && atHalf.lat > end.lat);
  assert.ok(atHalf.lng > start.lng && atHalf.lng < end.lng);

  const atOne = lerpCoordinates(start, end, 1);
  assert.equal(atOne.lat, end.lat);
  assert.equal(atOne.lng, end.lng);
});

test('lerpAngleDegrees rotates across the 0/360 boundary via shortest arc', () => {
  const crossClockwise = lerpAngleDegrees(350, 10, 0.5);
  assert.ok(crossClockwise >= 355 || crossClockwise <= 10);

  const crossCounter = lerpAngleDegrees(10, 350, 0.5);
  assert.ok(crossCounter >= 350 || crossCounter <= 10);

  assert.equal(Math.round(lerpAngleDegrees(350, 10, 1)), 10);
});

test('calculateBearingDegrees returns cardinal bearings accurately', () => {
  const origin = { lat: -6.30, lng: 106.65 };

  const north = calculateBearingDegrees(origin, { lat: -6.29, lng: 106.65 });
  assert.ok(north < 1 || north > 359);

  const east = calculateBearingDegrees(origin, { lat: -6.30, lng: 106.66 });
  assert.ok(Math.abs(east - 90) < 2);

  const south = calculateBearingDegrees(origin, { lat: -6.31, lng: 106.65 });
  assert.ok(Math.abs(south - 180) < 2);

  const west = calculateBearingDegrees(origin, { lat: -6.30, lng: 106.64 });
  assert.ok(Math.abs(west - 270) < 2);
});

test('hasSignificantMovement ignores GPS jitter below threshold', () => {
  const p1 = { lat: -6.301234, lng: 106.651234 };
  const jitter = { lat: -6.301235, lng: 106.651235 };
  const moved = { lat: -6.301334, lng: 106.651234 };

  assert.equal(hasSignificantMovement(p1, jitter), false);
  assert.equal(hasSignificantMovement(p1, moved), true);
});

test('resolveMapboxStyleMode switches cleanly at 06:00 and 18:00', () => {
  const morning = new Date(2026, 0, 1, 9, 30, 0);
  const lateAfternoon = new Date(2026, 0, 1, 17, 59, 0);
  const evening = new Date(2026, 0, 1, 18, 0, 0);
  const preDawn = new Date(2026, 0, 1, 5, 15, 0);

  assert.equal(resolveMapboxStyleMode(morning), 'day');
  assert.equal(resolveMapboxStyleMode(lateAfternoon), 'day');
  assert.equal(resolveMapboxStyleMode(evening), 'night');
  assert.equal(resolveMapboxStyleMode(preDawn), 'night');

  assert.equal(getMapboxStyleUrl('day'), 'mapbox://styles/mapbox/light-v11');
  assert.equal(getMapboxStyleUrl('night'), 'mapbox://styles/mapbox/dark-v11');
});

test('shouldRefreshDynamicRoute triggers on initial load, 20s interval, or >50m deviation', () => {
  const p0 = { lat: -6.37863, lng: 106.6335 };
  assert.equal(
    shouldRefreshDynamicRoute({
      lastOrigin: null,
      currentOrigin: p0,
      lastFetchAtMs: null,
      nowMs: 1000,
    }),
    true
  );

  // Within 20s and < 50m -> skip refresh
  assert.equal(
    shouldRefreshDynamicRoute({
      lastOrigin: p0,
      currentOrigin: { lat: -6.3787, lng: 106.63355 },
      lastFetchAtMs: 1000,
      nowMs: 15_000,
    }),
    false
  );

  // >= 20s elapsed -> refresh
  assert.equal(
    shouldRefreshDynamicRoute({
      lastOrigin: p0,
      currentOrigin: p0,
      lastFetchAtMs: 1000,
      nowMs: 21_500,
    }),
    true
  );

  // Deviated > 50m even within 5s -> refresh immediately
  assert.equal(
    shouldRefreshDynamicRoute({
      lastOrigin: p0,
      currentOrigin: { lat: -6.3794, lng: 106.6335 }, // ~85m south
      lastFetchAtMs: 1000,
      nowMs: 4000,
    }),
    true
  );
});
