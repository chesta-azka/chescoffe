import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCartItem,
  calculateCartPricing,
  calculateUnitPrice,
  DEFAULT_ADDONS,
  formatPriceDelta,
  formatRupiah,
  mergeCartItem,
  updateCartItemQuantity,
} from './cart-utils';
import type { Product } from '../types';

const sampleProduct: Product = {
  id: 'aren-signature-latte',
  name: 'Aren Signature Latte',
  slug: 'aren-signature-latte',
  description: 'Double ristretto house blend dengan gula aren organik dan susu segar.',
  category: 'Coffee',
  base_price: 28000,
  image_url: '/images/coffee-aren-latte.jpg',
  is_available: true,
  is_featured: true,
  sort_order: 1,
  allowed_temperatures: ['Ice', 'Hot'],
  allowed_sugar_levels: ['Normal', 'Less Sugar', 'No Sugar'],
  addons: DEFAULT_ADDONS,
};

test('formatRupiah and formatPriceDelta format IDR amounts accurately', () => {
  assert.equal(formatRupiah(28000), 'Rp 28.000');
  assert.equal(formatRupiah(115000), 'Rp 115.000');
  assert.equal(formatRupiah(0), 'Rp 0');
  assert.equal(formatPriceDelta(5000), '+5.000');
  assert.equal(formatPriceDelta(8000), '+8.000');
});

test('calculateUnitPrice adds Extra Espresso (+4.000), Oat Milk (+5.000), and Cheese Foam (+4.000)', () => {
  assert.equal(calculateUnitPrice(28000, []), 28000);
  assert.equal(calculateUnitPrice(28000, [DEFAULT_ADDONS[0]]), 32000);
  assert.equal(calculateUnitPrice(28000, DEFAULT_ADDONS), 41000);
});

test('mergeCartItem merges identical customizations and separates different notes or addons', () => {
  const itemA = buildCartItem({
    product: sampleProduct,
    temperature: 'Ice',
    sugarLevel: 'Less Sugar',
    selectedAddons: [DEFAULT_ADDONS[1]],
    note: 'Es sedikit',
    quantity: 1,
  });
  const itemASame = buildCartItem({
    product: sampleProduct,
    temperature: 'Ice',
    sugarLevel: 'Less Sugar',
    selectedAddons: [DEFAULT_ADDONS[1]],
    note: '  es sedikit ',
    quantity: 2,
  });
  const itemB = buildCartItem({
    product: sampleProduct,
    temperature: 'Hot',
    sugarLevel: 'Normal',
    selectedAddons: [],
    note: '',
    quantity: 1,
  });

  let cart = mergeCartItem([], itemA);
  cart = mergeCartItem(cart, itemASame);
  assert.equal(cart.length, 1);
  assert.equal(cart[0].quantity, 3);
  assert.equal(cart[0].unit_price, 33000);
  assert.equal(cart[0].line_total, 99000);

  cart = mergeCartItem(cart, itemB);
  assert.equal(cart.length, 2);
});

test('calculateCartPricing applies automatic 10% member discount only when logged in', () => {
  const item = buildCartItem({
    product: sampleProduct,
    temperature: 'Ice',
    sugarLevel: 'Normal',
    selectedAddons: [DEFAULT_ADDONS[0]],
    note: '',
    quantity: 2,
  });
  // unit_price = 28000 + 4000 = 32000, subtotal = 64000

  const guestSummary = calculateCartPricing([item], false);
  assert.equal(guestSummary.itemCount, 2);
  assert.equal(guestSummary.subtotal, 64000);
  assert.equal(guestSummary.discountRate, 0);
  assert.equal(guestSummary.discountAmount, 0);
  assert.equal(guestSummary.finalTotal, 64000);

  const memberSummary = calculateCartPricing([item], true);
  assert.equal(memberSummary.itemCount, 2);
  assert.equal(memberSummary.subtotal, 64000);
  assert.equal(memberSummary.discountRate, 0.1);
  assert.equal(memberSummary.discountAmount, 6400);
  assert.equal(memberSummary.finalTotal, 57600);
});

test('updateCartItemQuantity updates line total and removes item at 0', () => {
  const item = buildCartItem({
    product: sampleProduct,
    temperature: 'Ice',
    sugarLevel: 'No Sugar',
    selectedAddons: [],
    note: '',
    quantity: 1,
  });

  const updated = updateCartItemQuantity([item], item.cart_item_id, 3);
  assert.equal(updated.length, 1);
  assert.equal(updated[0].quantity, 3);
  assert.equal(updated[0].line_total, 84000);

  const emptied = updateCartItemQuantity(updated, item.cart_item_id, 0);
  assert.equal(emptied.length, 0);
});
