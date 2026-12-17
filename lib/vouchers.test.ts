import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateAntiBoncosOrderTotals,
  evaluateFirstBuyerPromo,
  evaluateVoucherDiscount,
  MIN_ANTI_BONCOS_ORDER_TOTAL,
  sanitizeVoucherPayload,
} from '@/lib/vouchers';
import type { Voucher } from '@/types';

test('sanitizeVoucherPayload enforces maxDiscount cap on PERCENT and FREE_ONGKIR vouchers', () => {
  const missingCap = sanitizeVoucherPayload({
    code: 'kopi20',
    type: 'PERCENT',
    value: 20,
    minOrder: 20000,
    quota: 50,
  });
  assert.equal(missingCap.ok, false);

  const validPercent = sanitizeVoucherPayload({
    code: ' kopi20 ',
    type: 'PERCENT',
    value: 20,
    maxDiscount: 15000,
    minOrder: 30000,
    quota: 50,
    isActive: true,
  });
  assert.equal(validPercent.ok, true);
  if (validPercent.ok) {
    assert.equal(validPercent.voucher.code, 'KOPI20');
    assert.equal(validPercent.voucher.maxDiscount, 15000);
  }
});

test('evaluateVoucherDiscount validates quota, expiry, minOrder, and calculates caps properly', () => {
  const baseVoucher: Voucher = {
    code: 'HEMAT25',
    type: 'PERCENT',
    value: 25,
    maxDiscount: 12000,
    minOrder: 30000,
    quota: 10,
    usedCount: 2,
    expiresAt: '2099-01-01T00:00:00.000Z',
    isActive: true,
  };

  const valid = evaluateVoucherDiscount({
    voucher: baseVoucher,
    subtotal: 100000,
    deliveryFee: 5000,
  });
  assert.equal(valid.valid, true);
  // 25% of 100k = 25k capped at 12k
  assert.equal(valid.productDiscount, 12000);
  assert.equal(valid.shippingDiscount, 0);

  const belowMin = evaluateVoucherDiscount({
    voucher: baseVoucher,
    subtotal: 20000,
    deliveryFee: 5000,
  });
  assert.equal(belowMin.valid, false);

  const exhausted = evaluateVoucherDiscount({
    voucher: { ...baseVoucher, usedCount: 10 },
    subtotal: 100000,
    deliveryFee: 5000,
  });
  assert.equal(exhausted.valid, false);

  const ongkirVoucher: Voucher = {
    code: 'ONGKIR8',
    type: 'FREE_ONGKIR',
    value: 8000,
    maxDiscount: 8000,
    minOrder: 0,
    quota: 20,
    usedCount: 0,
    expiresAt: null,
    isActive: true,
  };
  const validOngkir = evaluateVoucherDiscount({
    voucher: ongkirVoucher,
    subtotal: 40000,
    deliveryFee: 11500,
  });
  assert.equal(validOngkir.valid, true);
  assert.equal(validOngkir.shippingDiscount, 8000);
});

test('evaluateFirstBuyerPromo and calculateAntiBoncosOrderTotals enforce Rp 1.000 anti-boncos floor', () => {
  const promo = evaluateFirstBuyerPromo({
    settings: {
      first_buyer_promo_enabled: true,
      first_buyer_promo_type: 'FIXED',
      first_buyer_promo_value: 15000,
      first_buyer_promo_max_discount: 15000,
    },
    isFirstBuyer: true,
    subtotal: 20000,
  });
  assert.equal(promo.active, true);
  assert.equal(promo.discountAmount, 15000);

  const stacked = calculateAntiBoncosOrderTotals({
    subtotal: 20000,
    deliveryFee: 3000,
    freeShippingThresholdSubsidy: 0,
    memberDiscountAmount: 2000,
    voucherProductDiscount: 10000,
    voucherShippingDiscount: 3000,
    firstBuyerDiscountAmount: 15000,
  });
  assert.equal(stacked.effectiveDeliveryFee, 0);
  assert.equal(stacked.grandTotal, MIN_ANTI_BONCOS_ORDER_TOTAL);
  assert.ok(stacked.totalSubsidy > 0);
});
