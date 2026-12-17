import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOrderItemSummaryText,
  loadOrderHistoryFromStorage,
  MAX_ORDER_HISTORY_ITEMS,
  mergeOrderHistories,
  ORDER_HISTORY_STORAGE_KEY,
  removeOrderHistoryEntry,
  saveOrderHistoryEntry,
  updateOrderHistoryStatus,
} from '@/lib/order-history';

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    hasKey: (k: string) => store.has(k),
  };
}

test('order history stores newest first, deduplicates orderCode, and caps at 15 entries', () => {
  const storage = createMemoryStorage();

  for (let i = 1; i <= 18; i += 1) {
    const code = `CHES-00${String(i).padStart(2, '0')}A`;
    saveOrderHistoryEntry(
      {
        orderCode: code,
        createdAt: new Date(1700000000000 + i * 60000).toISOString(),
        totalAmount: 25000 + i * 1000,
        itemSummary: `1x Es Kopi Aren #${i}`,
        paymentMethod: 'qris',
        status: 'MENUNGGU',
      },
      storage
    );
  }

  assert.ok(storage.hasKey(ORDER_HISTORY_STORAGE_KEY));
  const list = loadOrderHistoryFromStorage(storage);
  assert.equal(list.length, MAX_ORDER_HISTORY_ITEMS);
  assert.equal(list[0].orderCode, 'CHES-0018A');
  assert.equal(list[14].orderCode, 'CHES-0004A');

  // Updating status works cleanly
  updateOrderHistoryStatus('CHES-0018A', 'SELESAI', storage);
  const updated = loadOrderHistoryFromStorage(storage);
  assert.equal(updated[0].status, 'SELESAI');

  // Removing a single completed order leaves the rest intact
  removeOrderHistoryEntry('CHES-0018A', storage);
  const afterRemove = loadOrderHistoryFromStorage(storage);
  assert.equal(afterRemove.length, 14);
  assert.equal(afterRemove[0].orderCode, 'CHES-0017A');
});

test('mergeOrderHistories overrides stale local status with cloud orders and sorts newest first', () => {
  const merged = mergeOrderHistories(
    [
      {
        orderCode: 'CHES-AAA11',
        createdAt: '2026-12-01T10:00:00.000Z',
        totalAmount: 30000,
        itemSummary: '1x Aren Latte',
        paymentMethod: 'qris',
        status: 'MENUNGGU',
      },
    ],
    [
      {
        orderCode: 'CHES-AAA11',
        createdAt: '2026-12-01T10:00:00.000Z',
        totalAmount: 30000,
        itemSummary: '1x Aren Latte',
        paymentMethod: 'qris',
        status: 'KURIR_JALAN',
      },
      {
        orderCode: 'CHES-BBB22',
        createdAt: '2026-12-02T10:00:00.000Z',
        totalAmount: 45000,
        itemSummary: '2x Matcha Latte',
        paymentMethod: 'cod',
        status: 'DIBUAT',
      },
    ]
  );

  assert.equal(merged.length, 2);
  assert.equal(merged[0].orderCode, 'CHES-BBB22');
  assert.equal(merged[1].status, 'KURIR_JALAN');
});

test('buildOrderItemSummaryText formats compact multi-item summary safely', () => {
  const summary = buildOrderItemSummaryText([
    { product_name: 'Es Kopi Aren', quantity: 2 },
    { product_name: 'Matcha <script>alert(1)</script>', quantity: 1 },
    { product_name: 'Americano', quantity: 1 },
    { product_name: 'Literan Aren', quantity: 1 },
  ]);
  assert.doesNotMatch(summary, /<script>/);
  assert.match(summary, /\+1 lainnya$/);
});
