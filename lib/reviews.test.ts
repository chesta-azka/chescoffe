import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_REVIEW_COMMENT_LENGTH,
  summarizeReviews,
  validateReviewInput,
} from '@/lib/reviews';

test('validateReviewInput enforces valid orderCode, 1-5 integer rating, and sanitizes comment', () => {
  const badRating = validateReviewInput({
    orderCode: 'CHES-1234A',
    rating: 6,
    comment: 'Enak banget',
  });
  assert.equal(badRating.valid, false);

  const badCode = validateReviewInput({
    orderCode: 'INVALID',
    rating: 5,
    comment: 'Mantap',
  });
  assert.equal(badCode.valid, false);

  const xssAttempt = validateReviewInput({
    orderCode: 'ches-9988a',
    rating: 5,
    comment: `Kopinya enak <script>alert(1)</script> sekali! ${'a'.repeat(350)}`,
  });
  assert.equal(xssAttempt.valid, true);
  assert.equal(xssAttempt.orderCode, 'CHES-9988A');
  assert.equal(xssAttempt.rating, 5);
  assert.ok((xssAttempt.comment?.length ?? 0) <= MAX_REVIEW_COMMENT_LENGTH);
  assert.doesNotMatch(xssAttempt.comment ?? '', /<script>/i);
});

test('summarizeReviews calculates accurate 1-decimal average rating', () => {
  assert.deepEqual(summarizeReviews([]), { totalReviews: 0, averageRating: 0 });
  const summary = summarizeReviews([
    { rating: 5 },
    { rating: 5 },
    { rating: 4 },
  ]);
  assert.equal(summary.totalReviews, 3);
  assert.equal(summary.averageRating, 4.7);
});
