'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import { Check, Coffee, Plus } from 'lucide-react';
import type { Product } from '@/types';
import { formatRupiah } from '@/lib/cart-utils';
import { optimizeCloudinaryUrl } from '@/lib/imageToWebp';
import {
  getBestVariantDiscountPercent,
  getDefaultVariantForProduct,
  getLowestAvailableVariantPrice,
} from '@/lib/product-variants';

interface ProductCardProps {
  product: Product;
  onSelect: (product: Product) => void;
  onQuickAdd?: (product: Product) => void;
  showCategoryLabel?: boolean;
  badgeText?: string | null;
  isStoreClosed?: boolean;
  compact?: boolean;
}

export function ProductCard({
  product,
  onSelect,
  onQuickAdd,
  showCategoryLabel = true,
  badgeText = null,
  isStoreClosed = false,
  compact = false,
}: ProductCardProps) {
  const [imgError, setImgError] = useState(false);
  const [justAdded, setJustAdded] = useState(false);

  const stockCount =
    typeof product.stock === 'number' && Number.isFinite(product.stock)
      ? Math.max(0, Math.round(product.stock))
      : null;
  const activeVariantsCount = Array.isArray(product.variants)
    ? product.variants.filter((v) => v.isAvailable && v.stock > 0).length
    : 0;
  const isOutOfStock =
    !product.is_available ||
    (stockCount !== null && stockCount <= 0) ||
    (Array.isArray(product.variants) &&
      product.variants.length > 0 &&
      activeVariantsCount === 0);
  const isDisabled = isOutOfStock || isStoreClosed;
  const isLowStock = !isOutOfStock && stockCount !== null && stockCount <= 5;
  const lowestPrice = getLowestAvailableVariantPrice(product);
  const defaultVariant = getDefaultVariantForProduct(product);
  const compareAtPrice =
    defaultVariant &&
    typeof defaultVariant.compareAtPrice === 'number' &&
    defaultVariant.compareAtPrice > lowestPrice
      ? defaultVariant.compareAtPrice
      : null;
  const bestDiscountPct = !isOutOfStock
    ? getBestVariantDiscountPercent(product)
    : null;
  const coverImage = optimizeCloudinaryUrl(
    product.images?.[0] || product.image_url
  );

  const handleInstantAdd = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isDisabled) return;
    if (onQuickAdd) {
      onQuickAdd(product);
      setJustAdded(true);
      window.setTimeout(() => setJustAdded(false), 1200);
    } else {
      onSelect(product);
    }
  };

  return (
    <div
      role="button"
      tabIndex={isDisabled ? -1 : 0}
      onClick={() => !isDisabled && onSelect(product)}
      onKeyDown={(e) => {
        if (!isDisabled && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onSelect(product);
        }
      }}
      aria-disabled={isDisabled}
      aria-label={
        !isOutOfStock
          ? `Pilih ${product.name}, mulai ${formatRupiah(lowestPrice)}`
          : `${product.name}, Habis`
      }
      className={`group w-full h-full text-left bg-white border border-black/5 rounded-2xl ${
        compact ? 'p-3' : 'p-3.5'
      } flex flex-col shadow-[0_4px_20px_rgba(0,61,41,0.05)] transition-all duration-200 ${
        isDisabled
          ? 'opacity-70 cursor-not-allowed'
          : 'hover:border-[#003D29]/45 hover:-translate-y-0.5 hover:shadow-[0_10px_28px_rgba(0,61,41,0.1)] cursor-pointer'
      }`}
    >
      <div className="relative w-full aspect-square rounded-xl overflow-hidden bg-[#F5F7F6] border border-[#E5E7EB]/70 shrink-0">
        {!imgError && coverImage ? (
          <Image
            src={coverImage}
            alt={product.name}
            fill
            loading="lazy"
            sizes="(max-width: 640px) 60vw, (max-width: 1024px) 50vw, 25vw"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className={`object-cover transition-transform duration-300 ${
              !isOutOfStock
                ? 'group-hover:scale-[1.03]'
                : 'grayscale opacity-65'
            }`}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-[#003D29]/50 bg-[#E6F2EE]">
            <Coffee className="w-7 h-7" strokeWidth={1.5} />
          </div>
        )}

        {isOutOfStock ? (
          <div className="absolute top-2 left-2 px-2.5 py-1 rounded-lg bg-white border border-[#E5E7EB] text-[11px] font-semibold text-[#B91C1C]">
            Habis
          </div>
        ) : isLowStock ? (
          <div className="absolute top-2 left-2 px-2 py-0.5 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] font-mono tabular-nums text-[10px] font-semibold text-[#B45309]">
            Sisa {stockCount}
          </div>
        ) : bestDiscountPct ? (
          <div className="absolute top-2 left-2 px-2 py-0.5 rounded-lg bg-[#003D29] text-white font-mono tabular-nums text-[10px] font-semibold">
            Hemat {bestDiscountPct}%
          </div>
        ) : badgeText ? (
          <div className="absolute top-2 left-2 px-2 py-0.5 rounded-lg bg-[#003D29] text-white text-[10px] font-semibold">
            {badgeText}
          </div>
        ) : null}
      </div>

      <div className="mt-3 flex-1 flex flex-col">
        {showCategoryLabel && (
          <span className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[#003D29]">
            {product.category}
          </span>
        )}

        <h3 className="mt-1 text-sm sm:text-[15px] font-semibold tracking-[-0.02em] text-[#0A1410] leading-snug line-clamp-2">
          {product.name}
        </h3>

        {!compact && (
          <p className="mt-1 text-xs leading-[1.5] text-[#4B5563] line-clamp-2">
            {product.description}
          </p>
        )}

        <div className="mt-auto pt-3 flex items-end justify-between gap-2">
          <div className="min-w-0">
            {compareAtPrice ? (
              <p className="font-mono tabular-nums text-[11px] text-[#9CA3AF] line-through leading-none mb-0.5">
                {formatRupiah(compareAtPrice)}
              </p>
            ) : activeVariantsCount > 1 && !isOutOfStock ? (
              <p className="text-[10px] font-medium text-[#4B5563] leading-none mb-1">
                {activeVariantsCount} ukuran
              </p>
            ) : null}
            <span
              className={`font-mono tabular-nums text-sm font-semibold ${
                !isOutOfStock ? 'text-[#0A1410]' : 'text-[#4B5563]'
              }`}
            >
              {formatRupiah(lowestPrice)}
            </span>
          </div>

          {!isOutOfStock ? (
            <button
              type="button"
              disabled={isDisabled}
              onClick={handleInstantAdd}
              aria-label={`Tambah cepat ${product.name} ke keranjang`}
              className={`w-9 h-9 rounded-xl transition-all flex items-center justify-center shrink-0 active:scale-95 cursor-pointer ${
                justAdded
                  ? 'bg-[#003D29] text-white shadow-sm'
                  : 'bg-[#E6F2EE] text-[#003D29] hover:bg-[#003D29] hover:text-white'
              }`}
            >
              {justAdded ? (
                <Check className="w-4 h-4" strokeWidth={2.25} />
              ) : (
                <Plus className="w-4 h-4" strokeWidth={2} />
              )}
            </button>
          ) : (
            <span className="text-[11px] font-semibold text-[#B91C1C]">
              Stok Kosong
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
