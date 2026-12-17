'use client';

import React from 'react';

export function SkeletonBlock({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`chescoffe-shimmer rounded-xl ${className}`}
    />
  );
}

export function LoyaltyCardSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Memuat kartu loyalitas"
      className="bg-white border border-[#E5E7EB] rounded-2xl p-6 shadow-[0_1px_2px_rgba(17,24,39,0.03)]"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <SkeletonBlock className="h-5 w-36 rounded-md" />
          <SkeletonBlock className="h-4 w-56 rounded-md" />
        </div>
        <SkeletonBlock className="h-8 w-36 rounded-xl" />
      </div>

      <div className="mt-5 grid grid-cols-5 sm:grid-cols-10 gap-2.5">
        {Array.from({ length: 10 }).map((_, idx) => (
          <SkeletonBlock key={idx} className="aspect-square w-full rounded-xl" />
        ))}
      </div>

      <div className="mt-5 pt-4 border-t border-[#E5E7EB] flex items-center justify-between gap-3">
        <SkeletonBlock className="h-4 w-64 rounded-md" />
        <SkeletonBlock className="h-9 w-36 rounded-xl" />
      </div>
    </div>
  );
}

export function TrackingPageSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Memuat pelacakan pesanan"
      className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SkeletonBlock className="h-9 w-36 rounded-xl" />
        <SkeletonBlock className="h-9 w-28 rounded-xl" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-5 space-y-5">
          <div className="bg-white border border-[#E5E7EB] rounded-2xl p-5 sm:p-6 space-y-4">
            <SkeletonBlock className="h-6 w-44 rounded-md" />
            <SkeletonBlock className="h-4 w-64 rounded-md" />
            <SkeletonBlock className="h-10 w-full rounded-xl" />
          </div>
          <div className="bg-white border border-[#E5E7EB] rounded-2xl p-5 sm:p-6 space-y-4">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="flex items-start gap-3">
                <SkeletonBlock className="w-8 h-8 rounded-full shrink-0" />
                <div className="flex-1 space-y-1.5">
                  <SkeletonBlock className="h-4 w-36 rounded-md" />
                  <SkeletonBlock className="h-3 w-48 rounded-md" />
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="lg:col-span-7 space-y-5">
          <div className="bg-white border border-[#E5E7EB] rounded-2xl p-5 space-y-3">
            <SkeletonBlock className="h-5 w-40 rounded-md" />
            <SkeletonBlock className="h-[340px] w-full rounded-xl" />
          </div>
          <div className="bg-white border border-[#E5E7EB] rounded-2xl p-5 space-y-3">
            <SkeletonBlock className="h-5 w-44 rounded-md" />
            <SkeletonBlock className="h-16 w-full rounded-xl" />
          </div>
        </div>
      </div>
    </div>
  );
}
