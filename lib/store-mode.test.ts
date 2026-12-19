import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeQueueDelayMinutes,
  isStoreOpenFromMode,
  parseStoreMode,
  resolveStoreMode,
} from './store-mode';

test('parseStoreMode accepts valid modes case-insensitively and rejects invalid', () => {
  assert.equal(parseStoreMode('OPEN'), 'OPEN');
  assert.equal(parseStoreMode('pickup_only'), 'PICKUP_ONLY');
  assert.equal(parseStoreMode(' Closed '), 'CLOSED');
  assert.equal(parseStoreMode('INVALID'), null);
  assert.equal(parseStoreMode(null), null);
});

test('resolveStoreMode prioritizes storeMode / store_mode and falls back to isOpen', () => {
  assert.equal(resolveStoreMode({ storeMode: 'PICKUP_ONLY', isOpen: true }), 'PICKUP_ONLY');
  assert.equal(resolveStoreMode({ store_mode: 'CLOSED', is_open: true }), 'CLOSED');
  assert.equal(resolveStoreMode({ isOpen: false }), 'CLOSED');
  assert.equal(resolveStoreMode({ is_open: true }), 'OPEN');
  assert.equal(resolveStoreMode(undefined), 'OPEN');
});

test('isStoreOpenFromMode keeps OPEN and PICKUP_ONLY open while CLOSED is false', () => {
  assert.equal(isStoreOpenFromMode('OPEN'), true);
  assert.equal(isStoreOpenFromMode('PICKUP_ONLY'), true);
  assert.equal(isStoreOpenFromMode('CLOSED'), false);
});

test('computeQueueDelayMinutes adds +10 minutes when active prep count >= 3', () => {
  assert.equal(computeQueueDelayMinutes(0), 0);
  assert.equal(computeQueueDelayMinutes(2), 0);
  assert.equal(computeQueueDelayMinutes(3), 10);
  assert.equal(computeQueueDelayMinutes(7), 10);
});
