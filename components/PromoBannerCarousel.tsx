'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Coffee,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { DEFAULT_PROMO_BANNERS } from '@/lib/banners';
import { optimizeCloudinaryUrl } from '@/lib/imageToWebp';
import { CHESCOFFE_EASE } from '@/lib/motion';
import type { PromoBanner } from '@/types';

const AUTO_SLIDE_INTERVAL_MS = 4000;

interface PromoBannerCarouselProps {
  variant?: 'hero' | 'compact';
  showTrustStrip?: boolean;
}

export function PromoBannerCarousel({
  variant = 'hero',
  showTrustStrip = true,
}: PromoBannerCarouselProps) {
  const [banners, setBanners] = useState<PromoBanner[]>(DEFAULT_PROMO_BANNERS);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const touchStartXRef = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/banners', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { banners?: PromoBanner[] } | null) => {
        if (cancelled || !data || !Array.isArray(data.banners)) return;
        const active = data.banners.filter((b) => b.isActive !== false);
        if (active.length > 0) {
          setBanners(active);
          setActiveIndex((idx) => (idx >= active.length ? 0 : idx));
        }
      })
      .catch(() => {
        // Keep default slides silently on transient network error
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const totalSlides = banners.length;

  const goNext = useCallback(() => {
    if (totalSlides <= 1) return;
    setActiveIndex((prev) => (prev + 1) % totalSlides);
  }, [totalSlides]);

  const goPrev = useCallback(() => {
    if (totalSlides <= 1) return;
    setActiveIndex((prev) => (prev - 1 + totalSlides) % totalSlides);
  }, [totalSlides]);

  useEffect(() => {
    if (isPaused || totalSlides <= 1) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % totalSlides);
    }, AUTO_SLIDE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [isPaused, totalSlides]);

  const safeIndex = totalSlides > 0 ? activeIndex % totalSlides : 0;
  const activeSlide = banners[safeIndex] ?? DEFAULT_PROMO_BANNERS[0];
  const slideImageSrc = optimizeCloudinaryUrl(activeSlide.imageUrl);
  const hasImageError = Boolean(failedImages[activeSlide.id]);

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
    setIsPaused(true);
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const startX = touchStartXRef.current;
    const endX = e.changedTouches[0]?.clientX ?? null;
    touchStartXRef.current = null;
    setIsPaused(false);
    if (startX === null || endX === null) return;
    const diff = endX - startX;
    if (Math.abs(diff) < 36) return;
    if (diff < 0) {
      goNext();
    } else {
      goPrev();
    }
  };

  const isHero = variant === 'hero';

  return (
    <div className="space-y-3" data-testid="promo-banner-carousel">
      <div
        role="region"
        aria-roledescription="carousel"
        aria-label="Promo Spesial Chescoffe"
        onMouseEnter={() => setIsPaused(true)}
        onMouseLeave={() => setIsPaused(false)}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className={`relative overflow-hidden rounded-3xl bg-[#003D29] border border-black/10 shadow-[0_14px_34px_rgba(0,61,41,0.14)] ${
          isHero
            ? 'aspect-[4/3] sm:aspect-[16/9] lg:aspect-[21/9] min-h-[260px] sm:min-h-[300px] lg:max-h-[380px] w-full'
            : 'min-h-[200px] sm:min-h-[220px] w-full'
        }`}
      >
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={activeSlide.id}
            initial={{ opacity: 0, x: 18 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -18 }}
            transition={{ duration: 0.3, ease: CHESCOFFE_EASE }}
            className="absolute inset-0 flex flex-col justify-between"
          >
            {/* Full-bleed WebP-optimized editorial photo */}
            <div className="absolute inset-0 bg-[#002B1D]">
              {!hasImageError && slideImageSrc ? (
                <Image
                  src={slideImageSrc}
                  alt={activeSlide.title}
                  fill
                  priority={safeIndex === 0}
                  fetchPriority={safeIndex === 0 ? 'high' : 'auto'}
                  loading={safeIndex === 0 ? undefined : 'lazy'}
                  sizes="(max-width: 768px) 100vw, 1280px"
                  referrerPolicy="no-referrer"
                  onError={() =>
                    setFailedImages((prev) => ({
                      ...prev,
                      [activeSlide.id]: true,
                    }))
                  }
                  className="object-cover object-center"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#003D29] to-[#002B1D] text-white/25">
                  <Coffee className="w-16 h-16" strokeWidth={1.25} />
                </div>
              )}
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/15 to-black/20"
              />
            </div>

            {/* Top bar: Promo badge + crisp dots */}
            <div className="relative z-10 flex items-center justify-between px-4 pt-4 sm:px-6 sm:pt-5">
              <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-[#003D29]/85 border border-white/25 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#E6F2EE]">
                {activeSlide.badge}
              </span>

              {totalSlides > 1 && (
                <div className="flex items-center gap-1.5 bg-black/30 px-2.5 py-1.5 rounded-full border border-white/15">
                  {banners.map((slide, idx) => {
                    const isSelected = idx === safeIndex;
                    return (
                      <button
                        key={slide.id}
                        type="button"
                        onClick={() => setActiveIndex(idx)}
                        aria-label={`Lihat promo ${idx + 1}: ${slide.title}`}
                        aria-current={isSelected ? 'true' : undefined}
                        className={`h-1.5 rounded-full transition-all cursor-pointer ${
                          isSelected
                            ? 'w-5 bg-white'
                            : 'w-1.5 bg-white/45 hover:bg-white/75'
                        }`}
                      />
                    );
                  })}
                </div>
              )}
            </div>

            {/* Bottom Apple Glass Overlay Bar (Hard-Selling Headline + Bold CTA) */}
            <div className="relative z-10 mt-auto bg-black/35 backdrop-blur-md backdrop-saturate-150 border-t border-white/20 px-4 py-3.5 sm:px-6 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0 max-w-2xl">
                {isHero ? (
                  <h1 className="text-lg sm:text-2xl lg:text-[26px] font-semibold tracking-[-0.025em] leading-snug text-white [text-wrap:balance]">
                    {activeSlide.title}
                  </h1>
                ) : (
                  <h2 className="text-base sm:text-xl font-semibold tracking-[-0.025em] leading-snug text-white [text-wrap:balance]">
                    {activeSlide.title}
                  </h2>
                )}
                <p className="mt-0.5 text-xs sm:text-sm text-white/85 line-clamp-1 sm:line-clamp-2">
                  {activeSlide.subtitle}
                </p>
              </div>

              <Link
                href={activeSlide.ctaHref}
                className="h-10 sm:h-11 px-4 sm:px-5 rounded-xl bg-white text-[#003D29] text-xs sm:text-sm font-semibold hover:bg-[#E6F2EE] transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 shadow-xs"
              >
                <span>{activeSlide.ctaLabel}</span>
                <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
              </Link>
            </div>
          </motion.div>
        </AnimatePresence>

        {/* Subtle desktop prev/next buttons */}
        {totalSlides > 1 && (
          <>
            <button
              type="button"
              onClick={goPrev}
              aria-label="Banner sebelumnya"
              className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 z-20 w-8 h-8 rounded-full bg-black/35 hover:bg-black/55 text-white border border-white/20 items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" strokeWidth={1.75} />
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label="Banner berikutnya"
              className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 z-20 w-8 h-8 rounded-full bg-black/35 hover:bg-black/55 text-white border border-white/20 items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" strokeWidth={1.75} />
            </button>
          </>
        )}
      </div>

      {/* Trust / Info Strip (Solid white, NO backdrop-blur) */}
      {showTrustStrip && (
        <div className="bg-white border border-black/5 rounded-2xl px-4 py-2.5 shadow-[0_4px_20px_rgba(0,61,41,0.04)] flex flex-wrap items-center justify-center sm:justify-between gap-x-5 gap-y-2 text-[11px] sm:text-xs font-medium text-[#4B5563]">
          <span className="inline-flex items-center gap-1.5 text-[#0A1410]">
            <Coffee className="w-3.5 h-3.5 text-[#003D29]" strokeWidth={1.75} />
            <span>Freshly Brewed Daily</span>
          </span>
          <span aria-hidden="true" className="hidden sm:inline text-[#D1D5DB]">
            ·
          </span>
          <span className="inline-flex items-center gap-1.5 text-[#0A1410]">
            <Sparkles className="w-3.5 h-3.5 text-[#003D29]" strokeWidth={1.75} />
            <span>100% Matcha &amp; Arabica</span>
          </span>
          <span aria-hidden="true" className="hidden sm:inline text-[#D1D5DB]">
            ·
          </span>
          <span className="inline-flex items-center gap-1.5 text-[#0A1410]">
            <ShieldCheck
              className="w-3.5 h-3.5 text-[#003D29]"
              strokeWidth={1.75}
            />
            <span>Garansi Pengiriman Aman</span>
          </span>
        </div>
      )}
    </div>
  );
}
