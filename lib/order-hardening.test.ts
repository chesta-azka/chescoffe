import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PRODUCT_STOCK,
  LATE_PAYMENT_GRACE_MS,
  aggregateProductQuantities,
  canClaimWelcomeBonus,
  detectCheckoutPriceMismatch,
  evaluateWebhookLatePayment,
  getEffectiveStock,
  isValidIdempotencyKey,
} from './order-hardening';

test('isValidIdempotencyKey validates UUIDs and safe tokens while rejecting invalid strings', () => {
  assert.equal(
    isValidIdempotencyKey('550e8400-e29b-41d4-a716-446655440000'),
    true
  );
  assert.equal(isValidIdempotencyKey('order_key_123456'), true);
  assert.equal(isValidIdempotencyKey('short'), false);
  assert.equal(isValidIdempotencyKey('has space token 123'), false);
  assert.equal(isValidIdempotencyKey('../bad-path'), false);
  assert.equal(isValidIdempotencyKey(null), false);
});

test('getEffectiveStock respects explicit stock integer and falls back cleanly', () => {
  assert.equal(getEffectiveStock({ stock: 12, is_available: true }), 12);
  assert.equal(getEffectiveStock({ stock: 0, is_available: true }), 0);
  assert.equal(getEffectiveStock({ stock: -3, is_available: true }), 0);
  assert.equal(getEffectiveStock({ is_available: true }), DEFAULT_PRODUCT_STOCK);
  assert.equal(getEffectiveStock({ is_available: false }), 0);
});

test('aggregateProductQuantities sums duplicate product lines from cart', () => {
  const agg = aggregateProductQuantities([
    { product_id: 'aren-signature-latte', quantity: 2 },
    { product_id: 'aren-signature-latte', quantity: 1 },
    { product_id: 'kyoto-spanish-latte', quantity: 3 },
  ]);
  assert.equal(agg.get('aren-signature-latte'), 3);
  assert.equal(agg.get('kyoto-spanish-latte'), 3);
});

test('detectCheckoutPriceMismatch catches stale client subtotal', () => {
  assert.equal(detectCheckoutPriceMismatch(28000, 28000), false);
  assert.equal(detectCheckoutPriceMismatch(28000, 32000), true);
  assert.equal(detectCheckoutPriceMismatch(undefined, 32000), false);
});

test('evaluateWebhookLatePayment enforces 15m + 2m grace window and idempotency', () => {
  const lockUntil = 1_000_000;

  // Already paid -> idempotent no-op
  const alreadyPaid = evaluateWebhookLatePayment({
    currentStatus: 'DITERIMA',
    stockLockedUntilMs: lockUntil,
    nowMs: lockUntil,
    allItemsInStock: true,
  });
  assert.equal(alreadyPaid.shouldUpdate, false);

  // Within 15m + 2m grace window -> DITERIMA
  const withinGrace = evaluateWebhookLatePayment({
    currentStatus: 'MENUNGGU',
    stockLockedUntilMs: lockUntil,
    nowMs: lockUntil + LATE_PAYMENT_GRACE_MS - 1000,
    allItemsInStock: true,
  });
  assert.equal(withinGrace.shouldUpdate, true);
  assert.equal(withinGrace.nextStatus, 'DITERIMA');
  assert.equal(withinGrace.needsAdminReview, false);

  // Past grace window with stock available -> PERLU_CEK_ADMIN
  const expiredWithStock = evaluateWebhookLatePayment({
    currentStatus: 'MENUNGGU',
    stockLockedUntilMs: lockUntil,
    nowMs: lockUntil + LATE_PAYMENT_GRACE_MS + 5000,
    allItemsInStock: true,
  });
  assert.equal(expiredWithStock.shouldUpdate, true);
  assert.equal(expiredWithStock.nextStatus, 'PERLU_CEK_ADMIN');
  assert.equal(expiredWithStock.needsAdminReview, true);

  // Past grace window & out of stock -> STOK_HABIS_REFUND
  const expiredOutOfStock = evaluateWebhookLatePayment({
    currentStatus: 'EXPIRED',
    stockLockedUntilMs: lockUntil,
    nowMs: lockUntil + 1000,
    allItemsInStock: false,
  });
  assert.equal(expiredOutOfStock.shouldUpdate, true);
  assert.equal(expiredOutOfStock.nextStatus, 'STOK_HABIS_REFUND');
  assert.equal(expiredOutOfStock.needsAdminReview, true);
});

test('canClaimWelcomeBonus enforces email verification, one-time claim, and valid phone', () => {
  assert.equal(
    canClaimWelcomeBonus({
      isEmailVerified: true,
      welcomeBonusClaimed: false,
      phoneValid: true,
    }).ok,
    true
  );
  assert.equal(
    canClaimWelcomeBonus({
      isEmailVerified: false,
      welcomeBonusClaimed: false,
      phoneValid: true,
    }).ok,
    false
  );
  assert.equal(
    canClaimWelcomeBonus({
      isEmailVerified: true,
      welcomeBonusClaimed: true,
      phoneValid: true,
    }).ok,
    false
  );
  assert.equal(
    canClaimWelcomeBonus({
      isEmailVerified: true,
      welcomeBonusClaimed: false,
      phoneValid: false,
    }).ok,
    false
  );
});
