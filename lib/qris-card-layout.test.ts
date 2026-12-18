import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildQrisDownloadFilename,
  formatQrisCurrency,
  formatQrisDeadlineLabel,
  formatQrisOrderCodeLabel,
  isAllowedQrisImageProxyUrl,
  QRIS_BRAND_COLORS,
  QRIS_CARD_HEIGHT,
  QRIS_CARD_WIDTH,
} from './qris-card-layout';

test('QRIS card canvas uses crisp 1080x1440 dimensions and Darker Forest brand colors', () => {
  assert.equal(QRIS_CARD_WIDTH, 1080);
  assert.equal(QRIS_CARD_HEIGHT, 1440);
  assert.equal(QRIS_BRAND_COLORS.forest, '#003D29');
  assert.equal(QRIS_BRAND_COLORS.accent, '#E6F2EE');
  assert.equal(QRIS_BRAND_COLORS.canvas, '#F5F7F6');
});

test('buildQrisDownloadFilename produces Chescoffe-QRIS-[orderCode].png safely', () => {
  assert.equal(
    buildQrisDownloadFilename('CHES-8472'),
    'Chescoffe-QRIS-CHES-8472.png'
  );
  assert.equal(
    buildQrisDownloadFilename('#CHES-9901'),
    'Chescoffe-QRIS-CHES-9901.png'
  );
  assert.equal(
    buildQrisDownloadFilename('../CHES 123/evil'),
    'Chescoffe-QRIS-CHES-123-evil.png'
  );
  assert.equal(buildQrisDownloadFilename(''), 'Chescoffe-QRIS-ORDER.png');
});

test('formatQrisOrderCodeLabel and formatQrisCurrency render tabular-ready strings', () => {
  assert.equal(formatQrisOrderCodeLabel('CHES-1029'), '#CHES-1029');
  assert.equal(formatQrisOrderCodeLabel('##CHES-1029'), '#CHES-1029');
  assert.equal(formatQrisCurrency(42317), 'Rp 42.317');
  assert.equal(formatQrisCurrency(0), 'Rp 0');
  assert.equal(formatQrisCurrency(-500), 'Rp 0');
});

test('formatQrisDeadlineLabel formats ISO timestamps in WIB and gracefully falls back', () => {
  const formatted = formatQrisDeadlineLabel('2026-06-15T07:30:00.000Z');
  assert.match(formatted, /14:30 WIB/);
  assert.equal(
    formatQrisDeadlineLabel(null),
    'Berlaku 15 menit sejak pesanan dibuat'
  );
  assert.equal(
    formatQrisDeadlineLabel('invalid-date'),
    'Berlaku 15 menit sejak pesanan dibuat'
  );
});

test('isAllowedQrisImageProxyUrl enforces HTTPS allowlist and blocks SSRF targets', () => {
  assert.equal(
    isAllowedQrisImageProxyUrl('https://rbpay.web.id/qris/img/abc.png'),
    true
  );
  assert.equal(
    isAllowedQrisImageProxyUrl('https://cdn.rbpay.web.id/qr/123.png'),
    true
  );
  assert.equal(
    isAllowedQrisImageProxyUrl(
      'https://custom-pay.example.com/qr.png',
      'custom-pay.example.com'
    ),
    true
  );

  // Blocked SSRF / unsafe URLs
  assert.equal(
    isAllowedQrisImageProxyUrl('http://rbpay.web.id/qris/img/abc.png'),
    false
  );
  assert.equal(isAllowedQrisImageProxyUrl('https://127.0.0.1/secret'), false);
  assert.equal(
    isAllowedQrisImageProxyUrl('https://169.254.169.254/latest/meta-data/'),
    false
  );
  assert.equal(isAllowedQrisImageProxyUrl('https://localhost/admin'), false);
  assert.equal(
    isAllowedQrisImageProxyUrl('https://evil.attacker.example/qr.png'),
    false
  );
  assert.equal(
    isAllowedQrisImageProxyUrl('https://user:pass@rbpay.web.id/qr.png'),
    false
  );
});
