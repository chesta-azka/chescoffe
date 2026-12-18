import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAdminPushPayload,
  extractInvalidFcmTokenDocIds,
  isInvalidFcmTokenErrorCode,
} from './sendAdminPush';

test('buildAdminPushPayload formats Chescoffe COD and QRIS push notifications cleanly', () => {
  const cod = buildAdminPushPayload({
    orderCode: 'CHES-8821',
    grandTotal: 42000,
    customerName: 'Raka',
    paymentMethod: 'cod',
    itemCount: 2,
    fulfillmentType: 'delivery',
  });

  assert.equal(cod.title, 'Orderan Baru Chescoffe!');
  assert.match(cod.body, /#CHES-8821/);
  assert.match(cod.body, /42\.000/);
  assert.match(cod.body, /COD/);
  assert.match(cod.body, /Raka/);
  assert.equal(cod.url, '/admin');
  assert.equal(cod.data.orderCode, 'CHES-8821');
  assert.equal(cod.data.url, '/admin');

  const qris = buildAdminPushPayload({
    orderCode: '#CHES-9910',
    grandTotal: 85000,
    paymentMethod: 'qris',
  });
  assert.match(qris.body, /#CHES-9910/);
  assert.match(qris.body, /QRIS Lunas/);
  assert.equal(qris.data.orderCode, 'CHES-9910');
});

test('extractInvalidFcmTokenDocIds flags dead/unregistered tokens and keeps healthy or transient-error tokens', () => {
  const entries = [
    { docId: 'doc-ok', token: 'token-1' },
    { docId: 'doc-unregistered', token: 'token-2' },
    { docId: 'doc-invalid', token: 'token-3' },
    { docId: 'doc-transient', token: 'token-4' },
    { docId: 'doc-mismatched', token: 'token-5' },
  ];

  const responses = [
    { success: true },
    {
      success: false,
      error: { code: 'messaging/registration-token-not-registered' },
    },
    {
      success: false,
      error: { code: 'messaging/invalid-registration-token' },
    },
    {
      success: false,
      error: { code: 'messaging/internal-error' },
    },
    {
      success: false,
      error: { code: 'messaging/mismatched-credential' },
    },
  ];

  const invalid = extractInvalidFcmTokenDocIds(entries, responses);
  assert.deepEqual(invalid, [
    'doc-unregistered',
    'doc-invalid',
    'doc-mismatched',
  ]);
  assert.equal(isInvalidFcmTokenErrorCode('messaging/internal-error'), false);
  assert.equal(
    isInvalidFcmTokenErrorCode('messaging/registration-token-not-registered'),
    true
  );
});
