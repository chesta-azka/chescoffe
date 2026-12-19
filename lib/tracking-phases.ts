import type { OrderStatus } from '@/types';

/**
 * 4-Phase Apple Live Activities model for Chescoffe order tracking:
 * 0 = Fase 1: Sedang Diracik & Cari Kurir Terdekat (DIBUAT / MENUNGGU / DITERIMA)
 * 1 = Fase 2: Hampir Jadi & Kurir Bersiap Ambil (SIAP_ANTAR / DITERIMA_KURIR / SIAP_DIAMBIL,
 *             or smooth sub-phase once >= 60% of 10-min prep window elapses in DIBUAT)
 * 2 = Fase 3: Kurir Ambil & Menuju Lokasimu (KURIR_JALAN)
 * 3 = Fase 4: Pesanan Tiba (SELESAI)
 * -1 = Cancelled / Expired / Refunded
 */
export type LiveActivityPhase = -1 | 0 | 1 | 2 | 3;

export const DEFAULT_PREP_DURATION_MS = 10 * 60 * 1000; // 10 minutes
export const PREP_SUBPHASE_RATIO = 0.6; // 60% -> 6 minutes

export interface LiveActivityPhaseStep {
  phase: 0 | 1 | 2 | 3;
  shortLabel: string;
  pickupShortLabel: string;
}

export const LIVE_ACTIVITY_STEPS: readonly LiveActivityPhaseStep[] = [
  { phase: 0, shortLabel: 'Diracik', pickupShortLabel: 'Diracik' },
  { phase: 1, shortLabel: 'Siap Antar', pickupShortLabel: 'Siap Diambil' },
  { phase: 2, shortLabel: 'Di Jalan', pickupShortLabel: 'Di Gerbang' },
  { phase: 3, shortLabel: 'Tiba', pickupShortLabel: 'Selesai' },
];

export interface LiveActivityPhaseState {
  phase: LiveActivityPhase;
  badgeLabel: string;
  headline: string;
  description: string;
  pickedUpBanner: string | null;
  progressPercent: number;
  showOutletRadar: boolean;
  showCourierReadying: boolean;
  showLiveRouteZoom: boolean;
  showCelebration: boolean;
  isAutoSubPhase: boolean;
}

