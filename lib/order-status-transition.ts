import type { OrderStatus } from '@/types';

export const ORDER_CODE_PATTERN = /^(CHES|CHS)-[A-Z0-9]{4,10}$/;

export const ALLOWED_ADMIN_STATUSES: ReadonlySet<OrderStatus> = new Set([
  'BELUM_BAYAR',
  'PENDING_COD',
  'CONFIRMED_COD',
  'MENUNGGU',
  'DITERIMA',
  'DIBUAT',
  'SIAP_ANTAR',
  'SIAP_DIAMBIL',
  'DITERIMA_KURIR',
  'KURIR_JALAN',
  'SELESAI',
  'DIBATALKAN',
  'CANCELLED',
  'EXPIRED',
  'PERLU_CEK_ADMIN',
  'STOK_HABIS_REFUND',
  'MENUNGGU_PEMBAYARAN',
  'PESANAN_MASUK',
  'LAGI_DIPACK',
  'SEDANG_DIRACIK',
  'DIANTAR_KURIR',
]);

const TERMINAL_STATUSES: ReadonlySet<string> = new Set([
  'SELESAI',
  'DIBATALKAN',
  'CANCELLED',
  'EXPIRED',
  'STOK_HABIS_REFUND',
  'completed',
  'cancelled',
]);

function getStageRank(status: string): number {
  switch (status) {
    case 'BELUM_BAYAR':
    case 'PENDING_COD':
    case 'MENUNGGU':
    case 'MENUNGGU_PEMBAYARAN':
    case 'pending_payment':
    case 'PERLU_CEK_ADMIN':
      return 0;
    case 'PAID':
    case 'CONFIRMED_COD':
    case 'DITERIMA':
    case 'PESANAN_MASUK':
    case 'confirmed':
      return 1;
    case 'DIBUAT':
    case 'LAGI_DIPACK':
    case 'SEDANG_DIRACIK':
    case 'brewing':
      return 2;
    case 'SIAP_ANTAR':
    case 'SIAP_DIAMBIL':
    case 'DITERIMA_KURIR':
    case 'ready_for_pickup':
      return 3;
    case 'KURIR_JALAN':
    case 'DIANTAR_KURIR':
    case 'on_delivery':
      return 4;
    case 'SELESAI':
    case 'completed':
      return 5;
    default:
      return -1;
  }
}

export interface TransitionValidationResult {
  valid: boolean;
  reason?: string;
}

/**
 * Validates that an admin status transition is logically safe:
 * - Rejects unknown statuses
 * - Allows idempotent re-application of the same status
 * - Prevents mutating orders already in terminal states (SELESAI / DIBATALKAN / CANCELLED / EXPIRED / STOK_HABIS_REFUND)
 * - Allows forward progression across the 4-phase pipeline (DIBUAT -> SIAP_ANTAR/SIAP_DIAMBIL -> KURIR_JALAN -> SELESAI)
 * - Allows admin emergency cancellation / refund from non-terminal states
 */
export function validateAdminStatusTransition(
  currentStatus: string,
  nextStatus: OrderStatus | string
): TransitionValidationResult {
  if (!ALLOWED_ADMIN_STATUSES.has(nextStatus as OrderStatus)) {
    return { valid: false, reason: 'Status pesanan tidak dikenali.' };
  }

  if (currentStatus === nextStatus) {
    return { valid: true };
  }

  if (TERMINAL_STATUSES.has(currentStatus)) {
    return {
      valid: false,
      reason: `Pesanan berstatus ${currentStatus} sudah final dan tidak dapat diubah lagi.`,
    };
  }

  if (
    nextStatus === 'DIBATALKAN' ||
    nextStatus === 'CANCELLED' ||
    nextStatus === 'STOK_HABIS_REFUND' ||
    nextStatus === 'EXPIRED'
  ) {
    return { valid: true };
  }

  const currentRank = getStageRank(currentStatus);
  const nextRank = getStageRank(nextStatus);

  if (currentRank < 0 || nextRank < 0) {
    return { valid: true };
  }

  if (nextRank < currentRank) {
    return {
      valid: false,
      reason: `Status tidak dapat dimundurkan dari ${currentStatus} ke ${nextStatus}.`,
    };
  }

  return { valid: true };
}

export function isSafeDeliveryProofPhoto(
  candidate: unknown
): candidate is string {
  if (typeof candidate !== 'string') return false;
  const trimmed = candidate.trim();
  if (!trimmed || trimmed.length > 350000) return false;
  if (
    /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)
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
