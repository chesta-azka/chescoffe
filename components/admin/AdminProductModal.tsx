'use client';

import React, { useRef, useState } from 'react';
import Image from 'next/image';
import {
  AlertCircle,
  Check,
  ImagePlus,
  Loader2,
  Plus,
  ShieldCheck,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  AdminProduct,
  AdminProductVariant,
  ProductCategory,
  ProductVariantId,
} from '@/types';
import { isSafeImageUrl, slugifyProductName } from '@/lib/admin-utils';
import { formatRupiah } from '@/lib/cart-utils';
import {
  convertImageFileToWebp,
  uploadWebpToCloudinary,
} from '@/lib/imageToWebp';
import { DEFAULT_PRODUCT_STOCK, MAX_PRODUCT_STOCK } from '@/lib/order-hardening';
import {
  buildDefaultHppMap,
  buildDefaultVariantsForProduct,
  calculateDiscountPercent,
  calculateVariantMargin,
  normalizeProductImages,
  parseFreePriceString,
  sanitizeNumericDigits,
  VARIANT_IDS,
  VARIANT_META,
} from '@/lib/product-variants';

export interface ProductFormValues {
  id?: string;
  name: string;
  slug: string;
  description: string;
  category: ProductCategory;
  base_price: number;
  stock: number;
  image_url: string;
  images: string[];
  variants: AdminProductVariant[];
  is_available: boolean;
  is_featured: boolean;
  sort_order: number;
}

interface AdminProductModalProps {
  initialProduct: AdminProduct | null;
  nextSortOrder: number;
  onClose: () => void;
  onSave: (values: ProductFormValues) => Promise<void>;
}

interface VariantDraft {
  id: ProductVariantId;
  label: string;
  price: string;
  compareAtPrice: string;
  hpp: string;
  stock: string;
  isAvailable: boolean;
}

const CATEGORIES: ProductCategory[] = ['Coffee', 'Non-Coffee', 'Literan'];
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5MB

