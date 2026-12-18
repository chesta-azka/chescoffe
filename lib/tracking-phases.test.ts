import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PREP_DURATION_MS,
  resolveLiveActivityPhase,
} from './tracking-phases';
import { validateAdminStatusTransition } from './order-status-transition';
import { getNextOrderStatusAction } from './admin-utils';

test('resolveLiveActivityPhase maps 4 delivery phases accurately', () => {
  const t0 = 1_700_000_000_000;

  const p0 = resolveLiveActivityPhase({
    status: 'DIBUAT',
    fulfillmentType: 'delivery',
    stageTimestampMs: t0,
    nowMs: t0 + 2 * 60 * 1000, // 20% elapsed
  });
  assert.equal(p0.phase, 0);
  assert.equal(p0.showOutletRadar, true);
  assert.equal(p0.isAutoSubPhase, false);

  // Smooth auto sub-phase once >= 60% of 10 min prep time elapses
  const p1Auto = resolveLiveActivityPhase({
    status: 'DIBUAT',
    fulfillmentType: 'delivery',
    stageTimestampMs: t0,
    nowMs: t0 + DEFAULT_PREP_DURATION_MS * 0.65,
  });
  assert.equal(p1Auto.phase, 1);
  assert.equal(p1Auto.showCourierReadying, true);
  assert.equal(p1Auto.isAutoSubPhase, true);

  const p1Explicit = resolveLiveActivityPhase({
    status: 'SIAP_ANTAR',
    fulfillmentType: 'delivery',
  });
  assert.equal(p1Explicit.phase, 1);
  assert.equal(p1Explicit.isAutoSubPhase, false);

  const p2 = resolveLiveActivityPhase({
    status: 'KURIR_JALAN',
    fulfillmentType: 'delivery',
  });
  assert.equal(p2.phase, 2);
  assert.equal(p2.showLiveRouteZoom, true);
  assert.equal(p2.pickedUpBanner, 'Pesanan sudah diambil kurir!');

  const p3 = resolveLiveActivityPhase({
    status: 'SELESAI',
    fulfillmentType: 'delivery',
  });
  assert.equal(p3.phase, 3);
  assert.equal(p3.showCelebration, true);
  assert.equal(p3.progressPercent, 100);
});

test('validateAdminStatusTransition enforces safe forward 4-step pipeline and blocks terminal regressions', () => {
  assert.equal(validateAdminStatusTransition('MENUNGGU', 'DIBUAT').valid, true);
  assert.equal(validateAdminStatusTransition('DIBUAT', 'SIAP_ANTAR').valid, true);
  assert.equal(validateAdminStatusTransition('SIAP_ANTAR', 'KURIR_JALAN').valid, true);
  assert.equal(validateAdminStatusTransition('KURIR_JALAN', 'SELESAI').valid, true);

  // Reject backward jump and edits after SELESAI
  assert.equal(validateAdminStatusTransition('KURIR_JALAN', 'DIBUAT').valid, false);
  assert.equal(validateAdminStatusTransition('SELESAI', 'DIBUAT').valid, false);
  assert.equal(validateAdminStatusTransition('DIBUAT', 'UNKNOWN_STATUS').valid, false);
});

test('getNextOrderStatusAction produces the 4 fast admin progression steps', () => {
  assert.deepEqual(getNextOrderStatusAction('PAID', 'delivery'), {
    nextStatus: 'DIBUAT',
    label: 'Terima & Racik',
  });
  assert.deepEqual(getNextOrderStatusAction('DIBUAT', 'delivery'), {
    nextStatus: 'SIAP_ANTAR',
    label: 'Packing / Siap',
  });
  assert.deepEqual(getNextOrderStatusAction('SIAP_ANTAR', 'delivery'), {
    nextStatus: 'KURIR_JALAN',
    label: 'Mulai Antar (GPS ON)',
  });
  assert.deepEqual(getNextOrderStatusAction('KURIR_JALAN', 'delivery'), {
    nextStatus: 'SELESAI',
    label: 'Selesai',
  });
  assert.deepEqual(getNextOrderStatusAction('DIBUAT', 'pickup'), {
    nextStatus: 'SIAP_DIAMBIL',
    label: 'Siap Diambil di Gerbang',
  });
});
