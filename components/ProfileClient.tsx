'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  Coffee,
  Loader2,
  LogIn,
  MapPin,
  Phone,
  Save,
  Sparkles,
  User as UserIcon,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useStoreCatalog } from '@/hooks/useStoreCatalog';
import {
  buildDiceBearAvatarUrl,
  generateForestGreenSvgAvatar,
  processAndUploadProfilePhoto,
} from '@/lib/avatar';
import {
  loadGuestProfileFromStorage,
  saveGuestProfileToStorage,
} from '@/lib/guest-profile';
import { isValidIndonesianWhatsApp } from '@/lib/shipping';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { CartDrawer } from '@/components/CartDrawer';
import { TrackOrderModal } from '@/components/TrackOrderModal';
import { LoyaltyCard } from '@/components/LoyaltyCard';
import { MotionButton, MotionLink } from '@/components/ui/MotionButton';
import { SkeletonBlock } from '@/components/ui/SkeletonShimmer';

export function ProfileClient() {
  const { storeSettings } = useStoreCatalog();
  const {
    user,
    userProfile,
    authReady,
    isEmailVerified,
    saveUserProfile,
  } = useAuth();

  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [landmark, setLandmark] = useState('');
  const [photoURL, setPhotoURL] = useState<string | null>(null);
  const [avatarSeed, setAvatarSeed] = useState(0);

  const [isHydrated, setIsHydrated] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!authReady || isHydrated) return;

    const timer = window.setTimeout(() => {
      const localGuest = loadGuestProfileFromStorage();
      setDisplayName(
        userProfile?.displayName ||
          user?.displayName ||
          localGuest?.name ||
          ''
      );
      setPhone(userProfile?.phone || localGuest?.phone || '');
      setAddress(userProfile?.address || localGuest?.address || '');
      setLandmark(userProfile?.landmark || localGuest?.landmark || '');
      setPhotoURL(userProfile?.photoURL || user?.photoURL || null);
      setIsHydrated(true);
    }, 0);

    return () => window.clearTimeout(timer);
  }, [authReady, isHydrated, user, userProfile]);

  const handleRandomAvatar = () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    const nextSeed = avatarSeed + 1;
    setAvatarSeed(nextSeed);
    const seedBase = displayName.trim() || user?.email?.split('@')[0] || 'chescoffe';
    const randomSuffix = Math.random().toString(36).slice(2, 8);
    const diceBearUrl = buildDiceBearAvatarUrl(`${seedBase}-${nextSeed}-${randomSuffix}`);
    setPhotoURL(diceBearUrl);
  };

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setUploadingPhoto(true);
    try {
      const finalUrl = await processAndUploadProfilePhoto(file);
      setPhotoURL(finalUrl);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal memproses foto profil. Pilih gambar lain.'
      );
    } finally {
      setUploadingPhoto(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const trimmedName = displayName.trim();
    const trimmedPhone = phone.trim();
    const trimmedAddress = address.trim();
    const trimmedLandmark = landmark.trim();

    if (trimmedName.length < 2) {
      setErrorMsg('Nama lengkap wajib diisi minimal 2 karakter.');
      return;
    }

    if (trimmedPhone && !isValidIndonesianWhatsApp(trimmedPhone)) {
      setErrorMsg(
        'Nomor WhatsApp harus diawali 08... atau 628... (10–14 digit).'
      );
      return;
    }

    setIsSaving(true);
    try {
      await saveUserProfile({
        displayName: trimmedName,
        phone: trimmedPhone,
        address: trimmedAddress,
        landmark: trimmedLandmark,
        photoURL,
      });

      const existingGuest = loadGuestProfileFromStorage();
      saveGuestProfileToStorage({
        name: trimmedName,
        phone: trimmedPhone,
        address: trimmedAddress,
        landmark: trimmedLandmark,
        lat: existingGuest?.lat ?? null,
        lng: existingGuest?.lng ?? null,
      });

      setSuccessMsg(
        'Profil berhasil disimpan & otomatis tersinkron ke formulir checkout.'
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal menyimpan profil. Silakan coba lagi.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const effectivePreview =
    photoURL ||
    generateForestGreenSvgAvatar(
      displayName || user?.email || 'Chescoffe',
      avatarSeed
    );

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F7F6] text-[#0A1410] pb-32 md:pb-0">
      <Navbar
        isOpen={storeSettings.is_open}
        openHour={storeSettings.open_hour}
        closeHour={storeSettings.close_hour}
      />

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4B5563] hover:text-[#003D29] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>Kembali ke Beranda</span>
            </Link>
            <h1 className="mt-2 text-2xl sm:text-3xl font-semibold tracking-[-0.025em] text-[#0A1410]">
              Profil &amp; Alamat Tersimpan
            </h1>
          </div>

          <Link
            href="/orders"
            className="h-10 px-4 rounded-xl bg-white border border-[#E5E7EB] text-xs font-semibold text-[#0A1410] hover:border-[#003D29]/45 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Coffee className="w-3.5 h-3.5 text-[#003D29]" strokeWidth={1.5} />
            <span>Pesanan Saya</span>
          </Link>
        </div>

        {!authReady ? (
          <div className="space-y-4">
            <SkeletonBlock className="h-44 rounded-2xl border border-[#E5E7EB]" />
            <SkeletonBlock className="h-80 rounded-2xl border border-[#E5E7EB]" />
          </div>
        ) : !user ? (
          <section className="bg-white border border-black/5 rounded-2xl p-8 text-center space-y-4 shadow-[0_4px_20px_rgba(0,61,41,0.05)] max-w-lg mx-auto my-6">
            <div className="w-12 h-12 rounded-2xl bg-[#E6F2EE] text-[#003D29] flex items-center justify-center mx-auto">
              <UserIcon className="w-5 h-5" strokeWidth={1.5} />
            </div>
            <h2 className="text-lg font-semibold text-[#0A1410]">
              Masuk untuk Mengelola Profil Member
            </h2>
            <p className="text-sm text-[#4B5563] leading-relaxed">
              Simpan foto profil, nomor WhatsApp, dan alamat utama agar checkout
              berikutnya lebih cepat serta kumpulkan stempel loyalitasmu.
            </p>
            <MotionLink
              href="/login?next=/profile"
              className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl bg-[#003D29] text-white text-sm font-semibold hover:bg-[#002B1D] transition-colors"
            >
              <LogIn className="w-4 h-4" strokeWidth={1.5} />
              <span>Masuk / Daftar Sekarang</span>
            </MotionLink>
          </section>
        ) : (
          <>
            {!isEmailVerified && (
              <div className="rounded-2xl bg-[#E6F2EE] border border-[#003D29]/25 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs text-[#002B1D] leading-relaxed">
                  <p className="font-semibold text-[#003D29]">
                    Email Anda belum terverifikasi
                  </p>
                  <p className="mt-0.5">
                    Verifikasi email untuk membuka bonus 2 Stempel Gratis, diskon
                    10%, dan pembayaran COD.
                  </p>
                </div>
                <Link
                  href="/login"
                  className="h-9 px-3.5 rounded-xl bg-[#003D29] text-white text-xs font-semibold hover:bg-[#002B1D] inline-flex items-center justify-center whitespace-nowrap shrink-0"
                >
                  Verifikasi Email
                </Link>
              </div>
            )}

            <form
              onSubmit={handleSubmit}
              className="bg-white border border-black/5 rounded-2xl p-6 sm:p-8 shadow-[0_4px_20px_rgba(0,61,41,0.05)] space-y-6"
              noValidate
            >
              {/* Avatar & Photo Upload Row */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-5 pb-6 border-b border-[#E5E7EB]">
                <div className="relative w-20 h-20 rounded-full overflow-hidden border-2 border-[#003D29]/15 bg-[#E6F2EE] shrink-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={effectivePreview}
                    alt={displayName || 'Foto Profil'}
                    onError={(e) => {
                      const fallback = generateForestGreenSvgAvatar(
                        displayName || user?.email || 'Chescoffe',
                        avatarSeed
                      );
                      if (e.currentTarget.src !== fallback) {
                        e.currentTarget.src = fallback;
                      }
                    }}
                    className="w-full h-full rounded-full object-cover bg-[#E6F2EE]"
                  />
                  {uploadingPhoto && (
                    <div className="absolute inset-0 bg-[#0A1410]/45 flex items-center justify-center">
                      <Loader2
                        className="w-5 h-5 text-white animate-spin"
                        strokeWidth={1.75}
                      />
                    </div>
                  )}
                </div>

                <div className="flex-1 min-w-0 space-y-2.5">
                  <div>
                    <h2 className="text-base font-semibold text-[#0A1410] truncate">
                      {displayName || userProfile?.displayName || user.email}
                    </h2>
                    <p className="text-xs text-[#4B5563] truncate">
                      {user.email}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handlePhotoSelect}
                      className="sr-only"
                      id="profile-photo-upload"
                    />
                    <MotionButton
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={uploadingPhoto}
                      className="h-9 px-3.5 rounded-xl bg-[#003D29] text-white text-xs font-semibold hover:bg-[#002B1D] disabled:opacity-60 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Camera className="w-3.5 h-3.5" strokeWidth={1.5} />
                      <span>Upload Foto</span>
                    </MotionButton>

                    <MotionButton
                      type="button"
                      onClick={handleRandomAvatar}
                      className="h-9 px-3.5 rounded-xl bg-[#E6F2EE] text-[#003D29] text-xs font-semibold hover:bg-[#D5EAE2] transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" strokeWidth={1.5} />
                      <span>Acak Avatar</span>
                    </MotionButton>
                  </div>
                </div>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-xl bg-[#FEF2F2] border border-[#B91C1C]/25 px-4 py-3 flex items-start gap-2.5 text-xs text-[#B91C1C]"
                >
                  <AlertCircle
                    className="w-4 h-4 shrink-0 mt-0.5"
                    strokeWidth={1.5}
                  />
                  <span>{errorMsg}</span>
                </div>
              )}

              {successMsg && (
                <div
                  role="status"
                  className="rounded-xl bg-[#E6F2EE] border border-[#003D29]/25 px-4 py-3 flex items-start gap-2.5 text-xs text-[#002B1D]"
                >
                  <CheckCircle2
                    className="w-4 h-4 text-[#003D29] shrink-0 mt-0.5"
                    strokeWidth={1.5}
                  />
                  <span>{successMsg}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="profile-display-name"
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
                      id="profile-display-name"
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      maxLength={100}
                      placeholder="Nama lengkap Anda"
                      className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-white border border-[#E5E7EB] text-sm text-[#0A1410] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#003D29] focus:ring-2 focus:ring-[#003D29]/15"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="profile-phone"
                    className="block text-xs font-semibold text-[#0A1410] mb-1.5"
                  >
                    Nomor WhatsApp
                  </label>
                  <div className="relative">
                    <Phone
                      className="w-4 h-4 text-[#4B5563] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      strokeWidth={1.5}
                    />
                    <input
                      id="profile-phone"
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      maxLength={24}
                      placeholder="0812xxxxxxxx"
                      className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-white border border-[#E5E7EB] text-sm font-mono tabular-nums text-[#0A1410] placeholder:font-sans placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#003D29] focus:ring-2 focus:ring-[#003D29]/15"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label
                  htmlFor="profile-address"
                  className="block text-xs font-semibold text-[#0A1410] mb-1.5"
                >
                  Alamat Utama Pengiriman
                </label>
                <div className="relative">
                  <MapPin
                    className="w-4 h-4 text-[#4B5563] absolute left-3.5 top-3.5 pointer-events-none"
                    strokeWidth={1.5}
                  />
                  <textarea
                    id="profile-address"
                    rows={2}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    maxLength={240}
                    placeholder="Jalan, nomor rumah, blok, RT/RW, Cisauk"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-white border border-[#E5E7EB] text-sm text-[#0A1410] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#003D29] focus:ring-2 focus:ring-[#003D29]/15 resize-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="profile-landmark"
                  className="block text-xs font-semibold text-[#0A1410] mb-1.5"
                >
                  Patokan / Warna Pagar / Catatan Kurir
                </label>
                <input
                  id="profile-landmark"
                  type="text"
                  value={landmark}
                  onChange={(e) => setLandmark(e.target.value)}
                  maxLength={180}
                  placeholder="Contoh: Pagar hijau sebelah minimarket"
                  className="w-full h-11 px-3.5 rounded-xl bg-white border border-[#E5E7EB] text-sm text-[#0A1410] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#003D29] focus:ring-2 focus:ring-[#003D29]/15"
                />
              </div>

              <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs text-[#4B5563]">
                  Data tersimpan otomatis mengisi halaman Checkout agar lebih cepat.
                </p>
                <MotionButton
                  type="submit"
                  disabled={isSaving || uploadingPhoto}
                  className="h-11 px-6 rounded-xl bg-[#003D29] text-white text-sm font-semibold hover:bg-[#002B1D] disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  {isSaving ? (
                    <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.5} />
                  ) : (
                    <Save className="w-4 h-4" strokeWidth={1.5} />
                  )}
                  <span>{isSaving ? 'Menyimpan...' : 'Simpan Profil'}</span>
                </MotionButton>
              </div>
            </form>

            <LoyaltyCard compact />
          </>
        )}
      </main>

      <Footer storeSettings={storeSettings} />
      <CartDrawer />
      <TrackOrderModal />
    </div>
  );
}
