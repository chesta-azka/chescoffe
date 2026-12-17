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

test('evaluateCodEligibility enforces Login-Only and <= Rp 100.000 Anti-Fiktif policy', () => {
  assert.equal(COD_MAX_AMOUNT, 100000);

  const guest = evaluateCodEligibility(false, 45000);
  assert.equal(guest.eligible, false);
  assert.equal(guest.reason, 'login_required');
  assert.match(guest.message, /Login untuk mengaktifkan COD/i);

  const over = evaluateCodEligibility(true, 105000);
  assert.equal(over.eligible, false);
  assert.equal(over.reason, 'over_limit');
  assert.match(over.message, /100\.000/);

  const boundary = evaluateCodEligibility(true, 100000);
  assert.equal(boundary.eligible, true);
  assert.equal(boundary.reason, 'ok');

  const unverified = evaluateCodEligibility(true, 38000, false);
  assert.equal(unverified.eligible, false);
  assert.equal(unverified.reason, 'verification_required');
  assert.match(unverified.message, /Verifikasi email Anda/i);

  const ok = evaluateCodEligibility(true, 38000, true);
  assert.equal(ok.eligible, true);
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
