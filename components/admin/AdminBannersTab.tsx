'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  ImagePlus,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import {
  BANNER_PRESET_IMAGES,
  isSafeBannerImageUrl,
} from '@/lib/banners';
import {
  convertImageFileToWebp,
  uploadWebpToCloudinary,
} from '@/lib/imageToWebp';
import type { PromoBanner } from '@/types';

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

export function AdminBannersTab() {
  const { getIdToken } = useAuth();

  const [banners, setBanners] = useState<PromoBanner[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);

  const [badgeInput, setBadgeInput] = useState('PROMO SPESIAL');
  const [titleInput, setTitleInput] = useState('');
  const [subtitleInput, setSubtitleInput] = useState('');
  const [ctaLabelInput, setCtaLabelInput] = useState('Pesan Sekarang');
  const [ctaHrefInput, setCtaHrefInput] = useState('/menu');
  const [imageUrlInput, setImageUrlInput] = useState('/images/hero-editorial-coffee.jpg');
  const [sortOrderInput, setSortOrderInput] = useState('1');
  const [isActiveInput, setIsActiveInput] = useState(true);

  const [isSaving, setIsSaving] = useState(false);
  const [isSeeding, setIsSeeding] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME?.trim() ?? '';
  const uploadPreset =
    process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET?.trim() ?? '';
  const isCloudinaryConfigured = Boolean(cloudName && uploadPreset);

  const fetchBannersList = useCallback(async () => {
    let token = await getIdToken();
    if (!token) token = await getIdToken(true);
    if (!token) {
      throw new Error('Sesi admin tidak valid. Silakan masuk ulang.');
    }

    const res = await fetch('/api/admin/banners', {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    const data = (await res.json().catch(() => ({}))) as {
      banners?: PromoBanner[];
      error?: string;
    };
    if (!res.ok) {
      throw new Error(data.error || 'Gagal memuat daftar banner promo.');
    }
    return Array.isArray(data.banners) ? data.banners : [];
  }, [getIdToken]);

  const reloadBanners = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const list = await fetchBannersList();
      setBanners(list);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal memuat daftar banner promo.'
      );
    } finally {
      setLoading(false);
    }
  }, [fetchBannersList]);

  useEffect(() => {
    let cancelled = false;
    fetchBannersList()
      .then((list) => {
        if (cancelled) return;
        setBanners(list);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMsg(
          err instanceof Error ? err.message : 'Gagal memuat daftar banner promo.'
        );
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [fetchBannersList]);

  const openCreateForm = () => {
    setEditingId(null);
    setBadgeInput('PROMO SPESIAL');
    setTitleInput('');
    setSubtitleInput('');
    setCtaLabelInput('Pesan Sekarang');
    setCtaHrefInput('/menu');
    setImageUrlInput('/images/hero-editorial-coffee.jpg');
    setSortOrderInput(String(banners.length + 1));
    setIsActiveInput(true);
    setErrorMsg(null);
    setIsFormOpen(true);
  };

  const openEditForm = (banner: PromoBanner) => {
    setEditingId(banner.id);
    setBadgeInput(banner.badge);
    setTitleInput(banner.title);
    setSubtitleInput(banner.subtitle);
    setCtaLabelInput(banner.ctaLabel);
    setCtaHrefInput(banner.ctaHref);
    setImageUrlInput(banner.imageUrl);
    setSortOrderInput(String(banner.sortOrder));
    setIsActiveInput(banner.isActive);
    setErrorMsg(null);
    setIsFormOpen(true);
  };

  const handleUploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setErrorMsg('Format foto harus JPG, PNG, atau WebP.');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setErrorMsg('Ukuran foto maksimal 5 MB.');
      return;
    }
    if (!isCloudinaryConfigured) {
      setErrorMsg(
        'Cloudinary belum dikonfigurasi. Pilih preset lokal atau tempel URL gambar https://.'
      );
      return;
    }

    setIsUploading(true);
    try {
      const converted = await convertImageFileToWebp(file, 'banner');
      const uploaded = await uploadWebpToCloudinary(
        converted.file,
        'chescoffe-banners'
      );
      if (!uploaded.url || !isSafeBannerImageUrl(uploaded.url)) {
        throw new Error('URL gambar WebP banner tidak valid.');
      }
      setImageUrlInput(uploaded.url);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal mengunggah gambar WebP banner.'
      );
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    let token = await getIdToken();
    if (!token) token = await getIdToken(true);
    if (!token) {
      setErrorMsg('Sesi admin kedaluwarsa. Silakan muat ulang halaman.');
      return;
    }

    const payload: Record<string, unknown> = {
      ...(editingId ? { id: editingId } : {}),
      badge: badgeInput.trim(),
      title: titleInput.trim(),
      subtitle: subtitleInput.trim(),
      ctaLabel: ctaLabelInput.trim() || 'Pesan Sekarang',
      ctaHref: ctaHrefInput.trim() || '/menu',
      imageUrl: imageUrlInput.trim(),
      sortOrder: Number(sortOrderInput || 1),
      isActive: isActiveInput,
    };

    setIsSaving(true);
    try {
      const res = await fetch('/api/admin/banners', {
        method: editingId ? 'PATCH' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setErrorMsg(data.error || 'Gagal menyimpan banner promo.');
        return;
      }

      setSuccessMsg(
        editingId
          ? 'Banner promo berhasil diperbarui.'
          : 'Banner promo baru berhasil ditambahkan.'
      );
      setIsFormOpen(false);
      await reloadBanners();
    } catch {
      setErrorMsg('Koneksi terputus saat menyimpan banner.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSeedDefaults = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setIsSeeding(true);
    try {
      let token = await getIdToken();
      if (!token) token = await getIdToken(true);
      if (!token) {
        setErrorMsg('Sesi admin tidak valid.');
        return;
      }
      const res = await fetch('/api/admin/banners', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ seedDefaults: true }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setErrorMsg(data.error || 'Gagal mengisi banner default.');
        return;
      }
      setSuccessMsg('4 banner promo default Chescoffe berhasil dimuat.');
      await reloadBanners();
    } catch {
      setErrorMsg('Gagal menghubungi server.');
    } finally {
      setIsSeeding(false);
    }
  };

  const handleToggleActive = async (banner: PromoBanner) => {
    setTogglingId(banner.id);
    setErrorMsg(null);
    try {
      let token = await getIdToken();
      if (!token) token = await getIdToken(true);
      if (!token) return;

      const res = await fetch('/api/admin/banners', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          id: banner.id,
          isActive: !banner.isActive,
        }),
      });
      if (res.ok) {
        setBanners((prev) =>
          prev.map((b) =>
            b.id === banner.id ? { ...b, isActive: !b.isActive } : b
          )
        );
      }
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    setErrorMsg(null);
    try {
      let token = await getIdToken();
      if (!token) token = await getIdToken(true);
      if (!token) return;

      const res = await fetch(
        `/api/admin/banners?id=${encodeURIComponent(id)}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      if (res.ok) {
        setBanners((prev) => prev.filter((b) => b.id !== id));
        setConfirmDeleteId(null);
        setSuccessMsg('Banner promo dihapus.');
      }
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold tracking-[-0.02em] text-[#0A1410]">
            Banner Promo Storefront ({banners.length})
          </h2>
          <p className="text-xs text-[#4B5563] mt-0.5">
            Atur slide carousel promo di halaman utama &amp; katalog menu Chescoffe.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleSeedDefaults()}
            disabled={isSeeding}
            className="h-10 px-3 rounded-xl bg-white border border-[#E5E7EB] text-xs font-medium text-[#003D29] hover:border-[#003D29]/40 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
          >
            {isSeeding ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" strokeWidth={1.5} />
            )}
            <span>Muat 4 Banner Default</span>
          </button>

          <button
            type="button"
            onClick={() => void reloadBanners()}
            disabled={loading}
            className="h-10 px-3 rounded-xl bg-white border border-[#E5E7EB] text-xs font-medium text-[#0A1410] hover:border-[#003D29]/40 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
              strokeWidth={1.5}
            />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={openCreateForm}
            className="h-10 px-4 rounded-xl bg-[#003D29] text-white text-xs font-medium hover:bg-[#002B1D] transition-colors inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" strokeWidth={1.5} />
            <span>Tambah Banner</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl bg-[#FEF2F2] border border-[#B91C1C]/30 px-4 py-3 text-xs text-[#B91C1C] flex items-start gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.5} />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="rounded-xl bg-[#E6F2EE] border border-[#003D29]/25 px-4 py-3 text-xs text-[#003D29] flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" strokeWidth={1.5} />
            {successMsg}
          </span>
          <button
            type="button"
            onClick={() => setSuccessMsg(null)}
            aria-label="Tutup pesan"
          >
            <X className="w-3.5 h-3.5" strokeWidth={1.5} />
          </button>
        </div>
      )}

      {isFormOpen && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-[#003D29]/25 rounded-2xl p-5 space-y-4 shadow-[0_4px_20px_rgba(0,61,41,0.06)]"
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E5E7EB]">
            <div className="flex items-center gap-2">
              <ImagePlus className="w-4 h-4 text-[#003D29]" strokeWidth={1.5} />
              <h3 className="text-sm font-semibold text-[#0A1410]">
                {editingId ? 'Edit Banner Promo' : 'Tambah Banner Promo Baru'}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setIsFormOpen(false)}
              className="w-8 h-8 rounded-lg bg-[#F5F7F6] border border-[#E5E7EB] flex items-center justify-center text-[#4B5563]"
            >
              <X className="w-4 h-4" strokeWidth={1.5} />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-[#0A1410] mb-1">
                Label Badge
              </label>
              <input
                type="text"
                maxLength={32}
                value={badgeInput}
                onChange={(e) => setBadgeInput(e.target.value)}
                placeholder="GRATIS ONGKIR"
                className="w-full h-10 px-3 rounded-lg bg-[#F5F7F6] border border-[#E5E7EB] text-sm text-[#0A1410] focus:outline-none focus:border-[#003D29]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#0A1410] mb-1">
                Urutan Tampil
              </label>
              <input
                type="number"
                min={0}
                max={999}
                value={sortOrderInput}
                onChange={(e) => setSortOrderInput(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[#F5F7F6] border border-[#E5E7EB] text-sm font-mono tabular-nums text-[#0A1410] focus:outline-none focus:border-[#003D29]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#0A1410] mb-1">
                Judul Banner *
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={titleInput}
                onChange={(e) => setTitleInput(e.target.value)}
                placeholder="Gratis Ongkir (Min. 35K)"
                className="w-full h-10 px-3 rounded-lg bg-[#F5F7F6] border border-[#E5E7EB] text-sm text-[#0A1410] focus:outline-none focus:border-[#003D29]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#0A1410] mb-1">
                Subjudul Deskripsi *
              </label>
              <textarea
                rows={2}
                required
                minLength={4}
                maxLength={200}
                value={subtitleInput}
                onChange={(e) => setSubtitleInput(e.target.value)}
                placeholder="Antar cepat Zona 1 (≤ 4 km) dari Sukamulya..."
                className="w-full px-3 py-2 rounded-lg bg-[#F5F7F6] border border-[#E5E7EB] text-sm text-[#0A1410] focus:outline-none focus:border-[#003D29]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#0A1410] mb-1">
                Teks Tombol CTA
              </label>
              <input
                type="text"
                maxLength={40}
                value={ctaLabelInput}
                onChange={(e) => setCtaLabelInput(e.target.value)}
                placeholder="Pesan Sekarang"
                className="w-full h-10 px-3 rounded-lg bg-[#F5F7F6] border border-[#E5E7EB] text-sm text-[#0A1410] focus:outline-none focus:border-[#003D29]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#0A1410] mb-1">
                Tujuan Link CTA (Relatif)
              </label>
              <input
                type="text"
                maxLength={160}
                value={ctaHrefInput}
                onChange={(e) => setCtaHrefInput(e.target.value)}
                placeholder="/menu"
                className="w-full h-10 px-3 rounded-lg bg-[#F5F7F6] border border-[#E5E7EB] text-sm font-mono text-[#0A1410] focus:outline-none focus:border-[#003D29]"
              />
            </div>

            <div className="sm:col-span-2 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-medium text-[#0A1410]">
                  Gambar Banner (URL / Upload) *
                </label>
                {isCloudinaryConfigured && (
                  <button
                    type="button"
                    disabled={isUploading}
                    onClick={() => fileInputRef.current?.click()}
                    className="h-8 px-2.5 rounded-lg bg-[#E6F2EE] text-[#003D29] text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {isUploading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <UploadCloud className="w-3.5 h-3.5" strokeWidth={1.5} />
                    )}
                    <span>Upload Foto</span>
                  </button>
                )}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleUploadImage}
                  className="hidden"
                />
              </div>

              <input
                type="text"
                required
                value={imageUrlInput}
                onChange={(e) => setImageUrlInput(e.target.value)}
                placeholder="/images/hero-editorial-coffee.jpg"
                className="w-full h-10 px-3 rounded-lg bg-[#F5F7F6] border border-[#E5E7EB] text-xs font-mono text-[#0A1410] focus:outline-none focus:border-[#003D29]"
              />

              <div className="flex flex-wrap gap-1.5">
                {BANNER_PRESET_IMAGES.map((preset) => (
                  <button
                    key={preset.url}
                    type="button"
                    onClick={() => setImageUrlInput(preset.url)}
                    className={`h-7 px-2.5 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                      imageUrlInput === preset.url
                        ? 'bg-[#003D29] text-white border-[#003D29]'
                        : 'bg-[#F5F7F6] text-[#4B5563] border-[#E5E7EB] hover:border-[#003D29]/40'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="sm:col-span-2 flex items-center justify-between bg-[#F5F7F6] border border-[#E5E7EB] rounded-lg px-3 h-10">
              <span className="text-xs font-medium text-[#0A1410]">
                {isActiveInput ? 'Banner Aktif di Storefront' : 'Disembunyikan'}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={isActiveInput}
                onClick={() => setIsActiveInput((prev) => !prev)}
                className={`relative w-10 h-6 rounded-full transition-colors ${
                  isActiveInput ? 'bg-[#003D29]' : 'bg-[#D4D4CE]'
                }`}
              >
                <span
                  className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                    isActiveInput ? 'translate-x-5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setIsFormOpen(false)}
              className="h-10 px-4 rounded-xl bg-white border border-[#E5E7EB] text-xs font-medium text-[#4B5563]"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="h-10 px-5 rounded-xl bg-[#003D29] text-white text-xs font-semibold hover:bg-[#002B1D] transition-colors inline-flex items-center gap-2 disabled:opacity-50"
            >
              {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{editingId ? 'Simpan Perubahan' : 'Simpan Banner'}</span>
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div aria-busy="true" aria-label="Menyiapkan banner promo" className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {Array.from({ length: 2 }).map((_, idx) => (
            <div key={idx} className="bg-white border border-black/5 rounded-2xl overflow-hidden p-4 space-y-3">
              <div className="aspect-[16/7] w-full rounded-xl chescoffe-shimmer" />
              <div className="h-4 w-44 rounded-md chescoffe-shimmer" />
              <div className="h-3 w-64 rounded-md chescoffe-shimmer" />
            </div>
          ))}
        </div>
      ) : banners.length === 0 ? (
        <div className="bg-white border border-black/5 rounded-2xl p-10 text-center space-y-3 shadow-[0_4px_20px_rgba(0,61,41,0.05)]">
          <div className="w-11 h-11 rounded-xl bg-[#E6F2EE] text-[#003D29] flex items-center justify-center mx-auto">
            <ImagePlus className="w-5 h-5" strokeWidth={1.5} />
          </div>
          <p className="text-sm font-semibold text-[#0A1410]">
            Belum ada banner tersimpan di Firestore
          </p>
          <p className="text-xs text-[#4B5563] max-w-sm mx-auto">
            Storefront saat ini memakai 4 banner promo bawaan. Klik tombol &ldquo;Muat 4 Banner Default&rdquo; untuk mengeditnya langsung dari sini.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {banners.map((banner) => (
            <div
              key={banner.id}
              className="bg-white border border-black/5 rounded-2xl overflow-hidden shadow-[0_4px_20px_rgba(0,61,41,0.05)] flex flex-col"
            >
              <div className="relative h-32 bg-[#0A1410]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={banner.imageUrl}
                  alt={banner.title}
                  className="w-full h-full object-cover opacity-75"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0A1410]/85 via-[#003D29]/45 to-transparent p-3.5 flex flex-col justify-between">
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2 py-0.5 rounded-md bg-white/15 border border-white/20 text-[10px] font-semibold text-white uppercase tracking-wider">
                      #{banner.sortOrder} · {banner.badge}
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={banner.isActive}
                      disabled={togglingId === banner.id}
                      onClick={() => void handleToggleActive(banner)}
                      className={`relative w-9 h-5 rounded-full transition-colors cursor-pointer ${
                        banner.isActive ? 'bg-[#003D29]' : 'bg-white/30'
                      }`}
                    >
                      <span
                        className={`block w-3.5 h-3.5 rounded-full bg-white transition-transform ${
                          banner.isActive ? 'translate-x-4.5' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>
                  <p className="text-sm font-semibold text-white truncate">
                    {banner.title}
                  </p>
                </div>
              </div>

              <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-xs text-[#4B5563] line-clamp-2">
                    {banner.subtitle}
                  </p>
                  <p className="text-[11px] font-mono text-[#003D29]">
                    CTA: {banner.ctaLabel} → {banner.ctaHref}
                  </p>
                </div>

                <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-[#E5E7EB]">
                  {confirmDeleteId === banner.id ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="h-8 px-2.5 rounded-lg bg-[#F5F7F6] border border-[#E5E7EB] text-[11px] font-medium text-[#4B5563]"
                      >
                        Batal
                      </button>
                      <button
                        type="button"
                        disabled={deletingId === banner.id}
                        onClick={() => void handleDelete(banner.id)}
                        className="h-8 px-2.5 rounded-lg bg-[#B91C1C] text-white text-[11px] font-medium inline-flex items-center gap-1"
                      >
                        Hapus
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => openEditForm(banner)}
                        className="h-8 px-3 rounded-lg bg-[#F5F7F6] border border-[#E5E7EB] text-xs font-medium text-[#0A1410] hover:border-[#003D29]/40 transition-colors inline-flex items-center gap-1.5"
                      >
                        <Pencil className="w-3.5 h-3.5" strokeWidth={1.5} />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(banner.id)}
                        aria-label={`Hapus banner ${banner.title}`}
                        className="w-8 h-8 rounded-lg bg-[#F5F7F6] border border-[#E5E7EB] text-[#4B5563] hover:text-[#B91C1C] hover:border-[#B91C1C]/40 transition-colors flex items-center justify-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
