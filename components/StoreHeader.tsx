'use client';

import React from 'react';
import Image from 'next/image';
import { Loader2, LogIn, LogOut } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import type { StoreSettings } from '@/types';

interface StoreHeaderProps {
  storeSettings: StoreSettings;
  isLoadingSettings: boolean;
}

export function StoreHeader({
  storeSettings,
  isLoadingSettings,
}: StoreHeaderProps) {
  const { user, authReady, isSigningIn, signInWithGoogle, signOut } = useAuth();

  const shortName = user?.displayName
    ? user.displayName.trim().split(/\s+/)[0]
    : user?.email
      ? user.email.split('@')[0]
      : 'Member';

  const initials = shortName.slice(0, 1).toUpperCase();

  return (
    <header className="sticky top-0 z-30 h-14 bg-white/80 backdrop-blur-md backdrop-saturate-150 border-b border-black/5 px-4 flex items-center justify-between gap-3">
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="text-[15px] font-bold tracking-[0.14em] text-[#003D29] whitespace-nowrap shrink-0">
          {storeSettings.store_name || 'CHESCOFFE'}
        </span>
        <span
          aria-hidden="true"
          className="h-3.5 w-px bg-[#E5E5E0] shrink-0"
        />
        {isLoadingSettings ? (
          <span className="h-3.5 w-10 rounded bg-[#E5E5E0] animate-pulse" />
        ) : (
          <span
            className={`text-xs font-medium whitespace-nowrap shrink-0 ${
              storeSettings.store_mode === 'PICKUP_ONLY'
                ? 'text-amber-700'
                : storeSettings.is_open
                  ? 'text-[#003D29]'
                  : 'text-[#B91C1C]'
            }`}
          >
            {storeSettings.store_mode === 'PICKUP_ONLY'
              ? 'Pick-Up Only'
              : storeSettings.is_open
                ? 'Buka'
                : 'Tutup'}
          </span>
        )}
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {!authReady ? (
          <div className="h-9 w-24 rounded-lg bg-[#E5E5E0]/70 animate-pulse" />
        ) : user ? (
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-2 h-9 pl-1.5 pr-2.5 rounded-lg bg-white border border-[#E5E5E0]">
              {user.photoURL ? (
                <Image
                  src={user.photoURL}
                  alt={shortName}
                  width={24}
                  height={24}
                  referrerPolicy="no-referrer"
                  className="w-6 h-6 rounded-full object-cover"
                />
              ) : (
                <span className="w-6 h-6 rounded-full bg-[#0A1410] text-white text-[11px] font-semibold flex items-center justify-center">
                  {initials}
                </span>
              )}
              <span className="text-xs font-medium text-[#0A1410] max-w-[84px] truncate">
                {shortName}
              </span>
            </div>
            <button
              type="button"
              onClick={signOut}
              aria-label="Keluar dari akun Google"
              title="Keluar"
              className="h-9 w-9 rounded-lg bg-white border border-[#E5E5E0] text-[#71717A] hover:text-[#0A1410] hover:border-[#0A1410]/30 transition-colors flex items-center justify-center shrink-0"
            >
              <LogOut className="w-4 h-4" strokeWidth={1.5} />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={signInWithGoogle}
            disabled={isSigningIn}
            className="h-9 px-3 rounded-lg bg-white border border-[#E5E5E0] text-xs font-medium text-[#0A1410] hover:bg-[#F5F7F6] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            {isSigningIn ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.75} />
            ) : (
              <LogIn className="w-3.5 h-3.5" strokeWidth={1.5} />
            )}
            <span>{isSigningIn ? 'Masuk...' : 'Masuk Google'}</span>
          </button>
        )}
      </div>
    </header>
  );
}
