'use client';

import React, { useState } from 'react';
import { Percent, X } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';

export function GuestDiscountBanner() {
  const { user, authReady, isSigningIn, signInWithGoogle } = useAuth();
  const [dismissed, setDismissed] = useState(false);

  if (!authReady || user || dismissed) {
    return null;
  }

  return (
    <div
      role="region"
      aria-label="Promo diskon member"
      className="bg-white border-b border-[#E5E7EB] px-4 py-2.5 flex items-center justify-between gap-2.5"
    >
      <button
        type="button"
        onClick={signInWithGoogle}
        disabled={isSigningIn}
        className="flex items-center gap-2 text-left min-w-0 flex-1 group"
      >
        <Percent
          className="w-3.5 h-3.5 text-[#B45309] shrink-0"
          strokeWidth={1.5}
        />
        <p className="text-xs leading-snug text-[#0A1410]">
          <span className="font-medium text-[#B45309] group-hover:underline">
            Login Google
          </span>{' '}
          untuk langsung dapat diskon member{' '}
          <span className="font-mono tabular-nums font-medium text-[#B45309]">
            10%
          </span>
          .
        </p>
      </button>

      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label="Tutup banner diskon member"
        className="w-7 h-7 rounded-md text-[#4B5563] hover:text-[#0A1410] hover:bg-[#F5F7F6] transition-colors flex items-center justify-center shrink-0"
      >
        <X className="w-3.5 h-3.5" strokeWidth={1.5} />
      </button>
    </div>
  );
}
