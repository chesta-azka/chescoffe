'use client';

import React from 'react';

export function ProductSkeletonList({ count = 4 }: { count?: number }) {
  return (
    <div
      aria-busy="true"
      aria-label="Memuat daftar menu"
      className="space-y-3"
    >
      {Array.from({ length: count }).map((_, index) => (
        <div
          key={index}
          className="bg-white border border-[#E5E7EB] rounded-2xl p-3 flex gap-3.5"
        >
          <div className="w-24 h-24 rounded-xl chescoffe-shimmer shrink-0" />
          <div className="flex-1 flex flex-col justify-between py-0.5">
            <div className="space-y-2">
              <div className="h-4 w-3/4 rounded-md chescoffe-shimmer" />
              <div className="h-3 w-full rounded-md chescoffe-shimmer" />
              <div className="h-3 w-2/3 rounded-md chescoffe-shimmer" />
            </div>
            <div className="flex items-center justify-between pt-2">
              <div className="h-4 w-20 rounded-md chescoffe-shimmer" />
              <div className="h-7 w-7 rounded-lg chescoffe-shimmer" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function MenuGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div
      aria-busy="true"
      aria-label="Memuat katalog menu"
      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5"
    >
      {Array.from({ length: count }).map((_, index) => (
        <div
          key={index}
          className="bg-white border border-[#E5E7EB] rounded-2xl overflow-hidden flex flex-col"
        >
          <div className="aspect-[4/3] w-full chescoffe-shimmer" />
          <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
            <div className="space-y-2">
              <div className="h-4 w-20 rounded-md chescoffe-shimmer" />
              <div className="h-5 w-3/4 rounded-md chescoffe-shimmer" />
              <div className="h-3 w-full rounded-md chescoffe-shimmer" />
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-[#E5E7EB]">
              <div className="h-5 w-24 rounded-md chescoffe-shimmer" />
              <div className="h-9 w-24 rounded-xl chescoffe-shimmer" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
