'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  Bike,
  Camera,
  CheckCircle2,
  ChevronRight,
  Coffee,
  Compass,
  Home,
  Loader2,
  LocateFixed,
  LogIn,
  LogOut,
  MapPin,
  Phone,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  User as UserIcon,
  X,
} from 'lucide-react';
import { useUser } from '@/context/UserContext';
import { useUI } from '@/context/UIContext';
import {
  buildDiceBearAvatarUrl,
  generateForestGreenSvgAvatar,
  processAndUploadProfilePhoto,
} from '@/lib/avatar';
import {
  buildGeocodeQueryFromAdminArea,
  EMPTY_ADDRESS_DETAIL,
  formatFullIndonesianAddress,
  mergeAdminAreaPreservingHouseDetails,
  sanitizeRtRw,
  type AddressAdminArea,
  type AddressDetail,
  type GeocodeSearchSuggestion,
} from '@/lib/address';
import {
  loadGuestProfileFromStorage,
  saveGuestProfileToStorage,
} from '@/lib/guest-profile';
import {
  isValidCoordinate,
  isValidIndonesianWhatsApp,
  OUTLET_LAT,
  OUTLET_LNG,
  type Coordinates,
} from '@/lib/shipping';
import { BuyerAppShell } from '@/components/BuyerAppShell';
import { LoyaltyCard } from '@/components/LoyaltyCard';
import { MotionButton, MotionLink } from '@/components/ui/MotionButton';
import { SkeletonBlock } from '@/components/ui/SkeletonShimmer';

const LocationPickerMap = dynamic(
  () => import('@/components/LocationPickerMap'),
  {
    ssr: false,
    loading: () => (
      <div
        aria-busy="true"
        aria-label="Menyiapkan peta lokasi"
        className="w-full h-[240px] rounded-[20px] border border-black/5 bg-white p-3"
      >
        <SkeletonBlock className="w-full h-full rounded-[14px]" />
      </div>
    ),
  }
);

const DEFAULT_PROFILE_COORDS: Coordinates = {
  lat: Number((OUTLET_LAT + 0.0034).toFixed(6)),
  lng: Number((OUTLET_LNG + 0.0032).toFixed(6)),
};

