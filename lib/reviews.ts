import type { PublicCustomerReview } from '@/types';
import { sanitizeTextInput } from './security';
import { isValidOrderCodeFormat, maskCustomerName } from './tracking';

export const MAX_REVIEW_COMMENT_LENGTH = 300;
export const MIN_REVIEW_COMMENT_LENGTH = 3;

export interface ReviewValidationResult {
  valid: boolean;
  error?: string;
  orderCode?: string;
  rating?: number;
  comment?: string;
}

export interface ReviewSummaryStats {
  totalReviews: number;
  averageRating: number;
}

export function isValidReviewPhotoUrl(candidate: unknown): candidate is string {
  if (typeof candidate !== 'string') return false;
  const trimmed = candidate.trim();
  if (!trimmed || trimmed.length > 260000) return false;
  if (
    /^data:image\/(jpeg|jpg|png|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(
      trimmed
    )
  ) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function validateReviewInput(input: {
  orderCode: unknown;
  rating: unknown;
  comment: unknown;
}): ReviewValidationResult {
  const rawOrderCode =
    typeof input.orderCode === 'string'
      ? input.orderCode.trim().toUpperCase()
      : '';

  if (!isValidOrderCodeFormat(rawOrderCode)) {
    return {
      valid: false,
      error: 'Kode pesanan tidak valid untuk ulasan.',
    };
  }

  const parsedRating = Number(input.rating);
  if (
    !Number.isInteger(parsedRating) ||
    parsedRating < 1 ||
    parsedRating > 5
  ) {
    return {
      valid: false,
      error: 'Pilih rating bintang 1 hingga 5 terlebih dahulu.',
    };
  }

  const sanitizedComment = sanitizeTextInput(
    input.comment,
    MAX_REVIEW_COMMENT_LENGTH
  );

  if (sanitizedComment.length < MIN_REVIEW_COMMENT_LENGTH) {
    return {
      valid: false,
      error: `Ulasan singkat minimal ${MIN_REVIEW_COMMENT_LENGTH} karakter.`,
    };
  }

  return {
    valid: true,
    orderCode: rawOrderCode,
    rating: parsedRating,
    comment: sanitizedComment,
  };
}

export function sanitizePublicReview(
  raw: Record<string, unknown>,
  fallbackOrderCode = ''
): PublicCustomerReview | null {
  const orderCode =
    typeof raw.orderCode === 'string' && raw.orderCode.trim()
      ? raw.orderCode.trim().toUpperCase()
      : fallbackOrderCode;

  if (!isValidOrderCodeFormat(orderCode)) return null;

  const rating = Number(raw.rating ?? 0);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return null;

  const comment = sanitizeTextInput(raw.comment, MAX_REVIEW_COMMENT_LENGTH);
  if (!comment) return null;

  const maskedName =
    typeof raw.maskedName === 'string' && raw.maskedName.trim()
      ? sanitizeTextInput(raw.maskedName, 100)
      : maskCustomerName(
          typeof raw.customerName === 'string' ? raw.customerName : 'Pelanggan'
        );

  const createdAtMs =
    typeof raw.createdAtMs === 'number' && Number.isFinite(raw.createdAtMs)
      ? raw.createdAtMs
      : Date.now();

  const photoURL = isValidReviewPhotoUrl(raw.photoURL)
    ? raw.photoURL.trim()
    : null;

  return {
    orderCode,
    maskedName,
    rating,
    comment,
    photoURL,
    createdAtMs,
  };
}

export function summarizeReviews(
  reviews: ReadonlyArray<Pick<PublicCustomerReview, 'rating'>>
): ReviewSummaryStats {
  if (!Array.isArray(reviews) || reviews.length === 0) {
    return { totalReviews: 0, averageRating: 0 };
  }

  const validRatings = reviews
    .map((r) => Number(r.rating))
    .filter((n) => Number.isFinite(n) && n >= 1 && n <= 5);

  if (validRatings.length === 0) {
    return { totalReviews: 0, averageRating: 0 };
  }

  const sum = validRatings.reduce((acc, n) => acc + n, 0);
  const averageRating = Math.round((sum / validRatings.length) * 10) / 10;

  return {
    totalReviews: validRatings.length,
    averageRating,
  };
}