function buildInitialVariantDrafts(
  product: AdminProduct | null
): Record<ProductVariantId, VariantDraft> {
  const category = product?.category ?? 'Coffee';
  const basePrice = product?.base_price ?? 28000;
  const stock =
    typeof product?.stock === 'number' ? product.stock : DEFAULT_PRODUCT_STOCK;
  const isAvailable = product?.is_available ?? true;

  const defaults = buildDefaultVariantsForProduct({
    category,
    basePrice,
    stock,
    isAvailable,
  });
  const defaultHpp = buildDefaultHppMap(defaults);

  const byId = new Map<ProductVariantId, AdminProductVariant>();
  for (const v of product?.variants ?? []) {
    byId.set(v.id, v);
  }

  const drafts = {} as Record<ProductVariantId, VariantDraft>;
  for (const vid of VARIANT_IDS) {
    const existing = byId.get(vid);
    const fallback = defaults.find((d) => d.id === vid)!;
    const price = existing ? existing.price : fallback.price;
    const hpp =
      existing && typeof existing.hpp === 'number'
        ? existing.hpp
        : defaultHpp[vid];
    drafts[vid] = {
      id: vid,
      label: existing?.label ?? fallback.label,
      price: String(price),
      compareAtPrice:
        existing?.compareAtPrice && existing.compareAtPrice > price
          ? String(existing.compareAtPrice)
          : fallback.compareAtPrice
            ? String(fallback.compareAtPrice)
            : '',
      hpp: String(hpp),
      stock: String(existing ? existing.stock : fallback.stock),
      isAvailable: existing ? existing.isAvailable : fallback.isAvailable,
    };
  }
  return drafts;
}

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
  const [description, setDescription] = useState(
    initialProduct?.description ?? ''
  );
  const [images, setImages] = useState<string[]>(() =>
    initialProduct
      ? normalizeProductImages(initialProduct.images, initialProduct.image_url)
      : ['/images/coffee-aren-latte.jpg', '/images/hero-editorial-coffee.jpg']
  );
  const [variantsDraft, setVariantsDraft] = useState<
    Record<ProductVariantId, VariantDraft>
  >(() => buildInitialVariantDrafts(initialProduct));

  const [sortOrder, setSortOrder] = useState(
    initialProduct ? String(initialProduct.sort_order) : String(nextSortOrder)
  );
  const [isAvailable, setIsAvailable] = useState(
    initialProduct?.is_available ?? true
  );
  const [isFeatured, setIsFeatured] = useState(
    initialProduct?.is_featured ?? false
  );

  const [uploadingIndex, setUploadingIndex] = useState<number | null>(null);
  const [uploadSuccessIndex, setUploadSuccessIndex] = useState<number | null>(
    null
  );
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingUploadSlotRef = useRef<number>(0);

  const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME?.trim() ?? '';
  const uploadPreset =
    process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET?.trim() ?? '';
  const isCloudinaryConfigured = Boolean(cloudName && uploadPreset);

  const triggerSlotUpload = (slotIndex: number) => {
    pendingUploadSlotRef.current = slotIndex;
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const slotIndex = pendingUploadSlotRef.current;
    if (!file) return;

    setUploadError(null);
    setUploadSuccessIndex(null);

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
        'NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME dan NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET belum diisi. Gunakan input URL gambar manual.'
      );
      return;
    }

    setUploadingIndex(slotIndex);
    try {
      const converted = await convertImageFileToWebp(file, 'menu');
      const uploaded = await uploadWebpToCloudinary(
        converted.file,
        'chescoffe-menu'
      );

      if (!uploaded.url || !isSafeImageUrl(uploaded.url)) {
        throw new Error('URL foto WebP dari Cloudinary tidak valid.');
      }

      const secureUrl = uploaded.url;
      setImages((prev) =>
        prev.map((img, idx) => (idx === slotIndex ? secureUrl : img))
      );
      setUploadSuccessIndex(slotIndex);
    } catch (err) {
      setUploadError(
        err instanceof Error
          ? err.message
          : 'Gagal mengunggah foto WebP. Silakan gunakan input URL manual.'
      );
    } finally {
      setUploadingIndex(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const updateVariantField = (
    vid: ProductVariantId,
    field: keyof VariantDraft,
    value: string | boolean
  ) => {
    setVariantsDraft((prev) => {
      const current = prev[vid];
      const next: VariantDraft = {
        ...current,
        [field]: value,
      } as VariantDraft;
      if (field === 'stock' && value === '0') {
        next.isAvailable = false;
      }
      return { ...prev, [vid]: next };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedName = name.trim();
    const trimmedDesc = description.trim();
    const parsedOrder = Number(sortOrder);

    if (trimmedName.length < 2 || trimmedName.length > 100) {
      setFormError('Nama menu harus 2–100 karakter.');
      return;
    }

    if (trimmedDesc.length < 4 || trimmedDesc.length > 300) {
      setFormError('Deskripsi singkat harus 4–300 karakter.');
      return;
    }

    const cleanedImages = images.map((u) => u.trim()).filter(Boolean);
    if (cleanedImages.length < 2 || cleanedImages.length > 4) {
      setFormError('Sediakan 2 sampai 4 foto produk untuk galeri geser.');
      return;
    }

    for (let i = 0; i < cleanedImages.length; i += 1) {
      if (!isSafeImageUrl(cleanedImages[i])) {
        setFormError(
          `Foto #${i + 1} harus menggunakan URL https:// yang valid atau path lokal /images/...`
        );
        return;
      }
    }

    const builtVariants: AdminProductVariant[] = [];
    for (const vid of VARIANT_IDS) {
      const draft = variantsDraft[vid];
      const meta = VARIANT_META[vid];
      const price = parseFreePriceString(draft.price);
      const hpp =
        draft.hpp.trim() === '' ? 0 : parseFreePriceString(draft.hpp);
      const stock =
        draft.stock.trim() === '' ? 0 : parseFreePriceString(draft.stock);
      const compareAtRaw = draft.compareAtPrice.trim()
        ? parseFreePriceString(draft.compareAtPrice)
        : null;

      if (price === null || price < 0 || price > 10000000) {
        setFormError(
          `Harga jual varian ${meta.shortLabel} wajib berupa angka mulai dari 0.`
        );
        return;
      }

      if (hpp === null || hpp < 0 || hpp > 10000000) {
        setFormError(
          `Harga modal (HPP) varian ${meta.shortLabel} wajib berupa angka mulai dari 0.`
        );
        return;
      }

      if (stock === null || stock < 0 || stock > MAX_PRODUCT_STOCK) {
        setFormError(
          `Stok varian ${meta.shortLabel} harus bilangan bulat 0–${MAX_PRODUCT_STOCK}.`
        );
        return;
      }

      if (
        draft.compareAtPrice.trim() !== '' &&
        (compareAtRaw === null || compareAtRaw < 0 || compareAtRaw > 10000000)
      ) {
        setFormError(`Harga coret varian ${meta.shortLabel} tidak valid.`);
        return;
      }

      const compareAtPrice =
        compareAtRaw !== null && compareAtRaw > price ? compareAtRaw : null;

      builtVariants.push({
        id: vid,
        type: meta.type,
        label: draft.label.trim() || meta.defaultLabel,
        price,
        compareAtPrice,
        hpp,
        stock,
        isAvailable: draft.isAvailable && stock > 0,
      });
    }

    const activeVariants = builtVariants.filter(
      (v) => v.isAvailable && v.stock > 0 && v.price >= 0
    );
    const totalStock = builtVariants.reduce((sum, v) => sum + v.stock, 0);
    const lowestPrice =
      activeVariants.length > 0
        ? Math.min(...activeVariants.map((v) => v.price))
        : Math.min(...builtVariants.map((v) => v.price));

    setIsSaving(true);
    try {
      await onSave({
        id: initialProduct?.id,
        name: trimmedName,
        slug: initialProduct?.slug || slugifyProductName(trimmedName),
        description: trimmedDesc,
        category,
        base_price: lowestPrice,
        stock: totalStock,
        image_url: cleanedImages[0],
        images: cleanedImages,
        variants: builtVariants,
        is_available: totalStock === 0 ? false : isAvailable,
        is_featured: isFeatured,
        sort_order: Number.isFinite(parsedOrder)
          ? Math.max(0, Math.min(10000, Math.round(parsedOrder)))
          : nextSortOrder,
      });
      onClose();
    } catch (err) {
      setFormError(
        err instanceof Error && err.message.trim()
          ? err.message
          : 'Gagal menyimpan menu ke server/Firestore. Periksa koneksi dan coba lagi.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0A1410]/45 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-modal-title"
    >
      <div className="w-full max-w-[680px] max-h-[92vh] overflow-y-auto bg-[#F5F7F6] border border-[#E5E7EB] rounded-t-2xl sm:rounded-2xl">
        <div className="sticky top-0 z-10 bg-[#F5F7F6]/95 backdrop-blur-md border-b border-[#E5E7EB] px-5 py-4 flex items-center justify-between gap-3">
          <div>
            <h2
              id="product-modal-title"
              className="text-base font-semibold tracking-[-0.02em] text-[#0A1410]"
            >
              {initialProduct ? 'Edit Menu & Varian HPP' : 'Tambah Menu Baru'}
            </h2>
            <p className="text-xs text-[#4B5563] mt-0.5">
              2–4 foto galeri, 3 ukuran varian, &amp; modal HPP rahasia khusus Admin.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal"
            className="w-9 h-9 rounded-lg bg-white border border-[#E5E7EB] text-[#4B5563] hover:text-[#0A1410] flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" strokeWidth={1.5} />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="p-5 space-y-4">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleFileChange}
            className="hidden"
          />

          {/* 2–4 Photo Gallery Manager */}
          <div className="bg-white border border-[#E5E7EB] rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-[#0A1410]">
                  Galeri Foto Produk (2–4 Foto)
                </p>
                <p className="text-[11px] text-[#4B5563]">
                  Foto ke-1 menjadi cover kartu menu; semua foto bisa digeser pembeli.
                </p>
              </div>
              {images.length < 4 && (
                <button
                  type="button"
                  onClick={() =>
                    setImages((prev) => [
                      ...prev,
                      '/images/coffee-spanish-latte.jpg',
                    ])
                  }
                  className="h-8 px-2.5 rounded-lg bg-[#E6F2EE] border border-[#003D29]/25 text-[11px] font-medium text-[#003D29] hover:bg-[#003D29] hover:text-white transition-colors inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" strokeWidth={1.5} />
                  <span>Tambah Foto</span>
                </button>
              )}
            </div>

            {uploadError && (
              <div
                role="alert"
                className="rounded-lg bg-[#F5F7F6] border border-[#B45309]/30 px-3 py-2 text-[11px] text-[#B45309] flex items-start gap-2"
              >
                <AlertCircle
                  className="w-3.5 h-3.5 shrink-0 mt-0.5"
                  strokeWidth={1.5}
                />
                <span>{uploadError}</span>
              </div>
            )}

            <div className="space-y-2.5">
              {images.map((imgUrl, index) => {
                const valid = isSafeImageUrl(imgUrl);
                const isUploadingSlot = uploadingIndex === index;
                const isUploadedSlot = uploadSuccessIndex === index;
                return (
                  <div
                    key={`img-slot-${index}`}
                    className="flex items-center gap-2.5 bg-[#F5F7F6] border border-[#E5E7EB] rounded-xl p-2"
                  >
                    <div className="relative w-12 h-12 rounded-lg overflow-hidden bg-white border border-[#E5E7EB] shrink-0 flex items-center justify-center">
                      {valid ? (
                        <Image
                          src={imgUrl}
                          alt={`Foto ${index + 1}`}
                          fill
                          sizes="48px"
                          referrerPolicy="no-referrer"
                          className="object-cover"
                        />
                      ) : (
                        <ImagePlus
                          className="w-4 h-4 text-[#4B5563]"
                          strokeWidth={1.5}
                        />
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-[11px] font-medium text-[#0A1410]">
                          Foto #{index + 1}{' '}
                          {index === 0 && (
                            <span className="text-[#003D29]">(Utama)</span>
                          )}
                        </span>
                        {isUploadedSlot && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[#003D29]">
                            <Check className="w-3 h-3" strokeWidth={1.5} />
                            Terunggah
                          </span>
                        )}
                      </div>
                      <input
                        type="text"
                        value={imgUrl}
                        onChange={(e) => {
                          const val = e.target.value;
                          setImages((prev) =>
                            prev.map((item, idx) => (idx === index ? val : item))
                          );
                        }}
                        placeholder="https://res.cloudinary.com/... atau /images/..."
                        className="w-full h-8 px-2.5 rounded-lg bg-white border border-[#E5E7EB] text-[11px] font-mono text-[#0A1410] focus:outline-none focus:border-[#003D29]"
                      />
                    </div>

                    <button
                      type="button"
                      disabled={uploadingIndex !== null}
                      onClick={() => triggerSlotUpload(index)}
                      title="Upload via Cloudinary"
                      className="h-8 px-2.5 rounded-lg bg-[#003D29] text-white text-[11px] font-medium hover:bg-[#002B1D] transition-colors inline-flex items-center gap-1 shrink-0 disabled:opacity-50"
                    >
                      {isUploadingSlot ? (
                        <Loader2
                          className="w-3.5 h-3.5 animate-spin"
                          strokeWidth={1.5}
                        />
                      ) : (
                        <Upload className="w-3.5 h-3.5" strokeWidth={1.5} />
                      )}
                      <span className="hidden sm:inline">Upload</span>
                    </button>

                    {images.length > 2 && (
                      <button
                        type="button"
                        onClick={() =>
                          setImages((prev) =>
                            prev.filter((_, idx) => idx !== index)
                          )
                        }
                        aria-label={`Hapus foto ${index + 1}`}
                        className="w-8 h-8 rounded-lg bg-white border border-[#E5E7EB] text-[#4B5563] hover:text-[#B91C1C] flex items-center justify-center shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Core Info */}
          <div className="bg-white border border-[#E5E7EB] rounded-xl p-4 space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label
                  htmlFor="product-name"
                  className="block text-xs font-medium text-[#0A1410] mb-1"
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
                  className="w-full h-10 px-3 rounded-lg bg-[#F5F7F6] border border-[#E5E7EB] text-sm text-[#0A1410] focus:outline-none focus:border-[#003D29]"
                />
              </div>

              <div>
                <label
                  htmlFor="product-category"
                  className="block text-xs font-medium text-[#0A1410] mb-1"
                >
                  Kategori *
                </label>
                <select
                  id="product-category"
                  value={category}
                  onChange={(e) =>
                    setCategory(e.target.value as ProductCategory)
                  }
                  className="w-full h-10 px-3 rounded-lg bg-[#F5F7F6] border border-[#E5E7EB] text-sm text-[#0A1410] focus:outline-none focus:border-[#003D29]"
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="product-description"
                className="block text-xs font-medium text-[#0A1410] mb-1"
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
                className="w-full p-3 rounded-lg bg-[#F5F7F6] border border-[#E5E7EB] text-sm text-[#0A1410] focus:outline-none focus:border-[#003D29] resize-none"
              />
            </div>
          </div>

          {/* 3 Variants + Secret HPP + Auto Margin Preview */}
          <div className="bg-white border border-[#E5E7EB] rounded-xl p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-[#0A1410]">
                  Varian Ukuran, Harga, Stok &amp; HPP Rahasia
                </p>
                <p className="text-[11px] text-[#4B5563]">
                  HPP disimpan terpisah di server rahasia dan tidak pernah dikirim ke browser pembeli.
                </p>
              </div>
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-md bg-[#E6F2EE] text-[#003D29] shrink-0">
                <ShieldCheck className="w-3 h-3" strokeWidth={1.5} />
                HPP Terproteksi
              </span>
            </div>

            <div className="space-y-3">
              {VARIANT_IDS.map((vid) => {
                const draft = variantsDraft[vid];
                const meta = VARIANT_META[vid];
                const parsedPrice = Number(draft.price) || 0;
                const parsedHpp = Number(draft.hpp) || 0;
                const parsedCompare = draft.compareAtPrice.trim()
                  ? Number(draft.compareAtPrice)
                  : null;
                const margin = calculateVariantMargin(parsedPrice, parsedHpp);
                const discPct = calculateDiscountPercent(
                  parsedPrice,
                  parsedCompare
                );

                return (
                  <div
                    key={vid}
                    className="rounded-xl bg-[#F5F7F6] border border-[#E5E7EB] p-3.5 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono text-[11px] font-semibold uppercase px-2 py-0.5 rounded-md bg-white border border-[#E5E7EB] text-[#0A1410]">
                          {meta.shortLabel}
                        </span>
                        <input
                          type="text"
                          value={draft.label}
                          onChange={(e) =>
                            updateVariantField(vid, 'label', e.target.value)
                          }
                          aria-label={`Label varian ${meta.shortLabel}`}
                          className="h-7 px-2 rounded-md bg-white border border-[#E5E7EB] text-xs font-medium text-[#0A1410] w-44"
                        />
                        {discPct && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-50 border border-amber-600/30 text-[#B45309]">
                            Hemat {discPct}%
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <span
                          className={`font-mono tabular-nums text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                            margin.profit >= 0
                              ? 'bg-[#E6F2EE] text-[#003D29]'
                              : 'bg-red-50 text-[#B91C1C]'
                          }`}
                        >
                          Untung {formatRupiah(margin.profit)} ·{' '}
                          {margin.marginPercent}%
                        </span>

                        <button
                          type="button"
                          role="switch"
                          aria-checked={draft.isAvailable}
                          aria-label={`Aktifkan varian ${meta.shortLabel}`}
                          onClick={() =>
                            updateVariantField(
                              vid,
                              'isAvailable',
                              !draft.isAvailable
                            )
                          }
                          className={`relative w-9 h-5 rounded-full transition-colors shrink-0 ${
                            draft.isAvailable ? 'bg-[#003D29]' : 'bg-[#D4D4CE]'
                          }`}
                        >
                          <span
                            className={`block w-3.5 h-3.5 rounded-full bg-white transition-transform ${
                              draft.isAvailable
                                ? 'translate-x-4.5'
                                : 'translate-x-0.5'
                            }`}
                          />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div>
                        <label
                          htmlFor={`variant-hpp-${vid}`}
                          className="block text-[11px] font-medium text-[#4B5563] mb-1"
                        >
                          Harga Modal (HPP)
                        </label>
                        <input
                          id={`variant-hpp-${vid}`}
                          type="text"
                          inputMode="numeric"
                          autoComplete="off"
                          value={draft.hpp}
                          onChange={(e) =>
                            updateVariantField(
                              vid,
                              'hpp',
                              sanitizeNumericDigits(e.target.value)
                            )
                          }
                          placeholder="0"
                          className="w-full h-9 px-2.5 rounded-lg bg-white border border-[#E5E7EB] text-xs font-mono tabular-nums text-[#0A1410] focus:outline-none focus:border-[#003D29]"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor={`variant-compare-${vid}`}
                          className="block text-[11px] font-medium text-[#4B5563] mb-1"
                        >
                          Harga Coret (Ops.)
                        </label>
                        <input
                          id={`variant-compare-${vid}`}
                          type="text"
                          inputMode="numeric"
                          autoComplete="off"
                          value={draft.compareAtPrice}
                          onChange={(e) =>
                            updateVariantField(
                              vid,
                              'compareAtPrice',
                              sanitizeNumericDigits(e.target.value)
                            )
                          }
                          placeholder="Kosong"
                          className="w-full h-9 px-2.5 rounded-lg bg-white border border-[#E5E7EB] text-xs font-mono tabular-nums text-[#0A1410] focus:outline-none focus:border-[#003D29]"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor={`variant-price-${vid}`}
                          className="block text-[11px] font-medium text-[#0A1410] mb-1"
                        >
                          Harga Jual (Rp) *
                        </label>
                        <input
                          id={`variant-price-${vid}`}
                          type="text"
                          inputMode="numeric"
                          autoComplete="off"
                          data-testid={`variant-price-input-${vid}`}
                          value={draft.price}
                          onChange={(e) =>
                            updateVariantField(
                              vid,
                              'price',
                              sanitizeNumericDigits(e.target.value)
                            )
                          }
                          placeholder="Contoh: 12000 atau 0"
                          className="w-full h-9 px-2.5 rounded-lg bg-white border border-[#E5E7EB] text-xs font-mono tabular-nums font-semibold text-[#0A1410] focus:outline-none focus:border-[#003D29]"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor={`variant-stock-${vid}`}
                          className="block text-[11px] font-medium text-[#0A1410] mb-1"
                        >
                          Stok *
                        </label>
                        <input
                          id={`variant-stock-${vid}`}
                          type="text"
                          inputMode="numeric"
                          autoComplete="off"
                          value={draft.stock}
                          onChange={(e) =>
                            updateVariantField(
                              vid,
                              'stock',
                              sanitizeNumericDigits(e.target.value)
                            )
                          }
                          placeholder="0"
                          className="w-full h-9 px-2.5 rounded-lg bg-white border border-[#E5E7EB] text-xs font-mono tabular-nums text-[#0A1410] focus:outline-none focus:border-[#003D29]"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Availability, Sort Order & Featured */}
          <div className="bg-white border border-[#E5E7EB] rounded-xl p-4 space-y-3">
            <div className="grid grid-cols-2 gap-3 items-center">
              <div>
                <label
                  htmlFor="product-sort-order"
                  className="block text-xs font-medium text-[#0A1410] mb-1"
                >
                  Urutan Tampil
                </label>
                <input
                  id="product-sort-order"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  value={sortOrder}
                  onChange={(e) =>
                    setSortOrder(sanitizeNumericDigits(e.target.value))
                  }
                  placeholder="1"
                  className="w-full h-10 px-3 rounded-lg bg-[#F5F7F6] border border-[#E5E7EB] text-sm font-mono tabular-nums text-[#0A1410] focus:outline-none focus:border-[#003D29]"
                />
              </div>

              <div className="flex items-center justify-between bg-[#F5F7F6] border border-[#E5E7EB] rounded-lg px-3 h-10 mt-5">
                <span className="text-xs font-medium text-[#0A1410]">
                  {isAvailable ? 'Menu Aktif' : 'Nonaktif'}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isAvailable}
                  onClick={() => setIsAvailable((prev) => !prev)}
                  className={`relative w-10 h-6 rounded-full transition-colors ${
                    isAvailable ? 'bg-[#003D29]' : 'bg-[#D4D4CE]'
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

            <div className="flex items-center justify-between bg-[#F5F7F6] border border-[#E5E7EB] rounded-lg px-3 py-2.5">
              <div className="flex items-center gap-2 min-w-0 pr-3">
                <Star
                  className={`w-4 h-4 shrink-0 ${
                    isFeatured ? 'text-[#B45309]' : 'text-[#4B5563]'
                  }`}
                  strokeWidth={1.5}
                />
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[#0A1410]">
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
              data-testid="product-modal-error"
              className="bg-red-50 border border-[#B91C1C]/35 rounded-xl p-3.5 text-xs font-medium text-[#B91C1C] flex items-start gap-2.5"
            >
              <AlertCircle
                className="w-4 h-4 shrink-0 mt-0.5"
                strokeWidth={2}
              />
              <span>{formError}</span>
            </div>
          )}

          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="flex-1 h-11 rounded-xl bg-white border border-[#E5E7EB] text-xs font-semibold text-[#0A1410] hover:border-[#003D29]/40 transition-colors cursor-pointer disabled:opacity-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSaving || uploadingIndex !== null}
              data-testid="product-modal-submit-btn"
              className="flex-1 h-11 rounded-xl bg-[#003D29] text-white text-xs font-semibold hover:bg-[#002B1D] transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {isSaving && (
                <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2} />
              )}
              <span>
                {isSaving
                  ? 'Menyimpan Menu...'
                  : initialProduct
                    ? 'Simpan Menu'
                    : 'Simpan Menu'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