export function ProfileClient() {
  const router = useRouter();
  const {
    user,
    profile: userProfile,
    loading,
    isEmailVerified,
    saveProfile,
    switchGoogleAccount,
    logout,
  } = useUser();
  const { showToast } = useUI();

  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [photoURL, setPhotoURL] = useState<string | null>(null);
  const [avatarSeed, setAvatarSeed] = useState(0);

  // Complete Indonesian Address + Mapbox Coordinates
  const [addressDetail, setAddressDetail] = useState<AddressDetail>({
    ...EMPTY_ADDRESS_DETAIL,
  });
  const [coords, setCoords] = useState<Coordinates>(DEFAULT_PROFILE_COORDS);
  const [flyTrigger, setFlyTrigger] = useState(0);
  const [isAdminManuallyEdited, setIsAdminManuallyEdited] = useState(false);

  // Mapbox search + reverse geocode + Auto-GPS state
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState<GeocodeSearchSuggestion[]>([]);
  const [searchingAddress, setSearchingAddress] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [isReverseGeocoding, setIsReverseGeocoding] = useState(false);
  const [isRecenteringPin, setIsRecenteringPin] = useState(false);
  const [locatingGps, setLocatingGps] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  const [hydratedUid, setHydratedUid] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isSwitchingAccount, setIsSwitchingAccount] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const skipNextReverseRef = useRef(true);

  const isHydrated = Boolean(user && hydratedUid === user.uid);

  // Wait strictly until auth & profile loading settle (`!loading && user !== null`),
  // and re-hydrate automatically whenever the signed-in UID changes (e.g. account switch).
  useEffect(() => {
    if (loading || !user || hydratedUid === user.uid) return;

    const timer = window.setTimeout(() => {
      const localGuest = loadGuestProfileFromStorage();
      setDisplayName(
        userProfile?.displayName ||
          user.displayName ||
          localGuest?.name ||
          ''
      );
      setPhone(userProfile?.phone || localGuest?.phone || '');
      setPhotoURL(userProfile?.photoURL || user.photoURL || null);

      const savedDetail =
        userProfile?.addressDetail || localGuest?.addressDetail;
      const fallbackAddress =
        userProfile?.address || localGuest?.address || '';
      const fallbackLandmark =
        userProfile?.landmark || localGuest?.landmark || '';

      setAddressDetail({
        province: savedDetail?.province ?? '',
        city: savedDetail?.city ?? '',
        district: savedDetail?.district ?? '',
        subdistrict: savedDetail?.subdistrict ?? '',
        street: savedDetail?.street || fallbackAddress,
        rt: savedDetail?.rt ?? '',
        rw: savedDetail?.rw ?? '',
        blockNumber: savedDetail?.blockNumber ?? '',
        landmark: savedDetail?.landmark || fallbackLandmark,
      });

      const savedLat = userProfile?.savedLat ?? localGuest?.lat ?? null;
      const savedLng = userProfile?.savedLng ?? localGuest?.lng ?? null;
      if (
        typeof savedLat === 'number' &&
        typeof savedLng === 'number' &&
        isValidCoordinate(savedLat, savedLng)
      ) {
        skipNextReverseRef.current = true;
        setCoords({ lat: savedLat, lng: savedLng });
      } else {
        skipNextReverseRef.current = true;
        setCoords(DEFAULT_PROFILE_COORDS);
      }

      setErrorMsg(null);
      setSuccessMsg(null);
      setHydratedUid(user.uid);
    }, 0);

    return () => window.clearTimeout(timer);
  }, [loading, hydratedUid, user, userProfile]);

  // 400ms debounced Mapbox reverse geocoding whenever pin moves
  useEffect(() => {
    if (!isHydrated) return;
    if (skipNextReverseRef.current) {
      skipNextReverseRef.current = false;
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setIsReverseGeocoding(true);
      try {
        const res = await fetch(
          `/api/geocode/reverse?lat=${coords.lat}&lng=${coords.lng}`,
          { signal: controller.signal, cache: 'no-store' }
        );
        if (!res.ok) return;
        const data = (await res.json()) as {
          source?: string;
          adminArea?: AddressAdminArea;
        };
        if (data.source === 'mapbox' && data.adminArea) {
          setAddressDetail((prev) =>
            mergeAdminAreaPreservingHouseDetails(prev, data.adminArea!)
          );
          setIsAdminManuallyEdited(false);
        }
      } catch {
        // Silent graceful fallback
      } finally {
        if (!controller.signal.aborted) {
          setIsReverseGeocoding(false);
        }
      }
    }, 400);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [coords.lat, coords.lng, isHydrated]);

  // 350ms debounced Mapbox autocomplete search
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 3) {
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearchingAddress(true);
      try {
        const res = await fetch(
          `/api/geocode/search?q=${encodeURIComponent(trimmed)}`,
          { signal: controller.signal, cache: 'no-store' }
        );
        if (!res.ok) return;
        const data = (await res.json()) as {
          suggestions?: GeocodeSearchSuggestion[];
        };
        setSuggestions(Array.isArray(data.suggestions) ? data.suggestions : []);
      } catch {
        // Ignore aborted requests
      } finally {
        if (!controller.signal.aborted) {
          setSearchingAddress(false);
        }
      }
    }, 350);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery]);

  const handlePinCoordsChange = useCallback((nextCoords: Coordinates) => {
    skipNextReverseRef.current = false;
    setGpsError(null);
    setCoords({
      lat: Number(nextCoords.lat.toFixed(6)),
      lng: Number(nextCoords.lng.toFixed(6)),
    });
  }, []);

  const handleAutoGps = () => {
    setGpsError(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsError('Perangkat tidak mendukung GPS otomatis.');
      return;
    }
    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = Number(position.coords.latitude.toFixed(6));
        const lng = Number(position.coords.longitude.toFixed(6));
        setLocatingGps(false);
        if (isValidCoordinate(lat, lng)) {
          skipNextReverseRef.current = false;
          setCoords({ lat, lng });
          setFlyTrigger((n) => n + 1);
          showToast('Lokasi GPS ditemukan', 'success');
        }
      },
      (err) => {
        setLocatingGps(false);
        setGpsError(
          err.code === err.PERMISSION_DENIED
            ? 'Izin lokasi ditolak. Aktifkan izin lokasi atau geser pin peta.'
            : 'Gagal membaca GPS. Geser pin secara manual.'
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
    );
  };

  const handleSelectSuggestion = (item: GeocodeSearchSuggestion) => {
    skipNextReverseRef.current = true;
    setCoords({
      lat: Number(item.lat.toFixed(6)),
      lng: Number(item.lng.toFixed(6)),
    });
    setFlyTrigger((n) => n + 1);
    setAddressDetail((prev) =>
      mergeAdminAreaPreservingHouseDetails(prev, item.adminArea)
    );
    setIsAdminManuallyEdited(false);
    setSearchQuery(item.label);
    setShowSuggestions(false);
    setSuggestions([]);
    showToast('Pin lokasi & alamat diperbarui', 'info');
  };

  const handleRecenterPinToAddress = async () => {
    const query = buildGeocodeQueryFromAdminArea(addressDetail);
    if (!query || query.length < 3) {
      showToast('Isi nama jalan/kelurahan dulu.', 'info');
      return;
    }
    setIsRecenteringPin(true);
    try {
      const res = await fetch(
        `/api/geocode/search?q=${encodeURIComponent(query)}`,
        { cache: 'no-store' }
      );
      if (!res.ok) {
        showToast('Gagal mencari koordinat alamat.', 'error');
        return;
      }
      const data = (await res.json()) as {
        suggestions?: GeocodeSearchSuggestion[];
      };
      const best = data.suggestions?.[0];
      if (!best) {
        showToast('Alamat tidak ditemukan di peta. Geser pin manual.', 'info');
        return;
      }
      skipNextReverseRef.current = true;
      setCoords({
        lat: Number(best.lat.toFixed(6)),
        lng: Number(best.lng.toFixed(6)),
      });
      setFlyTrigger((n) => n + 1);
      setIsAdminManuallyEdited(false);
      showToast('Pin disesuaikan ke alamat', 'success');
    } catch {
      showToast('Koneksi peta terputus.', 'error');
    } finally {
      setIsRecenteringPin(false);
    }
  };

  const updateAdminField = (field: keyof AddressAdminArea, value: string) => {
    setAddressDetail((prev) => ({ ...prev, [field]: value }));
    setIsAdminManuallyEdited(true);
  };

  const handleRandomAvatar = () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    const nextSeed = avatarSeed + 1;
    setAvatarSeed(nextSeed);
    const seedBase =
      displayName.trim() || user?.email?.split('@')[0] || 'chescoffe';
    const randomSuffix = Math.random().toString(36).slice(2, 8);
    const diceBearUrl = buildDiceBearAvatarUrl(
      `${seedBase}-${nextSeed}-${randomSuffix}`
    );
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
      showToast('Foto profil siap disimpan', 'success');
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal memproses foto profil. Pilih gambar lain.';
      setErrorMsg(msg);
      showToast(msg, 'error');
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
    const formattedAddress = formatFullIndonesianAddress(addressDetail);
    const trimmedLandmark = addressDetail.landmark.trim();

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
      await saveProfile({
        displayName: trimmedName,
        phone: trimmedPhone,
        address: formattedAddress,
        landmark: trimmedLandmark,
        addressDetail,
        savedLat: coords.lat,
        savedLng: coords.lng,
        photoURL,
      });

      saveGuestProfileToStorage({
        name: trimmedName,
        phone: trimmedPhone,
        address: formattedAddress,
        landmark: trimmedLandmark,
        addressDetail,
        lat: coords.lat,
        lng: coords.lng,
      });

      setSuccessMsg(
        'Profil & alamat Mapbox berhasil disimpan — otomatis mengisi halaman Checkout.'
      );
      showToast('Profil & alamat berhasil disimpan!', 'success');
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal menyimpan profil. Silakan coba lagi.';
      setErrorMsg(msg);
      showToast(msg, 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSwitchGoogleAccount = async () => {
    if (isSwitchingAccount || isLoggingOut) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setIsSwitchingAccount(true);
    try {
      const nextUser = await switchGoogleAccount();
      if (nextUser) {
        setHydratedUid(null);
        showToast(
          `Berhasil beralih ke ${nextUser.email || 'akun Google baru'}`,
          'success'
        );
      }
    } catch {
      showToast('Gagal beralih akun Google. Silakan coba lagi.', 'error');
    } finally {
      setIsSwitchingAccount(false);
    }
  };

  const handleLogout = async () => {
    if (isLoggingOut || isSwitchingAccount) return;
    setIsLoggingOut(true);
    try {
      await logout();
      setHydratedUid(null);
      showToast('Berhasil keluar', 'success');
      router.push('/');
    } catch {
      showToast('Gagal keluar dari akun. Silakan coba lagi.', 'error');
    } finally {
      setIsLoggingOut(false);
    }
  };

  const effectivePreview =
    photoURL ||
    generateForestGreenSvgAvatar(
      displayName || user?.email || 'Chescoffe',
      avatarSeed
    );

  return (
    <BuyerAppShell
      mode="subpage"
      title="Profil & Alamat"
      subtitle="Member Chescoffe"
      backHref="/"
      rightAction={
        <Link
          href="/orders"
          className="h-9 px-3 rounded-full bg-white/85 border border-black/8 text-[11px] font-semibold text-[#003D29] hover:bg-[#E6F2EE] active:scale-[0.97] transition-all inline-flex items-center gap-1.5 whitespace-nowrap"
        >
          <Coffee className="w-3.5 h-3.5" strokeWidth={1.75} />
          <span>Pesanan</span>
        </Link>
      }
    >
      {loading ? (
        <div className="space-y-4">
          <SkeletonBlock className="h-44 rounded-[24px] border border-black/5" />
          <SkeletonBlock className="h-80 rounded-[24px] border border-black/5" />
        </div>
      ) : !user ? (
        <section className="glass-card-list rounded-[24px] p-8 text-center space-y-4 my-4">
          <div className="w-14 h-14 rounded-full bg-[#E6F2EE] text-[#003D29] flex items-center justify-center mx-auto">
            <UserIcon className="w-6 h-6" strokeWidth={1.75} />
          </div>
          <h2 className="text-lg font-bold tracking-tight text-[#0A1410]">
            Masuk untuk Mengelola Profil Member
          </h2>
          <p className="text-[13px] text-[#4B5563] leading-relaxed max-w-sm mx-auto">
            Simpan foto profil, nomor WhatsApp, titik peta GPS, dan alamat
            lengkap agar checkout berikutnya jauh lebih cepat.
          </p>
          <MotionLink
            href="/login?next=/profile"
            className="inline-flex items-center justify-center gap-2 h-12 px-6 rounded-full bg-[#003D29] text-white text-sm font-semibold hover:bg-[#002B1D] transition-colors shadow-[0_10px_24px_rgba(0,61,41,0.25)]"
          >
            <LogIn className="w-4 h-4" strokeWidth={1.75} />
            <span>Masuk / Daftar Sekarang</span>
          </MotionLink>
        </section>
      ) : (
        <div className="space-y-6">
          {user?.email?.trim().toLowerCase() === 'chestacoffe@gmail.com' && (
            <section
              aria-labelledby="profile-admin-shortcuts-heading"
              data-testid="profile-admin-access-card"
              className="rounded-[24px] bg-white/85 backdrop-blur-md border border-[#003D29]/15 p-5 shadow-[0_10px_28px_rgba(0,61,41,0.08)] space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-2xl bg-[#003D29] text-white flex items-center justify-center shrink-0 shadow-[0_6px_18px_rgba(0,61,41,0.25)]">
                    <ShieldCheck className="w-5 h-5" strokeWidth={1.75} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium tracking-wide uppercase text-[#003D29]">
                      Akun Pemilik &amp; Admin
                    </p>
                    <h2
                      id="profile-admin-shortcuts-heading"
                      className="text-base tracking-tight font-bold leading-tight text-[#0A1410]"
                    >
                      Akses Cepat Operasional Chescoffe
                    </h2>
                    <p className="mt-0.5 text-xs font-medium tracking-wide text-neutral-500 truncate">
                      {user.email}
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <MotionLink
                  href="/admin"
                  data-testid="profile-open-admin-btn"
                  className="h-12 px-4 rounded-[18px] bg-[#003D29] text-white text-sm font-semibold hover:bg-[#002B1D] transition-colors inline-flex items-center justify-center gap-2 shadow-[0_8px_20px_rgba(0,61,41,0.22)]"
                >
                  <ShieldCheck className="w-4 h-4 shrink-0" strokeWidth={2} />
                  <span>Buka Dashboard Admin</span>
                </MotionLink>

                <MotionLink
                  href="/courier"
                  data-testid="profile-open-courier-btn"
                  className="h-12 px-4 rounded-[18px] bg-[#E6F2EE] border border-[#003D29]/15 text-[#003D29] text-sm font-semibold hover:bg-[#D5EAE2] transition-colors inline-flex items-center justify-center gap-2"
                >
                  <Bike className="w-4 h-4 shrink-0" strokeWidth={2} />
                  <span>Halaman Kurir</span>
                </MotionLink>
              </div>
            </section>
          )}

          {!isEmailVerified && (
            <div className="rounded-[22px] bg-[#E6F2EE] border border-[#003D29]/20 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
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
                className="h-9 px-4 rounded-full bg-[#003D29] text-white text-xs font-semibold hover:bg-[#002B1D] inline-flex items-center justify-center whitespace-nowrap shrink-0"
              >
                Verifikasi Email
              </Link>
            </div>
          )}

          <form
            onSubmit={handleSubmit}
            className="glass-card-list rounded-[24px] p-5 sm:p-6 space-y-6"
            noValidate
          >
            {/* Avatar & Photo Upload Row */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-4 pb-5 border-b border-black/5">
              <div className="relative w-20 h-20 rounded-full overflow-hidden border-2 border-white ring-2 ring-[#003D29]/15 bg-[#E6F2EE] shrink-0">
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
                  <h2 className="text-base font-bold text-[#0A1410] truncate">
                    {displayName || userProfile?.displayName || user.email}
                  </h2>
                  <p className="text-xs text-[#4B5563] truncate">
                    {user.email}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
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
                    className="h-9 px-4 rounded-full bg-[#003D29] text-white text-xs font-semibold hover:bg-[#002B1D] disabled:opacity-60 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>Upload Foto</span>
                  </MotionButton>

                  <MotionButton
                    type="button"
                    onClick={handleRandomAvatar}
                    className="h-9 px-4 rounded-full bg-[#E6F2EE] text-[#003D29] text-xs font-semibold hover:bg-[#D5EAE2] transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>Acak Avatar</span>
                  </MotionButton>
                </div>
              </div>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-2xl bg-[#FEF2F2] border border-[#B91C1C]/25 px-4 py-3 flex items-start gap-2.5 text-xs text-[#B91C1C]"
              >
                <AlertCircle
                  className="w-4 h-4 shrink-0 mt-0.5"
                  strokeWidth={1.75}
                />
                <span>{errorMsg}</span>
              </div>
            )}

            {successMsg && (
              <div
                role="status"
                className="rounded-2xl bg-[#E6F2EE] border border-[#003D29]/20 px-4 py-3 flex items-start gap-2.5 text-xs text-[#002B1D]"
              >
                <CheckCircle2
                  className="w-4 h-4 text-[#003D29] shrink-0 mt-0.5"
                  strokeWidth={1.75}
                />
                <span>{successMsg}</span>
              </div>
            )}

            {/* Personal Identity */}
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
                    strokeWidth={1.6}
                  />
                  <input
                    id="profile-display-name"
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    maxLength={100}
                    placeholder="Nama lengkap Anda"
                    className="w-full h-11 pl-10 pr-3.5 rounded-2xl bg-[#F5F7F6] border border-black/8 text-sm text-[#0A1410] placeholder:text-[#9CA3AF] focus:outline-none focus:bg-white focus:border-[#003D29] focus:ring-2 focus:ring-[#003D29]/15"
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
                    strokeWidth={1.6}
                  />
                  <input
                    id="profile-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    maxLength={24}
                    placeholder="0812xxxxxxxx"
                    className="w-full h-11 pl-10 pr-3.5 rounded-2xl bg-[#F5F7F6] border border-black/8 text-sm font-mono tabular-nums text-[#0A1410] placeholder:font-sans placeholder:text-[#9CA3AF] focus:outline-none focus:bg-white focus:border-[#003D29] focus:ring-2 focus:ring-[#003D29]/15"
                  />
                </div>
              </div>
            </div>

            {/* Mapbox + Auto-GPS Address Section */}
            <div className="pt-4 border-t border-black/5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[#0A1410] flex items-center gap-1.5">
                    <MapPin className="w-4 h-4 text-[#003D29]" strokeWidth={1.85} />
                    <span>Alamat Utama &amp; Titik Peta</span>
                  </h3>
                  <p className="text-[11px] text-[#4B5563] mt-0.5">
                    Otomatis sinkron ke form Checkout saat kamu memesan kopi.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleAutoGps}
                  disabled={locatingGps}
                  data-testid="profile-auto-gps-btn"
                  className="h-9 px-3.5 rounded-full bg-[#003D29] text-white text-xs font-semibold hover:bg-[#002B1D] active:scale-[0.97] disabled:opacity-60 transition-all inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {locatingGps ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <LocateFixed className="w-3.5 h-3.5" strokeWidth={2} />
                  )}
                  <span>{locatingGps ? 'Mendeteksi...' : 'Lokasi Saya'}</span>
                </button>
              </div>

              {gpsError && (
                <p
                  role="alert"
                  className="text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#B91C1C]/20 rounded-xl px-3 py-2"
                >
                  {gpsError}
                </p>
              )}

              {/* Mapbox Autocomplete Search */}
              <div className="relative">
                <Search
                  className="w-4 h-4 text-[#4B5563] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  strokeWidth={1.75}
                />
                <input
                  type="text"
                  value={searchQuery}
                  onFocus={() => setShowSuggestions(true)}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setSearchQuery(nextVal);
                    setShowSuggestions(true);
                    if (nextVal.trim().length < 3) {
                      setSuggestions([]);
                      setSearchingAddress(false);
                    }
                  }}
                  placeholder="Cari perumahan, jalan, atau cluster (Mapbox)..."
                  aria-label="Cari alamat profil"
                  className="w-full h-11 pl-10 pr-9 rounded-full bg-[#F5F7F6] border border-black/8 text-xs sm:text-sm text-[#0A1410] placeholder:text-[#9CA3AF] focus:outline-none focus:bg-white focus:border-[#003D29] focus:ring-2 focus:ring-[#003D29]/15"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSuggestions([]);
                      setShowSuggestions(false);
                    }}
                    aria-label="Hapus pencarian"
                    className="w-7 h-7 rounded-full text-[#4B5563] hover:text-[#0A1410] absolute right-2 top-1/2 -translate-y-1/2 flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}

                {showSuggestions &&
                  (searchingAddress || suggestions.length > 0) && (
                    <div className="absolute z-30 left-0 right-0 mt-1.5 rounded-2xl bg-white border border-black/10 shadow-[0_14px_34px_rgba(0,61,41,0.14)] overflow-hidden max-h-56 overflow-y-auto">
                      {searchingAddress && suggestions.length === 0 ? (
                        <div className="px-4 py-3 text-xs text-[#4B5563] flex items-center gap-2">
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#003D29]" />
                          <span>Mencari lokasi...</span>
                        </div>
                      ) : (
                        suggestions.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleSelectSuggestion(item)}
                            className="w-full px-4 py-2.5 text-left hover:bg-[#E6F2EE]/60 border-b last:border-b-0 border-black/5 flex items-start gap-2.5 cursor-pointer"
                          >
                            <MapPin
                              className="w-3.5 h-3.5 text-[#003D29] shrink-0 mt-0.5"
                              strokeWidth={1.75}
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-[#0A1410] truncate">
                                {item.label}
                              </p>
                              <p className="text-[11px] text-[#4B5563] line-clamp-1">
                                {item.placeName}
                              </p>
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                  )}
              </div>

              {/* Interactive Draggable Pin Map */}
              <div className="relative rounded-[20px] overflow-hidden border border-black/8">
                <LocationPickerMap
                  position={coords}
                  flyTrigger={flyTrigger}
                  onCenterChange={handlePinCoordsChange}
                />
                {isReverseGeocoding && (
                  <div className="absolute top-3 left-3 z-20 glass-light rounded-full px-3 py-1 text-[11px] font-medium text-[#003D29] inline-flex items-center gap-1.5">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>Membaca alamat...</span>
                  </div>
                )}
              </div>

              {/* Bagian A: Area Administratif (Auto-filled from Mapbox, manually editable) */}
              <div className="space-y-3 rounded-2xl bg-[#F5F7F6] border border-black/5 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#003D29]">
                    Bagian A · Wilayah (Sinkron Peta)
                  </p>
                  {isAdminManuallyEdited && (
                    <button
                      type="button"
                      onClick={() => void handleRecenterPinToAddress()}
                      disabled={isRecenteringPin}
                      className="text-[11px] font-semibold text-[#003D29] hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Compass className="w-3 h-3" />
                      <span>
                        {isRecenteringPin
                          ? 'Menyesuaikan...'
                          : 'Sesuaikan Pin ke Alamat'}
                      </span>
                    </button>
                  )}
                </div>

                {isAdminManuallyEdited && (
                  <p className="text-[11px] text-[#003D29] bg-[#E6F2EE] px-2.5 py-1.5 rounded-xl">
                    Koordinat peta tetap tersinkron. Tekan &ldquo;Sesuaikan Pin ke
                    Alamat&rdquo; bila ingin memindahkan pin.
                  </p>
                )}

                <div>
                  <label
                    htmlFor="profile-street"
                    className="block text-[11px] font-semibold text-[#4B5563] mb-1"
                  >
                    Nama Jalan / Perumahan / Cluster
                  </label>
                  <input
                    id="profile-street"
                    type="text"
                    value={addressDetail.street}
                    onChange={(e) => updateAdminField('street', e.target.value)}
                    maxLength={140}
                    placeholder="Jl. Raya Cisauk / Perumahan..."
                    className="w-full h-10 px-3 rounded-xl bg-white border border-black/8 text-xs text-[#0A1410] focus:outline-none focus:border-[#003D29]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label
                      htmlFor="profile-subdistrict"
                      className="block text-[11px] font-semibold text-[#4B5563] mb-1"
                    >
                      Kelurahan / Desa
                    </label>
                    <input
                      id="profile-subdistrict"
                      type="text"
                      value={addressDetail.subdistrict}
                      onChange={(e) =>
                        updateAdminField('subdistrict', e.target.value)
                      }
                      maxLength={80}
                      placeholder="Sukamulya"
                      className="w-full h-10 px-3 rounded-xl bg-white border border-black/8 text-xs text-[#0A1410] focus:outline-none focus:border-[#003D29]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="profile-district"
                      className="block text-[11px] font-semibold text-[#4B5563] mb-1"
                    >
                      Kecamatan
                    </label>
                    <input
                      id="profile-district"
                      type="text"
                      value={addressDetail.district}
                      onChange={(e) =>
                        updateAdminField('district', e.target.value)
                      }
                      maxLength={80}
                      placeholder="Cisauk"
                      className="w-full h-10 px-3 rounded-xl bg-white border border-black/8 text-xs text-[#0A1410] focus:outline-none focus:border-[#003D29]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="profile-city"
                      className="block text-[11px] font-semibold text-[#4B5563] mb-1"
                    >
                      Kota / Kabupaten
                    </label>
                    <input
                      id="profile-city"
                      type="text"
                      value={addressDetail.city}
                      onChange={(e) => updateAdminField('city', e.target.value)}
                      maxLength={80}
                      placeholder="Kab. Tangerang"
                      className="w-full h-10 px-3 rounded-xl bg-white border border-black/8 text-xs text-[#0A1410] focus:outline-none focus:border-[#003D29]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="profile-province"
                      className="block text-[11px] font-semibold text-[#4B5563] mb-1"
                    >
                      Provinsi
                    </label>
                    <input
                      id="profile-province"
                      type="text"
                      value={addressDetail.province}
                      onChange={(e) =>
                        updateAdminField('province', e.target.value)
                      }
                      maxLength={80}
                      placeholder="Banten"
                      className="w-full h-10 px-3 rounded-xl bg-white border border-black/8 text-xs text-[#0A1410] focus:outline-none focus:border-[#003D29]"
                    />
                  </div>
                </div>
              </div>

              {/* Bagian B: Detail Rumah (NEVER overwritten when map pin moves) */}
              <div className="space-y-3 rounded-2xl bg-[#F5F7F6] border border-black/5 p-4">
                <p className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#003D29] flex items-center gap-1.5">
                  <Home className="w-3.5 h-3.5" strokeWidth={1.85} />
                  <span>Bagian B · Detail Rumah (Aman dari Geser Pin)</span>
                </p>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label
                      htmlFor="profile-rt"
                      className="block text-[11px] font-semibold text-[#4B5563] mb-1"
                    >
                      RT
                    </label>
                    <input
                      id="profile-rt"
                      type="text"
                      inputMode="numeric"
                      value={addressDetail.rt}
                      onChange={(e) =>
                        setAddressDetail((prev) => ({
                          ...prev,
                          rt: sanitizeRtRw(e.target.value),
                        }))
                      }
                      maxLength={4}
                      placeholder="001"
                      className="w-full h-10 px-3 rounded-xl bg-white border border-black/8 font-mono tabular-nums text-xs text-[#0A1410] focus:outline-none focus:border-[#003D29]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="profile-rw"
                      className="block text-[11px] font-semibold text-[#4B5563] mb-1"
                    >
                      RW
                    </label>
                    <input
                      id="profile-rw"
                      type="text"
                      inputMode="numeric"
                      value={addressDetail.rw}
                      onChange={(e) =>
                        setAddressDetail((prev) => ({
                          ...prev,
                          rw: sanitizeRtRw(e.target.value),
                        }))
                      }
                      maxLength={4}
                      placeholder="002"
                      className="w-full h-10 px-3 rounded-xl bg-white border border-black/8 font-mono tabular-nums text-xs text-[#0A1410] focus:outline-none focus:border-[#003D29]"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="profile-block"
                    className="block text-[11px] font-semibold text-[#4B5563] mb-1"
                  >
                    Blok &amp; Nomor Rumah
                  </label>
                  <input
                    id="profile-block"
                    type="text"
                    value={addressDetail.blockNumber}
                    onChange={(e) =>
                      setAddressDetail((prev) => ({
                        ...prev,
                        blockNumber: e.target.value.slice(0, 60),
                      }))
                    }
                    maxLength={60}
                    placeholder="Blok B2 No. 14"
                    className="w-full h-10 px-3 rounded-xl bg-white border border-black/8 text-xs text-[#0A1410] focus:outline-none focus:border-[#003D29]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="profile-landmark"
                    className="block text-[11px] font-semibold text-[#4B5563] mb-1"
                  >
                    Patokan / Warna Pagar / Catatan Kurir
                  </label>
                  <input
                    id="profile-landmark"
                    type="text"
                    value={addressDetail.landmark}
                    onChange={(e) =>
                      setAddressDetail((prev) => ({
                        ...prev,
                        landmark: e.target.value.slice(0, 180),
                      }))
                    }
                    maxLength={180}
                    placeholder="Contoh: Pagar hijau sebelah minimarket"
                    className="w-full h-10 px-3 rounded-xl bg-white border border-black/8 text-xs text-[#0A1410] focus:outline-none focus:border-[#003D29]"
                  />
                </div>
              </div>
            </div>

            <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs text-[#4B5563]">
                Koordinat:{' '}
                <span className="font-mono tabular-nums text-[#0A1410]">
                  {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)}
                </span>
              </p>
              <MotionButton
                type="submit"
                disabled={isSaving || uploadingPhoto}
                className="h-12 px-6 rounded-full bg-[#003D29] text-white text-sm font-semibold hover:bg-[#002B1D] disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shadow-[0_10px_24px_rgba(0,61,41,0.24)]"
              >
                {isSaving ? (
                  <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.75} />
                ) : (
                  <Save className="w-4 h-4" strokeWidth={1.75} />
                )}
                <span>{isSaving ? 'Menyimpan...' : 'Simpan Profil'}</span>
              </MotionButton>
            </div>
          </form>

          <LoyaltyCard compact />

          {/* Apple Settings Style: Account & Session Controls */}
          <section
            aria-label="Pengaturan Akun dan Sesi"
            data-testid="profile-account-session-section"
            className="space-y-2.5"
          >
            <p className="px-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#4B5563]">
              Akun &amp; Sesi
            </p>
            <div className="glass-card-list rounded-[24px] overflow-hidden divide-y divide-black/[0.06]">
              <button
                type="button"
                onClick={() => void handleSwitchGoogleAccount()}
                disabled={isSwitchingAccount || isLoggingOut}
                data-testid="btn-switch-google-account"
                className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-[#E6F2EE]/55 active:bg-[#E6F2EE]/80 disabled:opacity-60 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-9 h-9 rounded-full bg-[#E6F2EE] text-[#003D29] flex items-center justify-center shrink-0">
                    {isSwitchingAccount ? (
                      <Loader2
                        className="w-4 h-4 animate-spin"
                        strokeWidth={1.85}
                      />
                    ) : (
                      <RefreshCw className="w-4 h-4" strokeWidth={1.85} />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#0A1410]">
                      {isSwitchingAccount
                        ? 'Membuka Pemilih Akun Google...'
                        : 'Beralih Akun Google'}
                    </p>
                    <p className="text-xs text-[#4B5563] truncate">
                      Masuk dengan akun Google lain ({user.email})
                    </p>
                  </div>
                </div>
                <ChevronRight
                  className="w-4 h-4 text-[#9CA3AF] shrink-0"
                  strokeWidth={1.75}
                />
              </button>

              <button
                type="button"
                onClick={() => void handleLogout()}
                disabled={isLoggingOut || isSwitchingAccount}
                data-testid="btn-logout-account"
                className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-[#FEF2F2]/75 active:bg-[#FEF2F2] disabled:opacity-60 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-9 h-9 rounded-full bg-[#FEF2F2] text-[#B91C1C] flex items-center justify-center shrink-0">
                    {isLoggingOut ? (
                      <Loader2
                        className="w-4 h-4 animate-spin"
                        strokeWidth={1.85}
                      />
                    ) : (
                      <LogOut className="w-4 h-4" strokeWidth={1.85} />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#B91C1C]">
                      {isLoggingOut ? 'Keluar dari Sesi...' : 'Keluar (Logout)'}
                    </p>
                    <p className="text-xs text-[#4B5563]">
                      Akhiri sesi di perangkat ini dan kembali ke Beranda
                    </p>
                  </div>
                </div>
                <ChevronRight
                  className="w-4 h-4 text-[#B91C1C]/60 shrink-0"
                  strokeWidth={1.75}
                />
              </button>
            </div>
          </section>
        </div>
      )}
    </BuyerAppShell>
  );
}
