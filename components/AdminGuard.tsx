'use client';

import React from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Loader2,
  LogIn,
  LogOut,
  Mail,
  ShieldAlert,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import {
  DEFAULT_ADMIN_EMAIL,
  isClientAdminEmail,
} from '@/lib/auth/admin-config';

interface AdminGuardProps {
  children: React.ReactNode;
}

export function AdminGuard({ children }: AdminGuardProps) {
  const {
    user,
    authReady,
    isSigningIn,
    authError,
    isFirebaseConnected,
    signInWithGoogle,
    signOut,
  } = useAuth();

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F9FAF8] flex items-center justify-center px-4">
        <div className="w-full max-w-[400px] bg-white border border-[#E5E7EB] rounded-2xl p-8 text-center shadow-[0_1px_2px_rgba(17,24,39,0.04)]">
          <Loader2
            className="w-6 h-6 animate-spin text-[#006041] mx-auto"
            strokeWidth={1.5}
          />
          <p className="mt-3 text-sm font-semibold text-[#111827]">
            Memeriksa akses admin...
          </p>
          <p className="mt-1 text-xs text-[#4B5563]">
            Memverifikasi sesi akun Chescoffe.
          </p>
        </div>
      </div>
    );
  }

  // Applies equally to Email/Password and Google login
  const isAuthorizedAdmin =
    Boolean(user) && isClientAdminEmail(user?.email);

  if (!isAuthorizedAdmin) {
    return (
      <div className="min-h-screen bg-[#F9FAF8] flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-[420px] bg-white border border-[#E5E7EB] rounded-2xl p-6 sm:p-8 text-center shadow-[0_1px_2px_rgba(17,24,39,0.04)]">
          <div className="w-12 h-12 rounded-2xl bg-[#E6F2EE] flex items-center justify-center mx-auto text-[#006041]">
            <ShieldAlert className="w-5 h-5" strokeWidth={1.5} />
          </div>

          <h1 className="mt-4 text-lg font-semibold tracking-[-0.02em] text-[#111827]">
            {isFirebaseConnected
              ? 'Akses Ditolak'
              : 'Database Firebase Belum Terhubung'}
          </h1>

          {!isFirebaseConnected ? (
            <p className="mt-2 text-xs leading-relaxed text-[#4B5563]">
              Hubungkan proyek Firebase Anda melalui environment variables untuk
              mengaktifkan login Admin &amp; sinkronisasi pesanan.
            </p>
          ) : user ? (
            <p className="mt-2 text-xs leading-relaxed text-[#4B5563]">
              Akun{' '}
              <span className="font-mono text-[#111827]">{user.email}</span>{' '}
              tidak terdaftar sebagai admin Chescoffe. Masuk menggunakan akun
              admin resmi (
              <span className="font-mono text-[#006041]">
                {process.env.NEXT_PUBLIC_ADMIN_EMAIL || DEFAULT_ADMIN_EMAIL}
              </span>
              ) via Email/Password atau Google.
            </p>
          ) : (
            <p className="mt-2 text-xs leading-relaxed text-[#4B5563]">
              Halaman ini khusus untuk operasional barista dan kurir Chescoffe.
              Silakan masuk dengan akun admin melalui Email/Password atau Google.
            </p>
          )}

          {authError && (
            <div
              role="alert"
              className="mt-4 rounded-xl bg-[#FEF2F2] border border-[#B91C1C]/25 px-3 py-2 text-xs text-[#B91C1C]"
            >
              {authError}
            </div>
          )}

          <div className="mt-6 space-y-2.5">
            {isFirebaseConnected &&
              (user ? (
                <>
                  <Link
                    href="/login?next=/admin"
                    onClick={() => {
                      void signOut();
                    }}
                    className="w-full h-11 rounded-xl bg-[#006041] text-white text-xs font-semibold hover:bg-[#004B32] transition-colors flex items-center justify-center gap-2"
                  >
                    <LogOut className="w-4 h-4" strokeWidth={1.5} />
                    <span>Ganti ke Akun Admin</span>
                  </Link>
                </>
              ) : (
                <>
                  <Link
                    href="/login?next=/admin"
                    className="w-full h-11 rounded-xl bg-[#006041] text-white text-xs font-semibold hover:bg-[#004B32] transition-colors flex items-center justify-center gap-2"
                  >
                    <Mail className="w-4 h-4" strokeWidth={1.5} />
                    <span>Masuk Admin (Email / Google)</span>
                  </Link>

                  <button
                    type="button"
                    onClick={signInWithGoogle}
                    disabled={isSigningIn}
                    className="w-full h-11 rounded-xl bg-[#E6F2EE] text-[#006041] text-xs font-semibold hover:bg-[#D5EAE2] transition-colors flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                  >
                    {isSigningIn ? (
                      <Loader2
                        className="w-4 h-4 animate-spin"
                        strokeWidth={1.5}
                      />
                    ) : (
                      <LogIn className="w-4 h-4" strokeWidth={1.5} />
                    )}
                    <span>Lanjutkan Cepat dengan Google</span>
                  </button>
                </>
              ))}

            <Link
              href="/"
              className="w-full h-11 rounded-xl bg-white border border-[#E5E7EB] text-xs font-medium text-[#111827] hover:border-[#006041]/40 transition-colors flex items-center justify-center gap-1.5"
            >
              <ArrowLeft className="w-4 h-4" strokeWidth={1.5} />
              <span>Kembali ke Beranda</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
