'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import {
  AlertTriangle,
  Database,
  Loader2,
  Pencil,
  Plus,
  Star,
  Trash2,
} from 'lucide-react';
import type { AdminProduct } from '@/types';
import { formatRupiah } from '@/lib/cart-utils';
import { DEFAULT_PRODUCT_STOCK } from '@/lib/order-hardening';
import {
  getLowestAvailableVariantPrice,
  VARIANT_META,
} from '@/lib/product-variants';
import {
  AdminProductModal,
  type ProductFormValues,
} from '@/components/admin/AdminProductModal';

interface AdminMenuTabProps {
  products: AdminProduct[];
  isLoading: boolean;
  togglingProductId: string | null;
  togglingFeaturedId: string | null;
  onToggleAvailability: (product: AdminProduct) => Promise<void>;
  onToggleFeatured: (product: AdminProduct) => Promise<void>;
  onSaveProduct: (values: ProductFormValues) => Promise<void>;
  onDeleteProduct: (productId: string) => Promise<void>;
  onSeedDefaults: () => Promise<void>;
}

export function AdminMenuTab({
  products,
  isLoading,
  togglingProductId,
  togglingFeaturedId,
  onToggleAvailability,
  onToggleFeatured,
  onSaveProduct,
  onDeleteProduct,
  onSeedDefaults,
}: AdminMenuTabProps) {
  const [modalProduct, setModalProduct] = useState<
    AdminProduct | null | undefined
  >(undefined);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [isSeeding, setIsSeeding] = useState(false);

  const isModalOpen = modalProduct !== undefined;

  const handleConfirmDelete = async (productId: string) => {
    setDeletingId(productId);
    try {
      await onDeleteProduct(productId);
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  };

  const handleSeed = async () => {
    setIsSeeding(true);
    try {
      await onSeedDefaults();
    } finally {
      setIsSeeding(false);
    }
  };

  const nextSortOrder =
    products.reduce((max, p) => Math.max(max, p.sort_order ?? 0), 0) + 1;
  const featuredCount = products.filter((p) => p.is_featured).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold tracking-[-0.02em] text-[#0A1410]">
            Katalog Menu ({products.length})
          </h2>
          <p className="text-xs text-[#4B5563] mt-0.5">
            Toggle cepat stok harian, 3 varian ukuran + HPP rahasia, menu unggulan (
            <span className="font-mono tabular-nums text-[#0A1410]">
              {featuredCount}
            </span>{' '}
            aktif), &amp; 2–4 foto.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {products.length === 0 && !isLoading && (
            <button
              type="button"
              onClick={handleSeed}
              disabled={isSeeding}
              className="h-10 px-3.5 rounded-xl bg-white border border-[#E5E7EB] text-xs font-medium text-[#0A1410] hover:border-[#003D29]/40 transition-colors inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {isSeeding ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.5} />
              ) : (
                <Database className="w-3.5 h-3.5" strokeWidth={1.5} />
              )}
              <span>Isi Menu Awal</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setModalProduct(null)}
            className="h-10 px-4 rounded-xl bg-[#003D29] text-white text-xs font-medium hover:bg-[#002B1D] transition-colors inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" strokeWidth={1.5} />
            <span>Tambah Menu</span>
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div
              key={i}
              className="h-44 rounded-2xl bg-white border border-[#E5E7EB] animate-pulse"
            />
          ))}
        </div>
      ) : products.length === 0 ? (
        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-10 text-center">
          <p className="text-sm font-semibold text-[#0A1410]">
            Koleksi produk Firestore masih kosong
          </p>
          <p className="mt-1 text-xs text-[#4B5563]">
            Klik &ldquo;Isi Menu Awal&rdquo; untuk memasukkan 6 menu signature
            Chescoffe atau tambahkan menu pertama secara manual.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {products.map((product) => {
            const isToggling = togglingProductId === product.id;
            const isTogglingFeatured = togglingFeaturedId === product.id;
            const isConfirmingDelete = confirmDeleteId === product.id;
            const stockCount =
              typeof product.stock === 'number' && Number.isFinite(product.stock)
                ? Math.max(0, Math.round(product.stock))
                : DEFAULT_PRODUCT_STOCK;
            const isEffectiveAvailable = product.is_available && stockCount > 0;
            const hasLowStockVariant = Array.isArray(product.variants)
              ? product.variants.some((v) => v.stock > 0 && v.stock <= 3)
              : stockCount > 0 && stockCount <= 3;
            const lowestPrice = getLowestAvailableVariantPrice(product);
            const photoCount = product.images?.length ?? 1;

            return (
              <div
                key={product.id}
                className="bg-white border border-black/5 rounded-2xl p-4 flex flex-col justify-between gap-3.5 shadow-[0_4px_20px_rgba(0,61,41,0.05)]"
              >
                <div className="flex items-start gap-3">
                  <div className="relative w-16 h-16 rounded-xl overflow-hidden bg-[#F5F7F6] border border-[#E5E7EB] shrink-0">
                    <Image
                      src={product.image_url}
                      alt={product.name}
                      fill
                      sizes="64px"
                      referrerPolicy="no-referrer"
                      className={`object-cover ${
                        isEffectiveAvailable ? '' : 'opacity-45 grayscale'
                      }`}
                    />
                    <span className="absolute bottom-1 right-1 px-1 py-0.2 rounded bg-black/65 text-[9px] font-mono text-white">
                      {photoCount}f
                    </span>
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-semibold tracking-[-0.02em] text-[#0A1410] truncate">
                        {product.name}
                      </h3>
                      <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-[#F5F7F6] border border-[#E5E7EB] text-[#4B5563] shrink-0">
                        {product.category}
                      </span>
                    </div>

                    <p className="mt-0.5 text-xs text-[#4B5563] line-clamp-2">
                      {product.description}
                    </p>

                    <div className="mt-2 flex items-center justify-between gap-2">
                      <p className="font-mono tabular-nums text-xs font-semibold text-[#0A1410]">
                        {formatRupiah(lowestPrice)}
                      </p>
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        <span
                          className={`font-mono tabular-nums text-[10px] font-semibold px-2 py-0.5 rounded-md border ${
                            stockCount === 0
                              ? 'bg-[#FEF2F2] border-[#B91C1C]/30 text-[#B91C1C]'
                              : stockCount <= 5
                                ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]'
                                : 'bg-[#F5F7F6] border-[#E5E7EB] text-[#4B5563]'
                          }`}
                        >
                          Stok: {stockCount}
                        </span>
                        {hasLowStockVariant && (
                          <span
                            data-testid={`low-stock-badge-${product.id}`}
                            className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-md bg-amber-50 border border-amber-400/60 text-amber-800"
                          >
                            <AlertTriangle className="w-3 h-3" strokeWidth={1.85} />
                            Stok Menipis
                          </span>
                        )}
                        {product.is_featured && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-md bg-[#F5F7F6] border border-[#B45309]/35 text-[#B45309]">
                            <Star className="w-3 h-3" strokeWidth={1.5} />
                            Unggulan
                          </span>
                        )}
                      </div>
                    </div>

                    {Array.isArray(product.variants) &&
                      product.variants.length > 0 && (
                        <div className="mt-2 flex flex-wrap items-center gap-1">
                          {product.variants.map((v) => (
                            <span
                              key={v.id}
                              className={`font-mono tabular-nums text-[10px] px-1.5 py-0.5 rounded border ${
                                v.isAvailable && v.stock > 0
                                  ? 'bg-[#F5F7F6] border-[#E5E7EB] text-[#0A1410]'
                                  : 'bg-zinc-50 border-[#E5E7EB] text-[#9CA3AF] line-through'
                              }`}
                            >
                              {VARIANT_META[v.id]?.shortLabel ?? v.id}: {v.stock}
                            </span>
                          ))}
                        </div>
                      )}
                  </div>
                </div>

                {/* Quick Toggles Row: Stok + Unggulan */}
                <div className="pt-3 border-t border-[#E5E7EB] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={product.is_available}
                        aria-label={`Ubah ketersediaan ${product.name}`}
                        disabled={isToggling}
                        onClick={() => onToggleAvailability(product)}
                        className={`relative w-10 h-6 rounded-full transition-colors disabled:opacity-50 ${
                          product.is_available ? 'bg-[#003D29]' : 'bg-[#D4D4CE]'
                        }`}
                      >
                        <span
                          className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                            product.is_available
                              ? 'translate-x-5'
                              : 'translate-x-1'
                          }`}
                        />
                      </button>
                      <span
                        className={`text-xs font-medium ${
                          isEffectiveAvailable
                            ? 'text-[#003D29]'
                            : 'text-[#B91C1C]'
                        }`}
                      >
                        {isToggling
                          ? 'Menyimpan...'
                          : isEffectiveAvailable
                            ? 'Tersedia'
                            : 'Habis'}
                      </span>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={Boolean(product.is_featured)}
                      aria-label={`Toggle unggulan landing page untuk ${product.name}`}
                      disabled={isTogglingFeatured}
                      onClick={() => onToggleFeatured(product)}
                      className={`h-8 px-2.5 rounded-lg border text-[11px] font-medium transition-colors inline-flex items-center gap-1.5 disabled:opacity-50 ${
                        product.is_featured
                          ? 'bg-[#F5F7F6] border-[#B45309]/40 text-[#B45309]'
                          : 'bg-white border-[#E5E7EB] text-[#4B5563] hover:text-[#0A1410] hover:border-[#003D29]/30'
                      }`}
                    >
                      {isTogglingFeatured ? (
                        <Loader2
                          className="w-3.5 h-3.5 animate-spin"
                          strokeWidth={1.5}
                        />
                      ) : (
                        <Star className="w-3.5 h-3.5" strokeWidth={1.5} />
                      )}
                      <span>
                        {product.is_featured ? 'Di Landing' : 'Unggulan'}
                      </span>
                    </button>
                  </div>

                  {/* Edit & Delete Actions */}
                  <div className="flex items-center justify-end gap-1.5">
                    {isConfirmingDelete ? (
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
                          disabled={deletingId === product.id}
                          onClick={() => handleConfirmDelete(product.id)}
                          className="h-8 px-2.5 rounded-lg bg-[#B91C1C] text-white text-[11px] font-medium inline-flex items-center gap-1 disabled:opacity-50"
                        >
                          {deletingId === product.id && (
                            <Loader2
                              className="w-3 h-3 animate-spin"
                              strokeWidth={1.5}
                            />
                          )}
                          Hapus
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => setModalProduct(product)}
                          className="h-8 px-3 rounded-lg bg-[#F5F7F6] border border-[#E5E7EB] text-xs font-medium text-[#0A1410] hover:border-[#003D29]/40 transition-colors inline-flex items-center gap-1.5"
                        >
                          <Pencil className="w-3.5 h-3.5" strokeWidth={1.5} />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(product.id)}
                          aria-label={`Hapus ${product.name}`}
                          className="w-8 h-8 rounded-lg bg-[#F5F7F6] border border-[#E5E7EB] text-[#4B5563] hover:text-[#B91C1C] hover:border-[#B91C1C]/40 transition-colors flex items-center justify-center"
                        >
                          <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {isModalOpen && (
        <AdminProductModal
          key={modalProduct?.id ?? 'new-product'}
          initialProduct={modalProduct ?? null}
          nextSortOrder={nextSortOrder}
          onClose={() => setModalProduct(undefined)}
          onSave={onSaveProduct}
        />
      )}
    </div>
  );
}
