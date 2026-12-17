import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateDiscountPercent,
  calculateVariantMargin,
  normalizeProductImages,
  stripProductHpp,
} from '@/lib/product-variants';
import type { AdminProduct } from '@/types';

test('stripProductHpp removes every hpp field from product variants', () => {
  const adminProduct: AdminProduct = {
    id: 'aren-signature-latte',
    name: 'Aren Signature Latte',
    slug: 'aren-signature-latte',
    description: 'House blend aren latte',
    category: 'Coffee',
    base_price: 28000,
    image_url: '/images/coffee-aren-latte.jpg',
    images: ['/images/coffee-aren-latte.jpg', '/images/coffee-spanish-latte.jpg'],
    is_available: true,
    stock: 60,
    is_featured: true,
    sort_order: 1,
    allowed_temperatures: ['Ice', 'Hot'],
    allowed_sugar_levels: ['Normal', 'Less Sugar'],
    addons: [],
    variants: [
      {
        id: 'cup',
        type: 'CUP',
        label: 'Cup',
        price: 28000,
        compareAtPrice: null,
        hpp: 11000,
        stock: 30,
        isAvailable: true,
      },
      {
        id: '250ml',
        type: 'BOTTLE_250',
        label: 'Botol 250ml',
        price: 38000,
        compareAtPrice: 44000,
        hpp: 15000,
        stock: 20,
        isAvailable: true,
      },
      {
        id: '1liter',
        type: 'LITER_1',
        label: '1 Liter — Paling Hemat',
        price: 92000,
        compareAtPrice: 112000,
        hpp: 38000,
        stock: 10,
        isAvailable: true,
      },
    ],
  };

  const sanitized = stripProductHpp(adminProduct);
  const serialized = JSON.stringify(sanitized);
  assert.equal(serialized.includes('"hpp"'), false);
  assert.equal(sanitized.variants?.length, 3);
  assert.equal(sanitized.stock, 60);
});

test('calculateDiscountPercent and calculateVariantMargin compute promo & margin accurately', () => {
  assert.equal(calculateDiscountPercent(22000, 28000), 21);
  assert.equal(calculateDiscountPercent(28000, 28000), null);

  const margin = calculateVariantMargin(22000, 9000);
  assert.equal(margin.profit, 13000);
  assert.equal(margin.marginPercent, 59);
});

test('normalizeProductImages guarantees 2 to 4 sanitized URLs', () => {
  const result = normalizeProductImages(
    ['javascript:alert(1)', 'https://res.cloudinary.com/demo/image/upload/a.jpg'],
    '/images/coffee-aren-latte.jpg'
  );
  assert.ok(result.length >= 2 && result.length <= 4);
  assert.equal(result.includes('javascript:alert(1)'), false);
});
