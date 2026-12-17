'use client';

import React, { useEffect, useState } from 'react';
import { Star } from 'lucide-react';

interface RatingSummaryState {
  averageRating: number;
  totalReviews: number;
  loaded: boolean;
}

export function CatalogRatingBadge() {
  const [stats, setStats] = useState<RatingSummaryState>({
    averageRating: 0,
    totalReviews: 0,
    loaded: false,
  });

  useEffect(() => {
    let cancelled = false;
    fetch('/api/reviews', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            averageRating?: number;
            totalReviews?: number;
          } | null
        ) => {
          if (cancelled || !data) return;
          setStats({
            averageRating: Number(data.averageRating ?? 0),
            totalReviews: Number(data.totalReviews ?? 0),
            loaded: true,
          });
        }
      )
      .catch(() => {
        if (!cancelled) {
          setStats((prev) => ({ ...prev, loaded: true }));
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  if (stats.loaded && stats.totalReviews > 0) {
    return (
      <span
        data-testid="catalog-rating-badge"
        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#E6F2EE] border border-[#003D29]/20 text-xs font-semibold text-[#003D29]"
      >
        <Star
          className="w-3.5 h-3.5 text-[#003D29] fill-[#003D29]"
          strokeWidth={1.5}
        />
        <span className="font-mono tabular-nums">
          {stats.averageRating.toFixed(1)}
        </span>
        <span className="text-[#002B1D] font-normal">
          (<span className="font-mono tabular-nums">{stats.totalReviews}</span>{' '}
          ulasan)
        </span>
      </span>
    );
  }

  return (
    <span
      data-testid="catalog-rating-badge"
      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#E6F2EE] border border-[#003D29]/20 text-xs font-semibold text-[#003D29]"
    >
      <Star
        className="w-3.5 h-3.5 text-[#003D29] fill-[#003D29]"
        strokeWidth={1.5}
      />
      <span>Ulasan Pelanggan Terverifikasi</span>
    </span>
  );
}