export function resolveLiveActivityPhase(input: {
  status: OrderStatus | string;
  fulfillmentType?: 'delivery' | 'pickup';
  stageTimestampMs?: number | null;
  nowMs?: number;
  prepDurationMs?: number;
}): LiveActivityPhaseState {
  const isPickup = input.fulfillmentType === 'pickup';
  const rawStatus = String(input.status ?? '').trim();
  const upper = rawStatus.toUpperCase();

  if (
    upper === 'DIBATALKAN' ||
    upper === 'CANCELLED' ||
    upper === 'EXPIRED' ||
    upper === 'STOK_HABIS_REFUND'
  ) {
    return {
      phase: -1,
      badgeLabel: 'Status Dihentikan',
      headline:
        upper === 'EXPIRED'
          ? 'Waktu Pembayaran Berakhir'
          : upper === 'STOK_HABIS_REFUND'
            ? 'Stok Habis · Proses Refund'
            : 'Pesanan Dibatalkan',
      description:
        'Hubungi Admin Chescoffe jika kamu membutuhkan bantuan lebih lanjut.',
      pickedUpBanner: null,
      progressPercent: 0,
      showOutletRadar: false,
      showCourierReadying: false,
      showLiveRouteZoom: false,
      showCelebration: false,
      isAutoSubPhase: false,
    };
  }

  if (upper === 'SELESAI' || upper === 'COMPLETED') {
    return {
      phase: 3,
      badgeLabel: 'Pesanan Tiba',
      headline: isPickup
        ? 'Pesanan Sudah Diambil!'
        : 'Pesanan Tiba di Lokasimu!',
      description:
        'Selamat menikmati racikan segar Chescoffe. Yuk beri rating bintang 5 untuk barista & kurir kami!',
      pickedUpBanner: null,
      progressPercent: 100,
      showOutletRadar: false,
      showCourierReadying: false,
      showLiveRouteZoom: false,
      showCelebration: true,
      isAutoSubPhase: false,
    };
  }

  if (
    upper === 'KURIR_JALAN' ||
    upper === 'DIANTAR_KURIR' ||
    upper === 'ON_DELIVERY'
  ) {
    return {
      phase: 2,
      badgeLabel: 'Live GPS Aktif',
      headline: 'Kurir Menuju Lokasimu',
      description:
        'Kurir resmi Chescoffe sedang mengantar pesananmu secara langsung. Pantau titik biru di peta secara real-time.',
      pickedUpBanner: 'Pesanan sudah diambil kurir!',
      progressPercent: 82,
      showOutletRadar: false,
      showCourierReadying: false,
      showLiveRouteZoom: true,
      showCelebration: false,
      isAutoSubPhase: false,
    };
  }

  if (
    upper === 'SIAP_ANTAR' ||
    upper === 'DITERIMA_KURIR' ||
    upper === 'SIAP_DIAMBIL' ||
    upper === 'READY_FOR_PICKUP'
  ) {
    return {
      phase: 1,
      badgeLabel: isPickup ? 'Siap di Gerbang' : 'Kurir Bersiap',
      headline: isPickup
        ? 'Pesanan Siap Diambil!'
        : 'Hampir Jadi & Kurir Bersiap Ambil',
      description: isPickup
        ? 'Minumanmu sudah siap di Gerbang Cluster. Tekan tombol "Saya Sudah di Gerbang" saat tiba.'
        : 'Minuman hampir jadi! Kurir Chescoffe bersiap mengambil pesananmu.',
      pickedUpBanner: null,
      progressPercent: 56,
      showOutletRadar: false,
      showCourierReadying: true,
      showLiveRouteZoom: false,
      showCelebration: false,
      isAutoSubPhase: false,
    };
  }

  // Smooth sub-phase inside DIBUAT once >= 60% of estimated prep time has elapsed
  const isBrewingStatus =
    upper === 'DIBUAT' ||
    upper === 'LAGI_DIPACK' ||
    upper === 'SEDANG_DIRACIK' ||
    upper === 'BREWING';

  const prepDurationMs =
    typeof input.prepDurationMs === 'number' && input.prepDurationMs > 0
      ? input.prepDurationMs
      : DEFAULT_PREP_DURATION_MS;

  if (
    isBrewingStatus &&
    typeof input.stageTimestampMs === 'number' &&
    Number.isFinite(input.stageTimestampMs) &&
    input.stageTimestampMs > 0 &&
    typeof input.nowMs === 'number' &&
    Number.isFinite(input.nowMs) &&
    input.nowMs - input.stageTimestampMs >= prepDurationMs * PREP_SUBPHASE_RATIO
  ) {
    return {
      phase: 1,
      badgeLabel: isPickup ? 'Hampir Siap' : 'Finishing & Kurir Standby',
      headline: isPickup
        ? 'Pesanan Hampir Siap Diambil'
        : 'Hampir Jadi & Kurir Bersiap Ambil',
      description: isPickup
        ? 'Barista sedang menyelesaikan pengemasan minumanmu agar siap diambil di Gerbang Cluster.'
        : 'Minuman hampir jadi! Kurir Chescoffe bersiap mengambil pesananmu.',
      pickedUpBanner: null,
      progressPercent: 52,
      showOutletRadar: false,
      showCourierReadying: true,
      showLiveRouteZoom: false,
      showCelebration: false,
      isAutoSubPhase: true,
    };
  }

  // Default Phase 0: Waiting payment / Waiting COD WA confirmation / Brewing
  const isUnpaidQris = upper === 'BELUM_BAYAR';
  const isPendingCod = upper === 'PENDING_COD';
  const isConfirmedCod = upper === 'CONFIRMED_COD';
  const isWaiting =
    isUnpaidQris ||
    isPendingCod ||
    upper === 'MENUNGGU' ||
    upper === 'MENUNGGU_PEMBAYARAN' ||
    upper === 'PENDING_PAYMENT';

  return {
    phase: 0,
    badgeLabel: isUnpaidQris
      ? 'Menunggu Pembayaran QRIS'
      : isPendingCod
        ? 'Konfirmasi COD via WA'
        : isConfirmedCod
          ? 'COD Terkonfirmasi'
          : isWaiting
            ? 'Menunggu Konfirmasi'
            : 'Sedang Diracik',
    headline: isUnpaidQris
      ? 'Selesaikan Pembayaran QRIS'
      : isPendingCod
        ? 'Balas YA di WhatsApp'
        : isConfirmedCod
          ? 'Pesanan COD Dikonfirmasi'
          : isWaiting
            ? 'Menunggu Konfirmasi Kedai'
            : isPickup
              ? 'Barista Sedang Meracik Pesananmu'
              : 'Sedang Diracik & Siapkan Kurir',
    description: isPendingCod
      ? 'Cek WhatsApp kamu dan balas YA dalam 15 menit agar pesanan segera diracik.'
      : isConfirmedCod
        ? 'Konfirmasi WhatsApp diterima. Barista akan segera meracik pesananmu.'
        : isWaiting
          ? 'Pesananmu sudah tercatat. Barista akan segera meracik begitu pembayaran terkonfirmasi.'
          : isPickup
            ? 'Barista sedang meracik minumanmu segar sesuai level gula & es pilihanmu...'
            : 'Barista sedang meracik minumanmu & menyiapkan kurir terdekat...',
    pickedUpBanner: null,
    progressPercent: isWaiting ? 16 : 28,
    showOutletRadar: !isPickup,
    showCourierReadying: false,
    showLiveRouteZoom: false,
    showCelebration: false,
    isAutoSubPhase: false,
  };
}
