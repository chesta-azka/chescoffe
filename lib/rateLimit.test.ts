import test from 'node:test';
import assert from 'node:assert/strict';
import { checkRateLimit, resetRateLimitStore } from './rateLimit';

test('checkRateLimit allows requests up to limit and blocks subsequent burst', () => {
  resetRateLimitStore();
  const base = 1_700_000_000_000;

  for (let i = 0; i < 5; i += 1) {
    const res = checkRateLimit({
      key: 'vouchers:1.2.3.4',
      limit: 5,
      windowMs: 60_000,
      nowMs: base + i * 1000,
    });
    assert.equal(res.allowed, true);
    assert.equal(res.remaining, 4 - i);
  }

  const blocked = checkRateLimit({
    key: 'vouchers:1.2.3.4',
    limit: 5,
    windowMs: 60_000,
    nowMs: base + 10_000,
  });
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.remaining, 0);
  assert.ok(blocked.retryAfterSeconds >= 45 && blocked.retryAfterSeconds <= 60);
});

test('checkRateLimit sliding window expires old entries cleanly', () => {
  resetRateLimitStore();
  const base = 1_700_000_000_000;

  for (let i = 0; i < 3; i += 1) {
    const res = checkRateLimit({
      key: 'reviews:5.6.7.8',
      limit: 3,
      windowMs: 60_000,
      nowMs: base + i * 1000,
    });
    assert.equal(res.allowed, true);
  }

  const stillBlocked = checkRateLimit({
    key: 'reviews:5.6.7.8',
    limit: 3,
    windowMs: 60_000,
    nowMs: base + 30_000,
  });
  assert.equal(stillBlocked.allowed, false);

  const allowedAgain = checkRateLimit({
    key: 'reviews:5.6.7.8',
    limit: 3,
    windowMs: 60_000,
    nowMs: base + 61_000,
  });
  assert.equal(allowedAgain.allowed, true);
});
