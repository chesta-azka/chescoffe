import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeSafeEtaRange, resolveTravelMinutes } from './eta';

describe('lib/eta', () => {
  it('computes 25–35 min safe range at checkout for a 12-minute Mapbox drive', () => {
    const eta = computeSafeEtaRange({
      fulfillmentType: 'delivery',
      durationSeconds: 12 * 60,
      distanceKm: 4.2,
    });
    assert.equal(eta.minMinutes, 25);
    assert.equal(eta.maxMinutes, 35);
    assert.equal(eta.label, 'Estimasi 25–35 menit');
    assert.equal(eta.mode, 'preparing');
  });

  it('computes 10–15 min remaining range when courier is KURIR_JALAN (12-min drive)', () => {
    const eta = computeSafeEtaRange({
      fulfillmentType: 'delivery',
      status: 'KURIR_JALAN',
      durationSeconds: 12 * 60,
      distanceKm: 4.2,
    });
    assert.equal(eta.minMinutes, 10);
    assert.equal(eta.maxMinutes, 15);
    assert.equal(eta.label, 'Sekitar 10–15 menit lagi sampai');
    assert.equal(eta.mode, 'delivering');
  });

  it('always returns 10–15 min ready estimate for Pick-Up Gerbang Cluster', () => {
    const eta = computeSafeEtaRange({
      fulfillmentType: 'pickup',
      durationSeconds: 1800,
      distanceKm: 7.5,
    });
    assert.equal(eta.minMinutes, 10);
    assert.equal(eta.maxMinutes, 15);
    assert.equal(eta.travelMinutes, 0);
    assert.equal(eta.label, 'Siap diambil dalam 10–15 menit');
    assert.equal(eta.mode, 'pickup');
  });

  it('falls back to 3 minutes per km when Mapbox duration is missing', () => {
    const travel = resolveTravelMinutes(null, 4);
    assert.equal(travel, 12);

    const eta = computeSafeEtaRange({
      fulfillmentType: 'delivery',
      durationSeconds: null,
      distanceKm: 4,
    });
    assert.equal(eta.label, 'Estimasi 25–35 menit');
  });
});
