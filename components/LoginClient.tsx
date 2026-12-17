'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Coffee,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  User as UserIcon,
  X,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { resolvePostAuthRedirect } from '@/lib/loyalty';
import {
  BACKDROP_TRANSITION,
  CONTEXTUAL_POPOVER_VARIANTS,
} from '@/lib/motion';
import { MotionButton } from '@/components/ui/MotionButton';

type AuthMode = 'login' | 'register';

export function LoginClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedTab = searchParams.get('tab') === 'register' ? 'register' : 'login';
  const requestedNext = searchParams.get('next');

  const {
    user,
    authReady,
    isSigningIn,
    authError,
    isEmailVerified,
    isFirebaseConnected,
    signInWithEmail,
    registerWithEmail,
    signInWithGoogle,
    resendVerificationEmail,
    reloadCurrentUser,
    sendPasswordReset,
    signOut,
    clearAuthError,
  } = useAuth();

  const [modeOverride, setModeOverride] = useState<AuthMode | null>(null);
  const mode: AuthMode = modeOverride ?? requestedTab;
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  // Email verification screen state
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resendFeedback, setResendFeedback] = useState<string | null>(null);
  const [checkingVerify, setCheckingVerify] = useState(false);

  // Forgot password modal state
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetSubmitting, setResetSubmitting] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  // Redirect ONLY verified authenticated users automatically
  useEffect(() => {
    if (authReady && user && isEmailVerified) {
      const target = resolvePostAuthRedirect(user.email, requestedNext);
      router.replace(target);
    }
  }, [authReady, user, isEmailVerified, requestedNext, router]);

  const handleModeChange = (nextMode: AuthMode) => {
    setModeOverride(nextMode);
    setLocalError(null);
    clearAuthError();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    clearAuthError();

    const cleanEmail = email.trim().toLowerCase();
    const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail);

    if (mode === 'register') {
      if (displayName.trim().length < 2) {
        setLocalError('Nama lengkap wajib diisi minimal 2 karakter.');
        return;
      }
      if (!emailValid) {
        setLocalError('Masukkan alamat email yang valid.');
        return;
      }
      if (password.length < 6) {
        setLocalError('Password minimal 6 karakter.');
        return;
      }
      if (password !== confirmPassword) {
        setLocalError('Konfirmasi password tidak cocok.');
        return;
      }

      const createdUser = await registerWithEmail(
        displayName,
        cleanEmail,
        password
      );
      if (createdUser) {
        setResendCooldown(60);
        setResendFeedback(
          'Tautan verifikasi baru saja dikirim ke email Anda. Periksa kotak masuk atau folder spam.'
        );
      }
      return;
    }

    // Login mode
    if (!emailValid || password.length === 0) {
      // Anti-OSINT uniform validation message
      setLocalError('Email atau password salah');
      return;
    }

    const signedInUser = await signInWithEmail(cleanEmail, password);
    if (signedInUser && signedInUser.emailVerified) {
      router.replace(resolvePostAuthRedirect(signedInUser.email, requestedNext));
    }
  };

  const handleGoogleLogin = async () => {
    setLocalError(null);
    clearAuthError();
    const signedInUser = await signInWithGoogle();
    if (signedInUser) {
      router.replace(resolvePostAuthRedirect(signedInUser.email, requestedNext));
    }
  };

  const handleResendVerification = async () => {
    if (resendCooldown > 0) return;
    setResendFeedback(null);
    setLocalError(null);
    const res = await resendVerificationEmail();
    if (res.ok) {
      setResendCooldown(60);
      setResendFeedback(
        'Link verifikasi berhasil dikirim ulang. Periksa kotak masuk atau folder spam Anda.'
      );
    } else if (res.error) {
      setLocalError(res.error);
    }
  };

  const handleCheckVerified = async () => {
    setCheckingVerify(true);
    setLocalError(null);
    setResendFeedback(null);
    try {
      const ok = await reloadCurrentUser();
      if (ok && user) {
        router.replace(resolvePostAuthRedirect(user.email, requestedNext));
      } else {
        setLocalError(
          'Email belum terverifikasi. Klik tautan di email Anda terlebih dahulu lalu coba lagi.'
        );
      }
    } finally {
      setCheckingVerify(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetError(null);
    const cleanEmail = resetEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setResetError('Masukkan format alamat email yang valid.');
      return;
    }

    setResetSubmitting(true);
    try {
      const ok = await sendPasswordReset(cleanEmail);
      if (ok) {
        setResetSent(true);
      } else {
        setResetError('Gagal memproses permintaan reset password.');
      }
    } finally {
      setResetSubmitting(false);
    }
  };

  const activeError = localError || authError;

  // Show dedicated Email Verification gate when logged in via email/password but not verified yet
  if (authReady && user && !isEmailVerified) {
    return (
      <div className="min-h-screen bg-[#F5F7F6] text-[#0A1410] flex flex-col">
        <header className="bg-white border-b border-[#E5E7EB]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
            <Link
              href="/"
              className="text-base font-bold tracking-[0.14em] text-[#003D29] uppercase whitespace-nowrap"
            >
              CHESCOFFE
            </Link>
            <Link
              href="/"
              className="h-9 px-3.5 rounded-xl bg-white border border-[#E5E7EB] text-xs font-medium text-[#0A1410] hover:border-[#003D29]/40 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>Kembali ke Beranda</span>
            </Link>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center px-4 py-10 sm:py-14">
          <div className="w-full max-w-[460px] bg-white border border-[#E5E7EB] rounded-2xl p-6 sm:p-8 shadow-[0_2px_10px_rgba(17,24,39,0.04)] space-y-5">
            <div className="w-12 h-12 rounded-2xl bg-[#E6F2EE] text-[#003D29] flex items-center justify-center mx-auto">
              <Mail className="w-6 h-6" strokeWidth={1.5} />
            </div>

            <div className="text-center space-y-1.5">
              <h1 className="text-2xl font-semibold tracking-[-0.025em] text-[#0A1410]">
                Verifikasi Email Anda
              </h1>
              <p className="text-sm text-[#4B5563] leading-relaxed">
                Kami telah mengirim tautan konfirmasi ke{' '}
                <span className="font-semibold text-[#0A1410] break-all">
                  {user.email}
                </span>
                . Verifikasi email untuk membuka{' '}
                <span className="font-semibold text-[#003D29]">
                  2 Stempel Awal Gratis
                </span>
                , diskon member 10%, dan pembayaran COD.
              </p>
            </div>

            {resendFeedback && (
              <div className="rounded-xl bg-[#E6F2EE] px-4 py-3 flex items-start gap-2.5 text-xs text-[#002B1D]">
                <CheckCircle2
                  className="w-4 h-4 text-[#003D29] shrink-0 mt-0.5"
                  strokeWidth={1.5}
                />
                <span>{resendFeedback}</span>
              </div>
            )}

            {activeError && (
              <div
                role="alert"
                className="rounded-xl bg-[#FEF2F2] border border-[#B91C1C]/25 px-3.5 py-2.5 flex items-start gap-2 text-xs text-[#B91C1C]"
              >
                <AlertCircle
                  className="w-4 h-4 shrink-0 mt-0.5"
                  strokeWidth={1.5}
                />
                <span>{activeError}</span>
              </div>
            )}

            <div className="space-y-3 pt-1">
              <MotionButton
                type="button"
                onClick={handleCheckVerified}
                disabled={checkingVerify}
                className="w-full h-12 rounded-xl bg-[#003D29] text-white text-sm font-semibold hover:bg-[#002B1D] disabled:opacity-60 transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                {checkingVerify ? (
                  <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.5} />
                ) : (
                  <CheckCircle2 className="w-4 h-4" strokeWidth={1.5} />
                )}
                <span>Saya Sudah Verifikasi — Muat Ulang</span>
              </MotionButton>

              <MotionButton
                type="button"
                onClick={handleResendVerification}
                disabled={resendCooldown > 0}
                className="w-full h-11 rounded-xl bg-white border border-[#E5E7EB] text-xs font-semibold text-[#0A1410] hover:border-[#003D29]/45 disabled:opacity-55 transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <Mail className="w-3.5 h-3.5 text-[#003D29]" strokeWidth={1.5} />
                <span>
                  {resendCooldown > 0
                    ? `Kirim Ulang Link Verifikasi (${resendCooldown}s)`
                    : 'Kirim Ulang Link Verifikasi'}
                </span>
              </MotionButton>
            </div>

            <div className="pt-3 border-t border-[#E5E7EB] flex items-center justify-between text-xs">
              <span className="text-[#4B5563]">Salah alamat email?</span>
              <button
                type="button"
                onClick={() => void signOut()}
                className="font-semibold text-[#003D29] hover:text-[#002B1D] hover:underline cursor-pointer"
              >
                Gunakan Akun Lain
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F5F7F6] text-[#0A1410] flex flex-col">
      {/* Minimal Brand Topbar */}
      <header className="bg-white border-b border-[#E5E7EB]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <Link
            href="/"
            className="text-base font-bold tracking-[0.14em] text-[#003D29] uppercase whitespace-nowrap"
          >
            CHESCOFFE
          </Link>
          <Link
            href="/"
            className="h-9 px-3.5 rounded-xl bg-white border border-[#E5E7EB] text-xs font-medium text-[#0A1410] hover:border-[#003D29]/40 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>Kembali ke Beranda</span>
          </Link>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-10 sm:py-14">
        <div className="w-full max-w-[460px] space-y-5">
          {/* Starter Bonus Highlight Banner */}
          <div className="rounded-2xl bg-[#E6F2EE] px-4 py-3.5 flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#003D29] text-white flex items-center justify-center shrink-0">
              <Coffee className="w-4 h-4" strokeWidth={1.5} />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#003D29]">
                Bonus Member Baru Chescoffe
              </p>
              <p className="text-xs text-[#002B1D] leading-snug">
                Langsung dapat 2 Stempel Gratis + diskon otomatis 10% di setiap pesanan.
              </p>
            </div>
          </div>

          {/* Main Auth Card */}
          <div className="bg-white border border-[#E5E7EB] rounded-2xl p-6 sm:p-8 shadow-[0_2px_10px_rgba(17,24,39,0.04)]">
            <div className="text-center">
              <h1 className="text-2xl font-semibold tracking-[-0.025em] text-[#0A1410]">
                {mode === 'login' ? 'Masuk ke Chescoffe' : 'Daftar Akun Member'}
              </h1>
              <p className="mt-1.5 text-sm text-[#4B5563]">
                {mode === 'login'
                  ? 'Nikmati diskon 10% dan kumpulkan stempel kopi gratis.'
                  : 'Buat akun dalam 30 detik untuk klaim 2 stempel awal gratis.'}
              </p>
            </div>

            {/* Toggle Tabs: Masuk / Daftar Akun */}
            <div
              role="tablist"
              aria-label="Pilih mode autentikasi"
              className="mt-6 grid grid-cols-2 p-1 rounded-xl bg-[#F5F7F6] border border-[#E5E7EB]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login'}
                onClick={() => handleModeChange('login')}
                className={`h-10 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                  mode === 'login'
                    ? 'bg-[#003D29] text-white'
                    : 'text-[#4B5563] hover:text-[#0A1410]'
                }`}
              >
                Masuk
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'register'}
                onClick={() => handleModeChange('register')}
                className={`h-10 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                  mode === 'register'
                    ? 'bg-[#003D29] text-white'
                    : 'text-[#4B5563] hover:text-[#0A1410]'
                }`}
              >
                Daftar Akun
              </button>
            </div>

            {!isFirebaseConnected && (
              <div
                role="alert"
                className="mt-4 rounded-xl bg-[#FEF2F2] border border-[#B91C1C]/25 px-3.5 py-2.5 text-xs text-[#B91C1C]"
              >
                Koneksi Firebase belum aktif di environment ini.
              </div>
            )}

            {activeError && (
              <div
                role="alert"
                className="mt-4 rounded-xl bg-[#FEF2F2] border border-[#B91C1C]/25 px-3.5 py-2.5 flex items-start gap-2 text-xs text-[#B91C1C]"
              >
                <AlertCircle
                  className="w-4 h-4 shrink-0 mt-0.5"
                  strokeWidth={1.5}
                />
                <span>{activeError}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
              {mode === 'register' && (
                <div>
                  <label
                    htmlFor="auth-display-name"
                    className="block text-xs font-semibold text-[#0A1410] mb-1.5"
                  >
                    Nama Lengkap
                  </label>
                  <div className="relative">
                    <UserIcon
                      className="w-4 h-4 text-[#4B5563] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      strokeWidth={1.5}
                    />
                    <input
                      id="auth-display-name"
                      type="text"
                      autoComplete="name"
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Contoh: Nadia Putri"
                      className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-white border border-[#E5E7EB] text-sm text-[#0A1410] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#003D29] focus:ring-2 focus:ring-[#003D29]/15 transition-colors"
                    />
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-xs font-semibold text-[#0A1410] mb-1.5"
                >
                  Alamat Email
                </label>
                <div className="relative">
                  <Mail
                    className="w-4 h-4 text-[#4B5563] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    strokeWidth={1.5}
                  />
                  <input
                    id="auth-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nama@email.com"
                    className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-white border border-[#E5E7EB] text-sm text-[#0A1410] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#003D29] focus:ring-2 focus:ring-[#003D29]/15 transition-colors"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-semibold text-[#0A1410]"
                  >
                    Password
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setResetEmail(email);
                        setResetSent(false);
                        setResetError(null);
                        setResetModalOpen(true);
                      }}
                      className="text-xs font-medium text-[#003D29] hover:text-[#002B1D] hover:underline cursor-pointer"
                    >
                      Lupa Password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock
                    className="w-4 h-4 text-[#4B5563] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    strokeWidth={1.5}
                  />
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={
                      mode === 'login' ? 'current-password' : 'new-password'
                    }
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      mode === 'login'
                        ? 'Masukkan password Anda'
                        : 'Minimal 6 karakter'
                    }
                    className="w-full h-11 pl-10 pr-11 rounded-xl bg-white border border-[#E5E7EB] text-sm text-[#0A1410] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#003D29] focus:ring-2 focus:ring-[#003D29]/15 transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={
                      showPassword ? 'Sembunyikan password' : 'Tampilkan password'
                    }
                    className="w-9 h-9 rounded-lg text-[#4B5563] hover:text-[#0A1410] absolute right-1 top-1/2 -translate-y-1/2 flex items-center justify-center cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" strokeWidth={1.5} />
                    ) : (
                      <Eye className="w-4 h-4" strokeWidth={1.5} />
                    )}
                  </button>
                </div>
              </div>

              {mode === 'register' && (
                <div>
                  <label
                    htmlFor="auth-confirm-password"
                    className="block text-xs font-semibold text-[#0A1410] mb-1.5"
                  >
                    Konfirmasi Password
                  </label>
                  <div className="relative">
                    <Lock
                      className="w-4 h-4 text-[#4B5563] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      strokeWidth={1.5}
                    />
                    <input
                      id="auth-confirm-password"
                      type={showConfirmPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Ulangi password Anda"
                      className="w-full h-11 pl-10 pr-11 rounded-xl bg-white border border-[#E5E7EB] text-sm text-[#0A1410] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#003D29] focus:ring-2 focus:ring-[#003D29]/15 transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      aria-label={
                        showConfirmPassword
                          ? 'Sembunyikan konfirmasi password'
                          : 'Tampilkan konfirmasi password'
                      }
                      className="w-9 h-9 rounded-lg text-[#4B5563] hover:text-[#0A1410] absolute right-1 top-1/2 -translate-y-1/2 flex items-center justify-center cursor-pointer"
                    >
                      {showConfirmPassword ? (
                        <EyeOff className="w-4 h-4" strokeWidth={1.5} />
                      ) : (
                        <Eye className="w-4 h-4" strokeWidth={1.5} />
                      )}
                    </button>
                  </div>
                </div>
              )}

              <MotionButton
                type="submit"
                disabled={isSigningIn || !isFirebaseConnected}
                className="w-full h-12 rounded-xl bg-[#003D29] text-white text-sm font-semibold hover:bg-[#002B1D] disabled:opacity-60 transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                {isSigningIn && (
                  <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.5} />
                )}
                <span>
                  {isSigningIn
                    ? 'Memproses...'
                    : mode === 'login'
                      ? 'Masuk Sekarang'
                      : 'Daftar & Klaim 2 Stempel Gratis'}
                </span>
              </MotionButton>
            </form>

            {/* Divider "atau" */}
            <div className="my-5 flex items-center gap-3">
              <div className="flex-1 h-px bg-[#E5E7EB]" />
              <span className="text-xs font-medium text-[#4B5563]">atau</span>
              <div className="flex-1 h-px bg-[#E5E7EB]" />
            </div>

            {/* Google Sign-In Button */}
            <MotionButton
              type="button"
              onClick={handleGoogleLogin}
              disabled={isSigningIn || !isFirebaseConnected}
              className="w-full h-12 rounded-xl bg-white border border-[#E5E7EB] text-sm font-semibold text-[#0A1410] hover:bg-[#F5F7F6] hover:border-[#003D29]/45 disabled:opacity-60 transition-colors flex items-center justify-center gap-2.5 cursor-pointer"
            >
              <span
                aria-hidden="true"
                className="w-5 h-5 rounded-full bg-[#E6F2EE] text-[#003D29] font-bold text-xs inline-flex items-center justify-center"
              >
                G
              </span>
              <span>Lanjutkan dengan Google</span>
            </MotionButton>
          </div>
        </div>
      </main>

      {/* Forgot Password Modal */}
      <AnimatePresence>
        {resetModalOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="reset-password-title"
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={BACKDROP_TRANSITION}
              onClick={() => setResetModalOpen(false)}
              className="fixed inset-0 bg-[#0A1410]/45 backdrop-blur-md"
            />
            <motion.div
              variants={CONTEXTUAL_POPOVER_VARIANTS}
              initial="hidden"
              animate="visible"
              exit="exit"
              style={{ transformOrigin: 'center' }}
              className="relative z-10 w-full max-w-[400px] bg-white border border-[#E5E7EB] rounded-2xl p-6 shadow-[0_12px_32px_rgba(17,24,39,0.12)]"
            >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#E6F2EE] text-[#003D29] flex items-center justify-center shrink-0">
                  <KeyRound className="w-4 h-4" strokeWidth={1.5} />
                </div>
                <div>
                  <h2
                    id="reset-password-title"
                    className="text-base font-semibold text-[#0A1410]"
                  >
                    Reset Password
                  </h2>
                  <p className="text-xs text-[#4B5563]">
                    Kami kirim tautan pemulihan ke email Anda.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setResetModalOpen(false)}
                aria-label="Tutup modal reset password"
                className="w-8 h-8 rounded-lg bg-[#F5F7F6] border border-[#E5E7EB] text-[#4B5563] hover:text-[#0A1410] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.5} />
              </button>
            </div>

            {resetSent ? (
              <div className="mt-5 space-y-4">
                <div className="rounded-xl bg-[#E6F2EE] p-4 flex items-start gap-2.5 text-xs text-[#002B1D] leading-relaxed">
                  <CheckCircle2
                    className="w-4 h-4 text-[#003D29] shrink-0 mt-0.5"
                    strokeWidth={1.5}
                  />
                  <span>
                    Jika alamat email terdaftar di Chescoffe, tautan untuk
                    mengatur ulang password telah dikirim ke kotak masuk atau
                    folder spam Anda.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setResetModalOpen(false)}
                  className="w-full h-11 rounded-xl bg-[#003D29] text-white text-sm font-semibold hover:bg-[#002B1D] transition-colors cursor-pointer"
                >
                  Kembali ke Halaman Masuk
                </button>
              </div>
            ) : (
              <form
                onSubmit={handleResetPassword}
                className="mt-5 space-y-4"
                noValidate
              >
                {resetError && (
                  <div
                    role="alert"
                    className="rounded-xl bg-[#FEF2F2] border border-[#B91C1C]/25 px-3 py-2 text-xs text-[#B91C1C]"
                  >
                    {resetError}
                  </div>
                )}

                <div>
                  <label
                    htmlFor="reset-email-input"
                    className="block text-xs font-semibold text-[#0A1410] mb-1.5"
                  >
                    Alamat Email Akun
                  </label>
                  <input
                    id="reset-email-input"
                    type="email"
                    required
                    value={resetEmail}
                    onChange={(e) => setResetEmail(e.target.value)}
                    placeholder="nama@email.com"
                    className="w-full h-11 px-3.5 rounded-xl bg-white border border-[#E5E7EB] text-sm text-[#0A1410] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#003D29] focus:ring-2 focus:ring-[#003D29]/15 transition-colors"
                  />
                </div>

                <MotionButton
                  type="submit"
                  disabled={resetSubmitting}
                  className="w-full h-11 rounded-xl bg-[#003D29] text-white text-sm font-semibold hover:bg-[#002B1D] disabled:opacity-60 transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  {resetSubmitting && (
                    <Loader2
                      className="w-4 h-4 animate-spin"
                      strokeWidth={1.5}
                    />
                  )}
                  <span>
                    {resetSubmitting ? 'Mengirim...' : 'Kirim Tautan Reset'}
                  </span>
                </MotionButton>
              </form>
            )}
          </motion.div>
        </div>
      )}
      </AnimatePresence>
    </div>
  );
}
