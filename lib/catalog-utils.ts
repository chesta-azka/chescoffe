import type { Product, ProductCategory } from '@/types';

export type CatalogCategoryFilter = 'Semua' | ProductCategory;

export const CATALOG_CATEGORIES: CatalogCategoryFilter[] = [
  'Semua',
  'Coffee',
  'Non-Coffee',
  'Literan',
];

export function getFeaturedProducts(products: Product[], limit = 4): Product[] {
  const featured = products
    .filter((product) => product.is_featured)
    .sort((a, b) => a.sort_order - b.sort_order);

  if (featured.length > 0) {
    return featured.slice(0, limit);
  }

  return [...products]
    .sort((a, b) => a.sort_order - b.sort_order)
    .slice(0, limit);
}

export function filterCatalogProducts(
  products: Product[],
  category: CatalogCategoryFilter,
  searchQuery: string
): Product[] {
  const normalizedQuery = searchQuery.trim().toLowerCase();

  return products
    .filter((product) => {
      if (category !== 'Semua' && product.category !== category) {
        return false;
      }
      if (!normalizedQuery) {
        return true;
      }
      const variantLabels = Array.isArray(product.variants)
        ? product.variants.map((v) => `${v.label} ${v.id}`).join(' ')
        : '';
      const searchableText =
        `${product.name} ${product.description} ${product.category} ${variantLabels}`.toLowerCase();
      return searchableText.includes(normalizedQuery);
    })
    .sort((a, b) => a.sort_order - b.sort_order);
}

export interface OrderCodeValidationResult {
  valid: boolean;
  normalizedCode: string;
  error: string | null;
}

const ORDER_CODE_PATTERN = /^(CHES|CHS)-[A-Z0-9]{4,10}$/;

export function normalizeAndValidateOrderCode(
  rawInput: string
): OrderCodeValidationResult {
  const cleaned = rawInput.trim().toUpperCase().replace(/\s+/g, '');

  if (!cleaned) {
    return {
      valid: false,
      normalizedCode: '',
      error: 'Masukkan kode pesanan terlebih dahulu (contoh: CHES-8492A).',
    };
  }

  if (!ORDER_CODE_PATTERN.test(cleaned)) {
    return {
      valid: false,
      normalizedCode: cleaned,
      error: 'Format kode tidak valid. Gunakan format seperti CHES-8492A.',
    };
  }

  return {
    valid: true,
    normalizedCode: cleaned,
    error: null,
  };
}
