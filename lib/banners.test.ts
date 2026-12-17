import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PROMO_BANNERS,
  isSafeBannerHref,
  isSafeBannerImageUrl,
  sanitizeBannerPayload,
} from './banners';
import { buildWhatsAppSaveTrackingLink } from './tracking';

test('DEFAULT_PROMO_BANNERS contains all 4 active storefront slides with safe relative CTA hrefs', () => {
  assert.equal(DEFAULT_PROMO_BANNERS.length, 4);
  for (const banner of DEFAULT_PROMO_BANNERS) {
    assert.equal(banner.isActive, true);
    assert.equal(isSafeBannerHref(banner.ctaHref), true);
    assert.equal(isSafeBannerImageUrl(banner.imageUrl), true);
  }
});

test('isSafeBannerHref and sanitizeBannerPayload block open redirects and XSS payloads', () => {
  assert.equal(isSafeBannerHref('/menu'), true);
  assert.equal(isSafeBannerHref('/#loyalty-card'), true);
  assert.equal(isSafeBannerHref('//evil.com'), false);
  assert.equal(isSafeBannerHref('https://evil.com'), false);
  assert.equal(isSafeBannerHref('javascript:alert(1)'), false);

  const sanitized = sanitizeBannerPayload({
    title: '<script>alert(1)</script>Promo Matcha',
    subtitle: 'Nikmati matcha segar setiap hari.',
    badge: 'BARU',
    ctaLabel: 'Pesan',
    ctaHref: '//evil.com',
    imageUrl: '/images/noncoffee-matcha-latte.jpg',
    sortOrder: 2,
    isActive: true,
  });

  assert.equal(sanitized.ok, true);
  if (sanitized.ok) {
    assert.doesNotMatch(sanitized.banner.title, /<script>/i);
    assert.equal(sanitized.banner.ctaHref, '/menu');
  }
});

test('buildWhatsAppSaveTrackingLink encodes orderCode and tracking URL cleanly', () => {
  const link = buildWhatsAppSaveTrackingLink(
    'https://chescoffe.id/track/CHES-8492A',
    'ches-8492a'
  );
  assert.match(link, /^https:\/\/wa\.me\/\?text=/);
  const decoded = decodeURIComponent(link.split('?text=')[1]);
  assert.match(decoded, /CHES-8492A/);
  assert.match(decoded, /https:\/\/chescoffe\.id\/track\/CHES-8492A/);
});
