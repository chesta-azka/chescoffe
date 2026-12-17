import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  isPaidWebhookStatus,
  isSafeQrisImageSource,
  resolveSafeRbpayUrl,
  verifyRbpayWebhookSignature,
} from './rbpay';

test('verifyRbpayWebhookSignature validates HMAC-SHA256 in constant time', () => {
  const secret = 'rbpay-test-webhook-secret-2026';
  const body = JSON.stringify({ merchant_ref: 'CHES-8492A', status: 'PAID' });
  const validSig = crypto
    .createHmac('sha256', secret)
    .update(body, 'utf8')
    .digest('hex');

  assert.equal(verifyRbpayWebhookSignature(body, validSig, secret), true);
  assert.equal(
    verifyRbpayWebhookSignature(body, `sha256=${validSig}`, secret),
    true
  );
  assert.equal(
    verifyRbpayWebhookSignature(body + ' ', validSig, secret),
    false
  );
  assert.equal(
    verifyRbpayWebhookSignature(body, validSig, 'wrong-secret'),
    false
  );
  assert.equal(verifyRbpayWebhookSignature(body, null, secret), false);
  assert.equal(verifyRbpayWebhookSignature(body, validSig, undefined), false);
});

test('isPaidWebhookStatus detects PAID and LUNAS only', () => {
  assert.equal(isPaidWebhookStatus('PAID'), true);
  assert.equal(isPaidWebhookStatus('lunas'), true);
  assert.equal(isPaidWebhookStatus('SETTLED'), true);
  assert.equal(isPaidWebhookStatus('PENDING'), false);
  assert.equal(isPaidWebhookStatus('EXPIRED'), false);
  assert.equal(isPaidWebhookStatus(null), false);
});

test('resolveSafeRbpayUrl enforces https and rbpay.web.id domain allowlist', () => {
  assert.equal(
    resolveSafeRbpayUrl(),
    'https://rbpay.web.id/api/v1/transaction/create'
  );
  assert.equal(
    resolveSafeRbpayUrl('https://api.rbpay.web.id', '/v2/qris'),
    'https://api.rbpay.web.id/v2/qris'
  );
  assert.throws(() => resolveSafeRbpayUrl('http://rbpay.web.id'));
  assert.throws(() => resolveSafeRbpayUrl('https://127.0.0.1/admin'));
  assert.throws(() => resolveSafeRbpayUrl('https://evil.example.com'));
});

test('isSafeQrisImageSource allows https URLs and base64 PNG/JPEG/WEBP images only', () => {
  assert.equal(
    isSafeQrisImageSource('data:image/png;base64,iVBORw0KGgoAAAANSUhEUg=='),
    true
  );
  assert.equal(
    isSafeQrisImageSource('https://rbpay.web.id/qris/TRX-123.png'),
    true
  );
  assert.equal(isSafeQrisImageSource('data:text/html;base64,PHNjcmlwdD4='), false);
  assert.equal(isSafeQrisImageSource('javascript:alert(1)'), false);
  assert.equal(isSafeQrisImageSource('http://rbpay.web.id/qris.png'), false);
});
