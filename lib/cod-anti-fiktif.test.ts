import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COD_CONFIRMATION_WINDOW_MS,
  DEFAULT_COD_MAX_AMOUNT,
  formatItemsSummaryForWa,
  isMatchingOrderPhone,
  normalizeCodMaxAmount,
  timingSafeCompareSecret,
} from './cod-anti-fiktif';

test('normalizeCodMaxAmount defaults to Rp 75.000 and clamps out-of-range inputs', () => {
  assert.equal(DEFAULT_COD_MAX_AMOUNT, 75000);
  assert.equal(COD_CONFIRMATION_WINDOW_MS, 15 * 60 * 1000);

  assert.equal(normalizeCodMaxAmount(undefined), 75000);
  assert.equal(normalizeCodMaxAmount(null), 75000);
  assert.equal(normalizeCodMaxAmount('bad'), 75000);
  assert.equal(normalizeCodMaxAmount(5000), 75000);
  assert.equal(normalizeCodMaxAmount(5000000), 75000);
  assert.equal(normalizeCodMaxAmount(100000), 100000);
  assert.equal(normalizeCodMaxAmount('65000'), 65000);
});

test('timingSafeCompareSecret verifies exact secret and fails closed on mismatch or empty values', () => {
  assert.equal(timingSafeCompareSecret('secret-123', 'secret-123'), true);
  assert.equal(timingSafeCompareSecret('  secret-123 ', 'secret-123'), true);
  assert.equal(timingSafeCompareSecret('secret-124', 'secret-123'), false);
  assert.equal(timingSafeCompareSecret('short', 'secret-123'), false);
  assert.equal(timingSafeCompareSecret('', 'secret-123'), false);
  assert.equal(timingSafeCompareSecret('secret-123', ''), false);
  assert.equal(timingSafeCompareSecret(undefined, undefined), false);
});

test('isMatchingOrderPhone compares 08..., 628..., and +628... Indonesian variants reliably', () => {
  assert.equal(isMatchingOrderPhone('081234567890', '6281234567890'), true);
  assert.equal(isMatchingOrderPhone('6281234567890', '+62812-3456-7890'), true);
  assert.equal(isMatchingOrderPhone('081234567890', '081299999999'), false);
  assert.equal(isMatchingOrderPhone('', '081234567890'), false);
});

test('formatItemsSummaryForWa formats concise zero-emoji summary string', () => {
  const summary = formatItemsSummaryForWa([
    {
      product_name: 'Aren Signature Latte',
      variant_label: 'Cup',
      temperature: 'Ice',
      sugar_level: 'Less Sugar',
      ice_level: 'No Ice',
      quantity: 2,
    },
    {
      product_name: 'Kyoto Spanish Latte',
      variant_label: 'Botol 250ml',
      temperature: 'Hot',
      sugar_level: 'Normal Sugar',
      quantity: 1,
    },
  ]);

  assert.equal(
    summary,
    '2x Aren Signature Latte (Cup, Ice, Less Sugar, No Ice); 1x Kyoto Spanish Latte (Botol 250ml, Hot, Normal Sugar)'
  );
});
