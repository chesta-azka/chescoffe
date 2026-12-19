import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { formatRollingDisplay } from './rolling-number';

describe('formatRollingDisplay', () => {
  it('formats Rupiah totals cleanly with Indonesian thousands separators', () => {
    const out = formatRollingDisplay(24500, { prefix: 'Rp ' });
    assert.equal(out, 'Rp 24.500');
  });

  it('formats decimal distances and ETA minutes accurately', () => {
    const km = formatRollingDisplay(1.42, { decimals: 1, suffix: ' km' });
    assert.equal(km, '1,4 km');

    const mins = formatRollingDisplay(12.2, { decimals: 0, suffix: ' mnt' });
    assert.equal(mins, '12 mnt');
  });

  it('handles non-finite values safely without NaN', () => {
    assert.equal(formatRollingDisplay(Number.NaN, { prefix: 'Rp ' }), 'Rp 0');
    assert.equal(formatRollingDisplay(Number.POSITIVE_INFINITY, { suffix: ' m' }), '0 m');
  });

  it('supports custom formatters', () => {
    const formatted = formatRollingDisplay(350, {
      formatter: (v) => `${Math.round(v)} meter`,
    });
    assert.equal(formatted, '350 meter');
  });
});
