import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PRODUCTS } from './seed-data';
import {
  filterCatalogProducts,
  getFeaturedProducts,
  normalizeAndValidateOrderCode,
} from './catalog-utils';

test('getFeaturedProducts returns up to 4 featured items sorted by sort_order', () => {
  const featured = getFeaturedProducts(DEFAULT_PRODUCTS, 4);
  assert.equal(featured.length, 4);
  assert.deepEqual(
    featured.map((p) => p.id),
    [
      'aren-signature-latte',
      'kyoto-spanish-latte',
      'ceremonial-uji-matcha',
      'chescoffe-aren-1l',
    ]
  );
});

test('getFeaturedProducts falls back to top sorted products when none are flagged featured', () => {
  const unfeatured = DEFAULT_PRODUCTS.map((p) => ({ ...p, is_featured: false }));
  const result = getFeaturedProducts(unfeatured, 3);
  assert.equal(result.length, 3);
  assert.equal(result[0].id, 'aren-signature-latte');
});

test('filterCatalogProducts filters by category and case-insensitive search query', () => {
  const nonCoffee = filterCatalogProducts(DEFAULT_PRODUCTS, 'Non-Coffee', '');
  assert.equal(nonCoffee.length, 2);
  assert.ok(nonCoffee.every((p) => p.category === 'Non-Coffee'));

  const matchaSearch = filterCatalogProducts(
    DEFAULT_PRODUCTS,
    'Non-Coffee',
    '  matcha '
  );
  assert.equal(matchaSearch.length, 1);
  assert.equal(matchaSearch[0].id, 'ceremonial-uji-matcha');

  const literanSearch = filterCatalogProducts(DEFAULT_PRODUCTS, 'Semua', 'botol segel');
  assert.equal(literanSearch.length, 1);
  assert.equal(literanSearch[0].id, 'chescoffe-aren-1l');
});

test('normalizeAndValidateOrderCode accepts valid CHES/CHS codes and rejects invalid input', () => {
  const validChes = normalizeAndValidateOrderCode('  ches-8492a ');
  assert.equal(validChes.valid, true);
  assert.equal(validChes.normalizedCode, 'CHES-8492A');
  assert.equal(validChes.error, null);

  const validChs = normalizeAndValidateOrderCode('chs-2601a9');
  assert.equal(validChs.valid, true);
  assert.equal(validChs.normalizedCode, 'CHS-2601A9');

  const empty = normalizeAndValidateOrderCode('   ');
  assert.equal(empty.valid, false);
  assert.ok(empty.error);

  const invalid = normalizeAndValidateOrderCode('ORDER-123');
  assert.equal(invalid.valid, false);
  assert.ok(invalid.error);
});
