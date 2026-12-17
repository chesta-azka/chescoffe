'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import { Coffee, Plus } from 'lucide-react';
import type { Product } from '@/types';
import { formatRupiah } from '@/lib/cart-utils';

interface ProductCardProps {
  product: Product;
  onSelect: (product: Product) => void;
  showCategoryLabel?: boolean;
  isStoreClosed?: boolean;
}

export function ProductCard({
  product,
  onSelect,
  showCategoryLabel = true,
  isStoreClosed = false,
}: ProductCardProps) {
  const [imgError, setImgError] = useState(false);
  const isDisabled = !product.is_available || isStoreClosed;

  return (
    <button
      type="button"
      onClick={() => !isDisabled && onSelect(product)}
      disabled={isDisabled}
      aria-label={
        product.is_available
          ? `Pilih ${product.name}, ${formatRupiah(product.base_price)}`
          : `${product.name}, Habis`
      }
      className={`group w-full h-full text-left bg-white border border-[#E5E7EB] rounded-2xl p-3.5 flex flex-col shadow-[0_1px_2px_rgba(17,24,39,0.03)] transition-all duration-200 ${
        isDisabled
          ? 'opacity-70 cursor-not-allowed'
          : 'hover:border-[#006041]/45 hover:-translate-y-0.5 hover:shadow-[0_6px_18px_rgba(17,24,39,0.06)] cursor-pointer'
      }`}
    >
      <div className="relative w-full aspect-square rounded-xl overflow-hidden bg-[#F9FAF8] border border-[#E5E7EB]/70 shrink-0">
        {!imgError && product.image_url ? (
          <Image
            src={product.image_url}
            alt={product.name}
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className={`object-cover transition-transform duration-300 ${
              product.is_available
                ? 'group-hover:scale-[1.03]'
                : 'grayscale opacity-65'
            }`}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-[#006041]/50 bg-[#E6F2EE]">
            <Coffee className="w-7 h-7" strokeWidth={1.5} />
          </div>
        )}

        {!product.is_available && (
          <div className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-white/95 border border-[#E5E7EB] text-[11px] font-semibold text-[#B91C1C]">
            Habis
          </div>
        )}
      </div>

      <div className="mt-3.5 flex-1 flex flex-col">
        {showCategoryLabel && (
          <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#006041]">
            {product.category}
          </span>
        )}

        <h3 className="mt-1 text-[15px] font-semibold tracking-[-0.02em] text-[#111827] leading-snug">
          {product.name}
        </h3>

        <p className="mt-1.5 text-xs leading-[1.55] text-[#4B5563] line-clamp-2">
          {product.description}
        </p>

        <div className="mt-auto pt-4 flex items-center justify-between gap-2">
          <span
            className={`font-mono tabular-nums text-sm font-semibold ${
              product.is_available ? 'text-[#111827]' : 'text-[#4B5563]'
            }`}
          >
            {formatRupiah(product.base_price)}
          </span>

          {product.is_available ? (
            <span
              aria-hidden="true"
              className="w-9 h-9 rounded-xl bg-[#E6F2EE] text-[#006041] group-hover:bg-[#006041] group-hover:text-white transition-colors flex items-center justify-center shrink-0"
            >
              <Plus className="w-4 h-4" strokeWidth={1.75} />
            </span>
          ) : (
            <span className="text-[11px] font-semibold text-[#B91C1C]">
              Stok Kosong
            </span>
          )}
        </div>
      </div>
    </button>
  );
}
