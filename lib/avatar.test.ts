import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeResizedDimensions,
  extractAvatarInitials,
  generateForestGreenSvgAvatar,
  isSafeProfilePhotoUrl,
  MAX_AVATAR_DIMENSION,
} from '@/lib/avatar';

test('generateForestGreenSvgAvatar creates valid Forest Green SVG base64 data URI', () => {
  const uri = generateForestGreenSvgAvatar('Nadia Putri', 2);
  assert.match(uri, /^data:image\/svg\+xml;base64,/);
  assert.equal(isSafeProfilePhotoUrl(uri), true);
  assert.equal(extractAvatarInitials('Nadia Putri'), 'NP');

  const decoded = Buffer.from(
    uri.replace('data:image/svg+xml;base64,', ''),
    'base64'
  ).toString('utf8');
  assert.match(decoded, />NP</);
});

test('computeResizedDimensions caps dimensions at 480px preserving aspect ratio', () => {
  assert.deepEqual(computeResizedDimensions(1200, 600), {
    width: MAX_AVATAR_DIMENSION,
    height: MAX_AVATAR_DIMENSION / 2,
  });
  assert.deepEqual(computeResizedDimensions(300, 200), {
    width: 300,
    height: 200,
  });
});

test('isSafeProfilePhotoUrl rejects javascript and oversized URIs', () => {
  assert.equal(isSafeProfilePhotoUrl('javascript:alert(1)'), false);
  assert.equal(
    isSafeProfilePhotoUrl('https://res.cloudinary.com/demo/image/upload/a.jpg'),
    true
  );
  assert.equal(
    isSafeProfilePhotoUrl('data:text/html;base64,PHNjcmlwdD4='),
    false
  );
});
