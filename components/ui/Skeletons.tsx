import React from 'react';

export function MenuCatalogSkeleton() {
  return (
    <div className="w-full space-y-6 animate-pulse">
      {/* Category Pills Skeleton */}
      <div className="flex gap-3 overflow-x-auto pb-2 scrollbar-none">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-10 w-28 bg-slate-200/80 rounded-full shrink-0" />
        ))}
      </div>

      {/* Featured Banner Skeleton */}
      <div className="h-44 w-full bg-gradient-to-r from-slate-200/80 via-white/90 to-slate-200/80 rounded-[28px]" />

      {/* Grid of Menu Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <div key={i} className="bg-white/90 rounded-[24px] p-3 space-y-3 shadow-sm border border-slate-100">
            <div className="w-full h-32 bg-slate-200/80 rounded-2xl" />
            <div className="h-4 bg-slate-200/80 rounded w-3/4" />
            <div className="h-3 bg-slate-200/80 rounded w-1/2" />
            <div className="flex justify-between items-center pt-2">
              <div className="h-4 bg-slate-200/80 rounded w-1/3" />
              <div className="h-8 w-8 bg-slate-200/80 rounded-full" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function OrderListSkeleton() {
  return (
    <div className="w-full space-y-4 animate-pulse">
      {[1, 2, 3].map((i) => (
        <div key={i} className="bg-white rounded-[24px] p-4 shadow-sm border border-slate-100 space-y-3">
          <div className="flex justify-between items-center">
            <div className="h-4 bg-slate-200/80 rounded w-24" />
            <div className="h-6 bg-slate-200/80 rounded-full w-20" />
          </div>
          <div className="h-3 bg-slate-200/80 rounded w-1/2" />
          <div className="border-t border-slate-100 pt-3 flex justify-between items-center">
            <div className="h-4 bg-slate-200/80 rounded w-28" />
            <div className="h-8 bg-slate-200/80 rounded-xl w-24" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function TrackingSkeleton() {
  return (
    <div className="w-full space-y-6 animate-pulse">
      <div className="w-full h-72 bg-slate-200/80 rounded-b-[36px]" />
      <div className="px-4 space-y-4">
        <div className="h-20 bg-white rounded-2xl p-4 shadow-sm" />
        <div className="h-40 bg-white rounded-2xl p-4 shadow-sm space-y-3">
          <div className="h-4 bg-slate-200/80 rounded w-1/3" />
          <div className="h-8 bg-slate-200/80 rounded-xl w-full" />
        </div>
      </div>
    </div>
  );
}

export function ProfileSkeleton() {
  return (
    <div className="w-full max-w-lg mx-auto p-4 space-y-6 animate-pulse">
      <div className="flex items-center gap-4 bg-white p-6 rounded-[28px] shadow-sm">
        <div className="w-16 h-16 bg-slate-200/80 rounded-full" />
        <div className="space-y-2 flex-1">
          <div className="h-5 bg-slate-200/80 rounded w-1/2" />
          <div className="h-3 bg-slate-200/80 rounded w-3/4" />
        </div>
      </div>
      <div className="h-32 bg-white p-6 rounded-[28px] shadow-sm" />
      <div className="space-y-3">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-14 bg-white rounded-2xl shadow-sm" />
        ))}
      </div>
    </div>
  );
}

export function AdminDashboardSkeleton() {
  return (
    <div className="w-full p-4 space-y-6 animate-pulse">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-28 bg-white rounded-2xl shadow-sm p-4" />
        ))}
      </div>
      <div className="space-y-4">
        <div className="h-6 bg-slate-200/80 rounded w-40" />
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-24 bg-white rounded-2xl shadow-sm" />
        ))}
      </div>
    </div>
  );
}
