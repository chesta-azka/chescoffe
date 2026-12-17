import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_RAW_IMAGE_BYTES,
  MAX_WEBP_UPLOAD_BYTES,
  computeFitWidthDimensions,
  optimizeCloudinaryUrl,
  toWebpFilename,
  validateRawImageFile,
  validateWebpUploadFile,
} from './imageToWebp';

describe('lib/imageToWebp', () => {
  it('rejects raw images larger than 5MB before Canvas processing', () => {
    const tooLarge = validateRawImageFile({
      type: 'image/jpeg',
      size: MAX_RAW_IMAGE_BYTES + 1,
      name: 'photo.jpg',
    });
    assert.equal(tooLarge.ok, false);

    const exactLimit = validateRawImageFile({
      type: 'image/png',
      size: MAX_RAW_IMAGE_BYTES,
      name: 'photo.png',
    });
    assert.equal(exactLimit.ok, true);
  });

  it('rejects non-image raw files', () => {
    const pdf = validateRawImageFile({
      type: 'application/pdf',
      size: 100 * 1024,
      name: 'doc.pdf',
    });
    assert.equal(pdf.ok, false);
  });

  it('strictly enforces image/webp and <= 500KB before Cloudinary upload', () => {
    const jpgUpload = validateWebpUploadFile({
      type: 'image/jpeg',
      size: 120 * 1024,
      name: 'menu.jpg',
    });
    assert.equal(jpgUpload.ok, false);

    const oversizedWebp = validateWebpUploadFile({
      type: 'image/webp',
      size: MAX_WEBP_UPLOAD_BYTES + 10,
      name: 'menu.webp',
    });
    assert.equal(oversizedWebp.ok, false);

    const validWebp = validateWebpUploadFile({
      type: 'image/webp',
      size: 165 * 1024,
      name: 'menu.webp',
    });
    assert.equal(validWebp.ok, true);
  });

  it('normalizes filenames to .webp', () => {
    assert.equal(toWebpFilename('Kopi Susu Gula Aren.JPG'), 'Kopi-Susu-Gula-Aren.webp');
    assert.equal(toWebpFilename(''), 'chescoffe-image.webp');
  });

  it('computes proportional fit-width dimensions without upscaling', () => {
    assert.deepEqual(computeFitWidthDimensions(2000, 1500, 1000), { width: 1000, height: 750 });
    assert.deepEqual(computeFitWidthDimensions(600, 400, 1000), { width: 600, height: 400 });
  });

  it('injects f_webp,q_auto into Cloudinary URLs safely and skips non-Cloudinary URLs', () => {
    const raw = 'https://res.cloudinary.com/demo/image/upload/v1700000000/chescoffe/kopi.jpg';
    assert.equal(
      optimizeCloudinaryUrl(raw),
      'https://res.cloudinary.com/demo/image/upload/f_webp,q_auto/v1700000000/chescoffe/kopi.jpg'
    );

    // Idempotent if already transformed
    const already =
      'https://res.cloudinary.com/demo/image/upload/f_webp,q_auto/v1700000000/chescoffe/kopi.jpg';
    assert.equal(optimizeCloudinaryUrl(already), already);

    // Local & DiceBear URLs untouched
    assert.equal(optimizeCloudinaryUrl('/images/kopi-susu.jpg'), '/images/kopi-susu.jpg');
    const dicebear = 'https://api.dicebear.com/9.x/adventurer-neutral/svg?seed=ches';
    assert.equal(optimizeCloudinaryUrl(dicebear), dicebear);
  });
});
