'use client';

import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { MessageSquareQuote, Star } from 'lucide-react';
import {
  buildDiceBearAvatarUrl,
  generateForestGreenSvgAvatar,
} from '@/lib/avatar';
import { optimizeCloudinaryUrl } from '@/lib/imageToWebp';
import { formatOrderTimestamp } from '@/lib/admin-utils';
import { STAGGER_CONTAINER_VARIANTS, STAGGER_ITEM_VARIANTS } from '@/lib/motion';
import type { PublicCustomerReview } from '@/types';

interface ReviewsShowcaseProps {
  compact?: boolean;
}

export function ReviewsShowcase({ compact = false }: ReviewsShowcaseProps) {
  const [reviews, setReviews] = useState<PublicCustomerReview[]>([]);
  const [averageRating, setAverageRating] = useState(0);
  const [totalReviews, setTotalReviews] = useState(0);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const fetchReviews = async () => {
      try {
        const res = await fetch('/api/reviews', { cache: 'no-store' });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          reviews?: PublicCustomerReview[];
          averageRating?: number;
          totalReviews?: number;
        };
        if (!cancelled) {
          setReviews(Array.isArray(data.reviews) ? data.reviews : []);
          setAverageRating(Number(data.averageRating ?? 0));
          setTotalReviews(Number(data.totalReviews ?? 0));
        }
      } catch {
        // Keep clean empty state if unavailable
      } finally {
        if (!cancelled) setLoaded(true);
      }
    };

    void fetchReviews();
    return () => {
      cancelled = true;
    };
  }, []);

  const visibleReviews = compact ? reviews.slice(0, 3) : reviews.slice(0, 6);

  if (!loaded || visibleReviews.length === 0) {
    if (compact) return null;
    return (
      <section className="border-t border-[#E5E7EB] bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
          <div className="rounded-2xl bg-[#F5F7F6] border border-[#E5E7EB] p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-[#E6F2EE] text-[#003D29] flex items-center justify-center shrink-0">
                <MessageSquareQuote className="w-5 h-5" strokeWidth={1.5} />
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#003D29]">
                  Ulasan Pelanggan Terverifikasi
                </p>
                <h2 className="mt-1 text-lg font-semibold text-[#0A1410]">
                  Rating &amp; Cerita Pembeli Chescoffe
                </h2>
                <p className="mt-1 text-xs sm:text-sm text-[#4B5563]">
                  Ulasan bintang 1–5 akan otomatis tampil di sini setelah pelanggan menyelesaikan pesanan.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="border-t border-[#E5E7EB] bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-16">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#003D29]">
              Ulasan Pelanggan Terverifikasi
            </p>
            <h2 className="mt-2 text-2xl sm:text-3xl font-semibold tracking-[-0.025em] text-[#0A1410]">
              Kata Mereka Tentang Chescoffe
            </h2>
          </div>

          <div className="inline-flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-[#E6F2EE] border border-[#003D29]/20 self-start sm:self-auto">
            <Star
              className="w-4 h-4 text-[#003D29] fill-[#003D29]"
              strokeWidth={1.5}
            />
            <span className="font-mono tabular-nums text-base font-bold text-[#003D29]">
              {averageRating.toFixed(1)}
            </span>
            <span className="text-xs text-[#002B1D]">
              / 5.0 ·{' '}
              <span className="font-mono tabular-nums font-semibold">
                {totalReviews}
              </span>{' '}
              ulasan
            </span>
          </div>
        </div>

        <motion.div
          variants={STAGGER_CONTAINER_VARIANTS}
          initial="hidden"
          animate="visible"
          className="grid grid-cols-1 md:grid-cols-3 gap-5"
        >
          {visibleReviews.map((review) => {
            const fallbackSvg = generateForestGreenSvgAvatar(
              review.maskedName || review.orderCode
            );
            const avatar =
              (review.photoURL ? optimizeCloudinaryUrl(review.photoURL) : null) ||
              buildDiceBearAvatarUrl(review.maskedName || review.orderCode);
            return (
              <motion.article
                key={review.orderCode}
                variants={STAGGER_ITEM_VARIANTS}
                className="p-5 rounded-2xl bg-[#F5F7F6] border border-[#E5E7EB] flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div
                      className="flex items-center gap-1"
                      aria-label={`Rating ${review.rating} dari 5`}
                    >
                      {[1, 2, 3, 4, 5].map((star) => (
                        <Star
                          key={star}
                          className={`w-4 h-4 ${
                            star <= review.rating
                              ? 'text-[#003D29] fill-[#003D29]'
                              : 'text-[#D1D5DB]'
                          }`}
                          strokeWidth={1.5}
                        />
                      ))}
                    </div>
                    <span className="font-mono tabular-nums text-[11px] text-[#4B5563]">
                      {review.orderCode}
                    </span>
                  </div>

                  <p className="text-sm text-[#0A1410] leading-relaxed">
                    &ldquo;{review.comment}&rdquo;
                  </p>
                </div>

                <div className="pt-3 border-t border-[#E5E7EB] flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={avatar}
                      alt={review.maskedName}
                      loading="lazy"
                      decoding="async"
                      onError={(e) => {
                        if (e.currentTarget.src !== fallbackSvg) {
                          e.currentTarget.src = fallbackSvg;
                        }
                      }}
                      className="w-8 h-8 rounded-full object-cover border border-[#E5E7EB] bg-[#E6F2EE] shrink-0"
                    />
                    <span className="text-xs font-semibold text-[#0A1410] truncate">
                      {review.maskedName}
                    </span>
                  </div>
                  <span className="font-mono tabular-nums text-[11px] text-[#4B5563] shrink-0">
                    {formatOrderTimestamp(review.createdAtMs)}
                  </span>
                </div>
              </motion.article>
            );
          })}
        </motion.div>
      </div>
    </section>
  );
}
