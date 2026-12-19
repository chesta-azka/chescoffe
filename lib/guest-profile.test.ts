import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateFreeDrinkDiscount,
  COD_MAX_AMOUNT,
  evaluateCodEligibility,
  GUEST_PROFILE_STORAGE_KEY,
  loadGuestProfileFromStorage,
  saveGuestProfileToStorage,
} from '@/lib/guest-profile';

test('guest profile auto-save and hydrate roundtrip cleanly using chescoffe_guest_profile key', () => {
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };

  const saved = saveGuestProfileToStorage(
    {
      name: 'Budi Santoso',
      phone: '081234567890',
      address: 'Perumahan Cisauk Indah Blok C2 No. 8',
      landmark: 'Pagar hitam sebelah warung',
      lat: -6.378635,
      lng: 106.633501,
    },
    mockStorage
  );

  assert.equal(saved, true);
  assert.ok(store.has(GUEST_PROFILE_STORAGE_KEY));

  const loaded = loadGuestProfileFromStorage(mockStorage);
  assert.deepEqual(loaded, {
    name: 'Budi Santoso',
    phone: '081234567890',
    address: 'Perumahan Cisauk Indah Blok C2 No. 8',
    landmark: 'Pagar hitam sebelah warung',
    lat: -6.378635,
    lng: 106.633501,
  });
});

test('evaluateCodEligibility enforces cod_blacklist and configurable max COD amount (default Rp 75.000)', () => {
  assert.equal(COD_MAX_AMOUNT, 75000);

  const blocked = evaluateCodEligibility({ grandTotal: 35000, isBlocked: true });
  assert.equal(blocked.eligible, false);
  assert.equal(blocked.reason, 'blocked');
  assert.match(blocked.message, /wajib pembayaran di awal/i);

  const over = evaluateCodEligibility({ grandTotal: 80000 });
  assert.equal(over.eligible, false);
  assert.equal(over.reason, 'over_limit');
  assert.match(over.message, /75\.000/);

  const boundary = evaluateCodEligibility({ grandTotal: 75000 });
  assert.equal(boundary.eligible, true);
  assert.equal(boundary.reason, 'ok');

  const customLimitOk = evaluateCodEligibility({ grandTotal: 90000, maxAmount: 100000 });
  assert.equal(customLimitOk.eligible, true);
  assert.equal(customLimitOk.maxAmount, 100000);
});

test('calculateFreeDrinkDiscount deducts 1 beverage unit price only when voucher is available and toggled on', () => {
  const items = [
    { unit_price: 28000, quantity: 1, category: 'Coffee' },
    { unit_price: 32000, quantity: 2, category: 'Coffee' },
  ];

  assert.equal(calculateFreeDrinkDiscount(items, 0, true), 0);
  assert.equal(calculateFreeDrinkDiscount(items, 2, false), 0);
  assert.equal(calculateFreeDrinkDiscount(items, 1, true), 32000);
});
