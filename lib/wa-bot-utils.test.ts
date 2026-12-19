import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ADMIN_EMAIL,
  isClientAdminEmail,
  isSuperAdminEmail,
  parseAdminEmailList,
} from './auth/admin-config';
import {
  parseAdminVariantsPayload,
  parseFreePriceString,
  sanitizeNumericDigits,
} from './product-variants';
import {
  formatPairingCodeDisplay,
  normalizeBotPairingPhone,
} from './wa-bot-utils';

describe('Admin email authorization for chestacoffe@gmail.com', () => {
  it('always retains chestacoffe@gmail.com even when env overrides list', () => {
    const list = parseAdminEmailList('other-admin@example.com, manager@chescoffe.id');
    assert.ok(list.includes(DEFAULT_ADMIN_EMAIL));
    assert.ok(list.includes('other-admin@example.com'));
    assert.ok(list.includes('manager@chescoffe.id'));
  });

  it('matches primary owner email case-insensitively with whitespace', () => {
    assert.equal(isSuperAdminEmail('  CHESTACOFFE@GMAIL.COM  '), true);
    assert.equal(isClientAdminEmail('ChestaCoffe@gmail.com'), true);
    assert.equal(isSuperAdminEmail('customer@gmail.com'), false);
    assert.equal(isSuperAdminEmail(null), false);
  });
});

describe('Free-pricing numeric helpers & admin variant parser', () => {
  it('strips non-digit characters cleanly without cursor issues', () => {
    assert.equal(sanitizeNumericDigits('Rp 12.345'), '12345');
    assert.equal(sanitizeNumericDigits('0'), '0');
    assert.equal(sanitizeNumericDigits('abc'), '');
  });

  it('allows any integer price >= 0 including Rp 0 and odd prices', () => {
    assert.equal(parseFreePriceString('0'), 0);
    assert.equal(parseFreePriceString('1234'), 1234);
    assert.equal(parseFreePriceString('2500'), 2500);
    assert.equal(parseFreePriceString('18500'), 18500);
    assert.equal(parseFreePriceString(''), null);
  });

  it('accepts price 0 and non-500 multiples in parseAdminVariantsPayload', () => {
    const parsed = parseAdminVariantsPayload([
      {
        id: 'cup',
        type: 'CUP',
        label: 'Cup Gratis Promo',
        price: 0,
        hpp: 0,
        stock: 20,
        isAvailable: true,
      },
      {
        id: '250ml',
        type: 'BOTTLE_250',
        label: 'Botol 250ml',
        price: 1234,
        hpp: 500,
        stock: 15,
        isAvailable: true,
      },
    ]);

    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.equal(parsed.publicVariants[0].price, 0);
      assert.equal(parsed.publicVariants[1].price, 1234);
      assert.equal(parsed.lowestAvailablePrice, 0);
    }
  });
});

describe('WA Bot pairing phone & code formatting', () => {
  it('normalizes 08xxx, 8xxx, +628xxx, and 628xxx to canonical 628xxx digits', () => {
    assert.equal(normalizeBotPairingPhone('081234567890'), '6281234567890');
    assert.equal(normalizeBotPairingPhone('+62 812-3456-7890'), '6281234567890');
    assert.equal(normalizeBotPairingPhone('81234567890'), '6281234567890');
    assert.equal(normalizeBotPairingPhone('6281234567890'), '6281234567890');
    assert.equal(normalizeBotPairingPhone('12345'), null);
    assert.equal(normalizeBotPairingPhone(''), null);
  });

  it('formats 8-character pairing codes as XXXX - XXXX', () => {
    assert.equal(formatPairingCodeDisplay('abcd1234'), 'ABCD - 1234');
    assert.equal(formatPairingCodeDisplay('ab12-cd34'), 'AB12 - CD34');
    assert.equal(formatPairingCodeDisplay(''), null);
    assert.equal(formatPairingCodeDisplay(null), null);
  });
});
