import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeProfileUpdatePayload } from './profile-update';

test('sanitizeProfileUpdatePayload allows valid buyer fields and strictly strips sensitive loyalty/admin fields', () => {
  const result = sanitizeProfileUpdatePayload({
    displayName: '  Budi <b>Santoso</b>  ',
    phone: '081234567890',
    address: 'Jl. Raya Cisauk No. 12',
    landmark: 'Pagar hijau dekat taman',
    savedLat: -6.3786351234,
    savedLng: 106.6335019876,
    photoURL: 'https://api.dicebear.com/9.x/adventurer-neutral/svg?seed=budi',
    // Attempted privilege/loyalty tampering — must NEVER be included
    stamps: 99,
    freeDrinksAvailable: 50,
    welcomeBonusClaimed: true,
    welcomeClaimed: true,
    isBlacklisted: false,
    isAdmin: true,
    role: 'superadmin',
  });

  assert.equal(result.ok, true);
  if (!result.ok) return;

  assert.equal(result.data.displayName, 'Budi Santoso');
  assert.equal(result.data.phone, '081234567890');
  assert.equal(result.data.address, 'Jl. Raya Cisauk No. 12');
  assert.equal(result.data.savedLat, -6.378635);
  assert.equal(result.data.savedLng, 106.633502);

  const keys = Object.keys(result.data);
  assert.equal(keys.includes('stamps'), false);
  assert.equal(keys.includes('freeDrinksAvailable'), false);
  assert.equal(keys.includes('welcomeBonusClaimed'), false);
  assert.equal(keys.includes('welcomeClaimed'), false);
  assert.equal(keys.includes('isBlacklisted'), false);
  assert.equal(keys.includes('isAdmin'), false);
  assert.equal(keys.includes('role'), false);
});

test('sanitizeProfileUpdatePayload rejects invalid WhatsApp numbers, short names, and unsafe photoURLs', () => {
  const badName = sanitizeProfileUpdatePayload({ displayName: 'A' });
  assert.equal(badName.ok, false);

  const badPhone = sanitizeProfileUpdatePayload({ phone: '12345' });
  assert.equal(badPhone.ok, false);

  const badPhoto = sanitizeProfileUpdatePayload({
    photoURL: 'javascript:alert(1)',
  });
  assert.equal(badPhoto.ok, false);

  const onlyTampered = sanitizeProfileUpdatePayload({
    stamps: 10,
    welcomeClaimed: true,
  });
  assert.equal(onlyTampered.ok, false);
});
