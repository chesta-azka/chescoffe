'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, MessageSquareQuote, RefreshCw, Star, Trash2 } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { formatOrderTimestamp } from '@/lib/admin-utils';
import { generateForestGreenSvgAvatar } from '@/lib/avatar';
import type { PublicCustomerReview } from '@/types';

export function AdminReviewsTab() {
  const { getIdToken } = useAuth();
  const [reviews, setReviews] = useState<PublicCustomerReview[]>([]);
  const [averageRating, setAverageRating] = useState(0);
  const [totalReviews, setTotalReviews] = useState(0);
  const [loading, setLoading] = useState(true);
  const [deletingCode, setDeletingCode] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchReviewsData = useCallback(async () => {
    const res = await fetch('/api/reviews', { cache: 'no-store' });
    if (!res.ok) throw new Error('Gagal memuat ulasan');
    const data = (await res.json()) as {
      reviews?: PublicCustomerReview[];
      averageRating?: number;
      totalReviews?: number;
    };
    return {
      reviews: Array.isArray(data.reviews) ? data.reviews : [],
      averageRating: Number(data.averageRating ?? 0),
      totalReviews: Number(data.totalReviews ?? 0),
    };
  }, []);

  const loadReviews = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchReviewsData();
      setReviews(data.reviews);
      setAverageRating(data.averageRating);
      setTotalReviews(data.totalReviews);
    } catch {
      setErrorMsg('Gagal memuat daftar ulasan pelanggan.');
    } finally {
      setLoading(false);
    }
  }, [fetchReviewsData]);

  useEffect(() => {
    let cancelled = false;
    fetchReviewsData()
      .then((data) => {
        if (cancelled) return;
        setReviews(data.reviews);
        setAverageRating(data.averageRating);
        setTotalReviews(data.totalReviews);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setErrorMsg('Gagal memuat daftar ulasan pelanggan.');
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [fetchReviewsData]);

  const handleDeleteReview = async (orderCode: string) => {
    setDeletingCode(orderCode);
    setErrorMsg(null);
    try {
      const token = await getIdToken();
      if (!token) {
        setErrorMsg('Sesi admin tidak valid.');
        return;
      }
      const res = await fetch(
        `/api/reviews?orderCode=${encodeURIComponent(orderCode)}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setErrorMsg(err.error || 'Gagal menghapus ulasan.');
        return;
      }
      setReviews((prev) => {
        const next = prev.filter((r) => r.orderCode !== orderCode);
        setTotalReviews(next.length);
        setAverageRating(
          next.length > 0
            ? Math.round(
                (next.reduce((s, r) => s + r.rating, 0) / next.length) * 10
              ) / 10
            : 0
        );
        return next;
      });
    } catch {
      setErrorMsg('Koneksi terputus saat menghapus ulasan.');
    } finally {
      setDeletingCode(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-black/5 rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 shadow-[0_4px_20px_rgba(0,61,41,0.05)]">
        <div className="flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl bg-[#E6F2EE] text-[#003D29] flex items-center justify-center shrink-0">
            <Star className="w-5 h-5 fill-[#003D29]" strokeWidth={1.5} />
          </div>
          <div>
            <p className="text-xs text-[#4B5563]">Rata-Rata Rating Toko</p>
            <div className="flex items-baseline gap-2">
              <span className="font-mono tabular-nums text-2xl font-bold text-[#0A1410]">
                {averageRating > 0 ? averageRating.toFixed(1) : '—'}
              </span>
              <span className="text-xs text-[#4B5563]">
                dari{' '}
                <span className="font-mono tabular-nums font-semibold text-[#0A1410]">
                  {totalReviews}
                </span>{' '}
                ulasan terverifikasi
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadReviews()}
          disabled={loading}
          className="h-9 px-3.5 rounded-xl bg-[#F5F7F6] border border-[#E5E7EB] text-xs font-medium text-[#0A1410] hover:border-[#003D29]/40 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
            strokeWidth={1.5}
          />
          <span>Muat Ulang</span>
        </button>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl bg-[#FEF2F2] border border-[#B91C1C]/25 px-4 py-3 text-xs text-[#B91C1C]"
        >
          {errorMsg}
        </div>
      )}

      {loading ? (
        <div aria-busy="true" aria-label="Menyiapkan ulasan pelanggan" className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="bg-white border border-black/5 rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-full chescoffe-shimmer" />
                  <div className="space-y-1.5">
                    <div className="h-3.5 w-28 rounded-md chescoffe-shimmer" />
                    <div className="h-3 w-20 rounded-md chescoffe-shimmer" />
                  </div>
                </div>
                <div className="h-5 w-16 rounded-md chescoffe-shimmer" />
              </div>
              <div className="h-3.5 w-full rounded-md chescoffe-shimmer" />
              <div className="h-3.5 w-3/4 rounded-md chescoffe-shimmer" />
            </div>
          ))}
        </div>
      ) : reviews.length === 0 ? (
        <div className="bg-white border border-black/5 rounded-2xl p-10 text-center space-y-2.5">
          <div className="w-11 h-11 rounded-xl bg-[#E6F2EE] text-[#003D29] flex items-center justify-center mx-auto">
            <MessageSquareQuote className="w-5 h-5" strokeWidth={1.5} />
          </div>
          <p className="text-sm font-semibold text-[#0A1410]">
            Belum ada ulasan masuk
          </p>
          <p className="text-xs text-[#4B5563]">
            Ulasan akan muncul otomatis ketika pembeli menilai pesanan yang berstatus Selesai.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {reviews.map((review) => {
            const avatar =
              review.photoURL ||
              generateForestGreenSvgAvatar(review.maskedName || review.orderCode);
            return (
              <div
                key={review.orderCode}
                className="bg-white border border-black/5 rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3 shadow-[0_4px_20px_rgba(0,61,41,0.05)]"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={avatar}
                        alt={review.maskedName}
                        className="w-8 h-8 rounded-full object-cover border border-[#E5E7EB] shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#0A1410] truncate">
                          {review.maskedName}
                        </p>
                        <p className="font-mono tabular-nums text-[11px] text-[#4B5563]">
                          {review.orderCode} · {formatOrderTimestamp(review.createdAtMs)}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleDeleteReview(review.orderCode)}
                      disabled={deletingCode === review.orderCode}
                      aria-label={`Hapus ulasan ${review.orderCode}`}
                      className="h-8 px-2.5 rounded-lg bg-[#F5F7F6] border border-[#E5E7EB] text-xs font-medium text-[#B91C1C] hover:bg-[#FEF2F2] disabled:opacity-50 inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      {deletingCode === review.orderCode ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                      )}
                      <span>Hapus</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <Star
                        key={star}
                        className={`w-3.5 h-3.5 ${
                          star <= review.rating
                            ? 'text-[#003D29] fill-[#003D29]'
                            : 'text-[#D1D5DB]'
                        }`}
                        strokeWidth={1.5}
                      />
                    ))}
                  </div>

                  <p className="text-xs text-[#0A1410] leading-relaxed">
                    &ldquo;{review.comment}&rdquo;
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
