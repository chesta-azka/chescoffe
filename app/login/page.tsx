import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import { LoginClient } from '@/components/LoginClient';

export const metadata: Metadata = {
  title: 'Masuk & Daftar — Chescoffe',
  description:
    'Masuk atau daftar akun member Chescoffe dengan Email atau Google untuk klaim 2 stempel gratis dan diskon member 10%.',
  robots: {
    index: false,
    follow: false,
  },
};

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F5F7F6] flex items-center justify-center">
          <div className="w-full max-w-[440px] h-96 rounded-2xl bg-white border border-[#E5E7EB] animate-pulse mx-4" />
        </div>
      }
    >
      <LoginClient />
    </Suspense>
  );
}
