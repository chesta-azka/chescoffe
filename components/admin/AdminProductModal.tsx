'use client';

import React, { useRef, useState } from 'react';
import Image from 'next/image';
import {
  AlertCircle,
  Check,
  ImagePlus,
  Link2,
  Loader2,
  Star,
  Upload,
  X,
} from 'lucide-react';
import type { Product, ProductCategory } from '@/types';
import { isSafeImageUrl, slugifyProductName } from '@/lib/admin-utils';

export interface ProductFormValues {
  id?: string;
  name: string;
  slug: string;
  description: string;
  category: ProductCategory;
  base_price: number;
  image_url: string;
  is_available: boolean;
  is_featured: boolean;
  sort_order: number;
}

interface AdminProductModalProps {
  initialProduct: Product | null;
  nextSortOrder: number;
  onClose: () => void;
  onSave: (values: ProductFormValues) => Promise<void>;
}

const CATEGORIES: ProductCategory[] = ['Coffee', 'Non-Coffee', 'Literan'];
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5MB

export function AdminProductModal({
  initialProduct,
  nextSortOrder,
  onClose,
  onSave,
}: AdminProductModalProps) {
  const [name, setName] = useState(initialProduct?.name ?? '');
  const [category, setCategory] = useState<ProductCategory>(
    initialProduct?.category ?? 'Coffee'
  );
  const [basePrice, setBasePrice] = useState(
    initialProduct ? String(initialProduct.base_price) : '28000'
  );
  const [description, setDescription] = useState(
    initialProduct?.description ?? ''
  );
  const [imageUrl, setImageUrl] = useState(
    initialProduct?.image_url ?? '/images/coffee-aren-latte.jpg'
  );
  const [sortOrder, setSortOrder] = useState(
    initialProduct ? String(initialProduct.sort_order) : String(nextSortOrder)
  );
  const [isAvailable, setIsAvailable] = useState(
    initialProduct?.is_available ?? true
  );
  const [isFeatured, setIsFeatured] = useState(
    initialProduct?.is_featured ?? false
  );

  const [isUploading, setIsUploading] = useState(false);
  const [uploadSuccess, setUploadSuccess] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME?.trim() ?? '';
  const uploadPreset =
    process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET?.trim() ?? '';
  const isCloudinaryConfigured = Boolean(cloudName && uploadPreset);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadError(null);
    setUploadSuccess(false);

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setUploadError('Format foto harus JPG, PNG, atau WebP.');
      return;
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      setUploadError('Ukuran foto maksimal 5 MB.');
      return;
    }

    if (!isCloudinaryConfigured) {
      setUploadError(
        'NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME dan NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET belum diisi. Gunakan input URL gambar manual di bawah.'
      );
      return;
    }

    setIsUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('upload_preset', uploadPreset);
      formData.append('folder', 'chescoffe-menu');

      const res = await fetch(
        `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`,
        {
          method: 'POST',
          body: formData,
        }
      );

      const data = (await res.json()) as {
        secure_url?: string;
        error?: { message?: string };
      };

      if (!res.ok || !data.secure_url || !isSafeImageUrl(data.secure_url)) {
        throw new Error(
          data.error?.message || 'Gagal mengunggah foto ke Cloudinary.'
        );
      }

      setImageUrl(data.secure_url);
      setUploadSuccess(true);
    } catch (err) {
      setUploadError(
        err instanceof Error
          ? err.message
          : 'Gagal mengunggah foto. Silakan gunakan input URL manual.'
      );
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedName = name.trim();
    const trimmedDesc = description.trim();
    const trimmedImg = imageUrl.trim();
    const parsedPrice = Number(basePrice);
    const parsedOrder = Number(sortOrder);

    if (trimmedName.length < 2 || trimmedName.length > 100) {
      setFormError('Nama menu harus 2–100 karakter.');
      return;
    }

    if (trimmedDesc.length < 4 || trimmedDesc.length > 300) {
      setFormError('Deskripsi singkat harus 4–300 karakter.');
      return;
    }

    if (!Number.isFinite(parsedPrice) || parsedPrice < 0 || parsedPrice > 10000000) {
      setFormError('Masukkan harga menu yang valid (Rp 0 – Rp 10.000.000).');
      return;
    }

    if (!isSafeImageUrl(trimmedImg)) {
      setFormError(
        'URL gambar harus berupa link https:// yang valid atau path lokal /images/...'
      );
      return;
    }

    setIsSaving(true);
    try {
      await onSave({
        id: initialProduct?.id,
        name: trimmedName,
        slug: initialProduct?.slug || slugifyProductName(trimmedName),
        description: trimmedDesc,
        category,
        base_price: Math.round(parsedPrice),
        image_url: trimmedImg,
        is_available: isAvailable,
        is_featured: isFeatured,
        sort_order: Number.isFinite(parsedOrder)
          ? Math.max(0, Math.min(10000, Math.round(parsedOrder)))
          : nextSortOrder,
      });
      onClose();
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'Gagal menyimpan menu ke Firestore.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const hasValidPreview = isSafeImageUrl(imageUrl);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#111827]/45 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-modal-title"
    >
      <div className="w-full max-w-[520px] max-h-[92vh] overflow-y-auto bg-[#F9FAF8] border border-[#E5E7EB] rounded-t-2xl sm:rounded-2xl">
        <div className="sticky top-0 z-10 bg-[#F9FAF8] border-b border-[#E5E7EB] px-5 py-4 flex items-center justify-between gap-3">
          <div>
            <h2
              id="product-modal-title"
              className="text-base font-semibold tracking-[-0.02em] text-[#111827]"
            >
              {initialProduct ? 'Edit Menu' : 'Tambah Menu Baru'}
            </h2>
            <p className="text-xs text-[#4B5563] mt-0.5">
              Perubahan langsung tampil di katalog pelanggan Chescoffe.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal"
            className="w-9 h-9 rounded-lg bg-white border border-[#E5E7EB] text-[#4B5563] hover:text-[#111827] flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" strokeWidth={1.5} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Photo Upload (Cloudinary Unsigned) + Manual URL */}
          <div className="bg-white border border-[#E5E7EB] rounded-xl p-4 space-y-3">
            <div className="flex items-start gap-3.5">
              <div className="relative w-20 h-20 rounded-xl overflow-hidden bg-[#F9FAF8] border border-[#E5E7EB] shrink-0 flex items-center justify-center">
                {hasValidPreview ? (
                  <Image
                    src={imageUrl}
                    alt={name || 'Preview foto menu'}
                    fill
                    sizes="80px"
                    referrerPolicy="no-referrer"
                    className="object-cover"
                  />
                ) : (
                  <ImagePlus
                    className="w-5 h-5 text-[#4B5563]"
                    strokeWidth={1.5}
                  />
                )}
              </div>

              <div className="flex-1 min-w-0 space-y-2">
                <div>
                  <p className="text-xs font-medium text-[#111827]">
                    Foto Menu (Rasio 1:1)
                  </p>
                  <p className="text-[11px] text-[#4B5563]">
                    Upload langsung ke Cloudinary gratis atau tempel URL gambar.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isUploading}
                    className="h-9 px-3 rounded-lg bg-[#006041] text-white text-xs font-medium hover:bg-[#004B32] transition-colors inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {isUploading ? (
                      <Loader2
                        className="w-3.5 h-3.5 animate-spin"
                        strokeWidth={1.5}
                      />
                    ) : (
                      <Upload className="w-3.5 h-3.5" strokeWidth={1.5} />
                    )}
                    <span>
                      {isUploading ? 'Mengunggah...' : 'Upload via Cloudinary'}
                    </span>
                  </button>

                  {uploadSuccess && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#15803D]">
                      <Check className="w-3.5 h-3.5" strokeWidth={1.5} />
                      Terunggah
                    </span>
                  )}
                </div>
              </div>
            </div>

            {uploadError && (
              <div
                role="alert"
                className="rounded-lg bg-[#F9FAF8] border border-[#B45309]/30 px-3 py-2 text-[11px] text-[#B45309] flex items-start gap-2"
              >
                <AlertCircle
                  className="w-3.5 h-3.5 shrink-0 mt-0.5"
                  strokeWidth={1.5}
                />
                <span>{uploadError}</span>
              </div>
            )}

            <div>
              <label
                htmlFor="product-image-url"
                className="flex items-center gap-1.5 text-[11px] font-medium text-[#4B5563] mb-1"
              >
                <Link2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span>URL Gambar Manual (Cadangan)</span>
              </label>
              <input
                id="product-image-url"
                type="text"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="https://res.cloudinary.com/... atau /images/coffee-aren-latte.jpg"
                className="w-full h-10 px-3 rounded-lg bg-[#F9FAF8] border border-[#E5E7EB] text-xs font-mono text-[#111827] focus:outline-none focus:border-[#006041]"
              />
            </div>
          </div>

          {/* Core Fields */}
          <div className="bg-white border border-[#E5E7EB] rounded-xl p-4 space-y-3.5">
            <div>
              <label
                htmlFor="product-name"
                className="block text-xs font-medium text-[#111827] mb-1"
              >
                Nama Menu *
              </label>
              <input
                id="product-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Contoh: Aren Signature Latte"
                className="w-full h-10 px-3 rounded-lg bg-[#F9FAF8] border border-[#E5E7EB] text-sm text-[#111827] focus:outline-none focus:border-[#006041]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="product-category"
                  className="block text-xs font-medium text-[#111827] mb-1"
                >
                  Kategori *
                </label>
                <select
                  id="product-category"
                  value={category}
                  onChange={(e) =>
                    setCategory(e.target.value as ProductCategory)
                  }
                  className="w-full h-10 px-3 rounded-lg bg-[#F9FAF8] border border-[#E5E7EB] text-sm text-[#111827] focus:outline-none focus:border-[#006041]"
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="product-price"
                  className="block text-xs font-medium text-[#111827] mb-1"
                >
                  Harga Dasar (Rp) *
                </label>
                <input
                  id="product-price"
                  type="number"
                  min={0}
                  step={500}
                  required
                  value={basePrice}
                  onChange={(e) => setBasePrice(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[#F9FAF8] border border-[#E5E7EB] text-sm font-mono tabular-nums text-[#111827] focus:outline-none focus:border-[#006041]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="product-description"
                className="block text-xs font-medium text-[#111827] mb-1"
              >
                Deskripsi Singkat *
              </label>
              <textarea
                id="product-description"
                rows={2}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Profil rasa singkat 1–2 baris..."
                className="w-full p-3 rounded-lg bg-[#F9FAF8] border border-[#E5E7EB] text-sm text-[#111827] focus:outline-none focus:border-[#006041] resize-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3 items-center pt-1">
              <div>
                <label
                  htmlFor="product-sort-order"
                  className="block text-xs font-medium text-[#111827] mb-1"
                >
                  Urutan Tampil
                </label>
                <input
                  id="product-sort-order"
                  type="number"
                  min={0}
                  max={10000}
                  value={sortOrder}
                  onChange={(e) => setSortOrder(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[#F9FAF8] border border-[#E5E7EB] text-sm font-mono tabular-nums text-[#111827] focus:outline-none focus:border-[#006041]"
                />
              </div>

              <div className="flex items-center justify-between bg-[#F9FAF8] border border-[#E5E7EB] rounded-lg px-3 h-10 mt-5">
                <span className="text-xs font-medium text-[#111827]">
                  {isAvailable ? 'Tersedia' : 'Habis'}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isAvailable}
                  onClick={() => setIsAvailable((prev) => !prev)}
                  className={`relative w-10 h-6 rounded-full transition-colors ${
                    isAvailable ? 'bg-[#15803D]' : 'bg-[#D4D4CE]'
                  }`}
                >
                  <span
                    className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                      isAvailable ? 'translate-x-5' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between bg-[#F9FAF8] border border-[#E5E7EB] rounded-lg px-3 py-2.5">
              <div className="flex items-center gap-2 min-w-0 pr-3">
                <Star
                  className={`w-4 h-4 shrink-0 ${
                    isFeatured ? 'text-[#B45309]' : 'text-[#4B5563]'
                  }`}
                  strokeWidth={1.5}
                />
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[#111827]">
                    Menu Unggulan (Tampil di Landing Page)
                  </p>
                  <p className="text-[11px] text-[#4B5563]">
                    Menampilkan menu ini pada bagian Signature di halaman utama.
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={isFeatured}
                aria-label="Tampilkan sebagai menu unggulan di landing page"
                onClick={() => setIsFeatured((prev) => !prev)}
                className={`relative w-10 h-6 rounded-full transition-colors shrink-0 ${
                  isFeatured ? 'bg-[#B45309]' : 'bg-[#D4D4CE]'
                }`}
              >
                <span
                  className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                    isFeatured ? 'translate-x-5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </div>

          {formError && (
            <div
              role="alert"
              className="bg-white border border-[#B91C1C]/35 rounded-xl p-3 text-xs text-[#B91C1C] flex items-start gap-2"
            >
              <AlertCircle
                className="w-4 h-4 shrink-0 mt-0.5"
                strokeWidth={1.5}
              />
              <span>{formError}</span>
            </div>
          )}

          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 h-11 rounded-xl bg-white border border-[#E5E7EB] text-xs font-medium text-[#111827] hover:border-[#006041]/40 transition-colors"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSaving || isUploading}
              className="flex-1 h-11 rounded-xl bg-[#006041] text-white text-xs font-medium hover:bg-[#004B32] transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {isSaving && (
                <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.5} />
              )}
              <span>{initialProduct ? 'Simpan Perubahan' : 'Tambah Menu'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
