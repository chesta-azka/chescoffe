'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import { motion } from 'framer-motion';
import { useSafeReducedMotion } from '@/hooks/useSafeReducedMotion';
import { Coffee, Minus, Plus } from 'lucide-react';
import type { Product } from '@/types';
import { useCart } from '@/context/CartContext';
import { formatRupiah } from '@/lib/cart-utils';
import { optimizeCloudinaryUrl } from '@/lib/imageToWebp';
import { RESPONSIVE_SPRING } from '@/lib/motion';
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
  const prefersReducedMotion = useSafeReducedMotion();
  const { items, isHydrated, updateQuantity } = useCart();
  const [imgError, setImgError] = useState(false);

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
  const isDisabled = isOutOfStock;
  void isStoreClosed;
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

  // Match any existing cart item for this product to drive the Morph button -> stepper pill
  const matchingCartItem = isHydrated
    ? (items.find(
        (item) =>
          item.product_id === product.id &&
          item.variant_id === defaultVariant.id &&
          item.selected_addons.length === 0 &&
          !item.note
      ) ??
      items.find((item) => item.product_id === product.id) ??
      null)
    : null;

  const inCartQty = matchingCartItem?.quantity ?? 0;

  const handleInstantAdd = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isDisabled) return;
    if (onQuickAdd) {
      onQuickAdd(product);
    } else {
      onSelect(product);
    }
  };

  const handleDecrement = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!matchingCartItem) return;
    updateQuantity(matchingCartItem.cart_item_id, matchingCartItem.quantity - 1);
  };

  const handleIncrement = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!matchingCartItem) {
      handleInstantAdd(e);
      return;
    }
    updateQuantity(matchingCartItem.cart_item_id, matchingCartItem.quantity + 1);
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
      className={`group w-full h-full text-left glass-card-list rounded-[24px] ${
        compact ? 'p-3.5' : 'p-4'
      } flex flex-col transition-all duration-200 ${
        isDisabled
          ? 'opacity-70 cursor-not-allowed'
          : 'hover:border-[#003D29]/40 hover:-translate-y-0.5 hover:shadow-[0_10px_26px_rgba(0,61,41,0.09)] cursor-pointer'
      }`}
    >
      <div className="relative w-full aspect-square rounded-[18px] overflow-hidden bg-[#F5F7F6] border border-black/5 shrink-0">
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
            <Coffee className="w-7 h-7" strokeWidth={1.75} />
          </div>
        )}

        {isOutOfStock ? (
          <div className="absolute top-2 left-2 px-2.5 py-0.5 rounded-full bg-white border border-black/10 text-[10px] font-bold text-[#B91C1C]">
            Habis
          </div>
        ) : isLowStock ? (
          <div className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-[#FFFBEB] border border-[#FDE68A] font-mono tabular-nums text-[10px] font-bold text-[#B45309]">
            Sisa {stockCount}
          </div>
        ) : bestDiscountPct ? (
          <div className="absolute top-2 left-2 px-2.5 py-0.5 rounded-full bg-[#003D29] text-white font-mono tabular-nums text-[10px] font-bold">
            Hemat {bestDiscountPct}%
          </div>
        ) : badgeText ? (
          <div className="absolute top-2 left-2 px-2.5 py-0.5 rounded-full bg-[#003D29] text-white text-[10px] font-bold">
            {badgeText}
          </div>
        ) : null}
      </div>

      <div className="mt-3 flex-1 flex flex-col">
        {showCategoryLabel && (
          <span className="text-[11px] font-medium tracking-wide uppercase text-[#003D29]">
            {product.category}
          </span>
        )}

        <h3 className="mt-1 text-sm sm:text-[15px] tracking-tight font-bold leading-tight text-[#0A1410] line-clamp-2">
          {product.name}
        </h3>

        {!compact && (
          <p className="mt-1.5 text-xs font-medium tracking-wide text-neutral-500 leading-relaxed line-clamp-2">
            {product.description}
          </p>
        )}

        <motion.div
          layout={!prefersReducedMotion}
          transition={RESPONSIVE_SPRING}
          className={`mt-auto pt-3 flex gap-2 ${
            inCartQty > 0
              ? 'flex-col items-stretch sm:flex-row sm:items-end sm:justify-between'
              : 'items-end justify-between'
          }`}
        >
          <div className="min-w-0">
            {compareAtPrice ? (
              <p className="font-mono tabular-nums text-[11px] text-[#9CA3AF] line-through leading-none mb-0.5">
                {formatRupiah(compareAtPrice)}
              </p>
            ) : activeVariantsCount > 1 && !isOutOfStock ? (
              <p className="text-[11px] font-medium tracking-wide text-neutral-500 leading-none mb-1 whitespace-nowrap">
                {activeVariantsCount} ukuran
              </p>
            ) : null}
            <span
              className={`font-mono tabular-nums text-sm font-bold whitespace-nowrap ${
                !isOutOfStock ? 'text-[#0A1410]' : 'text-[#4B5563]'
              }`}
            >
              {formatRupiah(lowestPrice)}
            </span>
          </div>

          {!isOutOfStock ? (
            <motion.div
              layout={!prefersReducedMotion}
              transition={RESPONSIVE_SPRING}
              className={inCartQty > 0 ? 'w-full sm:w-auto shrink-0' : 'shrink-0'}
              onClick={(e) => e.stopPropagation()}
            >
              {inCartQty > 0 ? (
                <motion.div
                  layout={!prefersReducedMotion}
                  transition={RESPONSIVE_SPRING}
                  data-testid={`product-stepper-${product.id}`}
                  className="h-9 px-1.5 rounded-full bg-[#003D29] text-white flex sm:inline-flex w-full sm:w-auto items-center justify-between sm:justify-center gap-1 shadow-[0_6px_16px_rgba(0,61,41,0.22)]"
                >
                  <motion.button
                    type="button"
                    whileTap={prefersReducedMotion ? undefined : { scale: 0.9 }}
                    onClick={handleDecrement}
                    aria-label={`Kurangi ${product.name}`}
                    className="w-7 h-7 rounded-full hover:bg-white/15 flex items-center justify-center cursor-pointer"
                  >
                    <Minus className="w-3.5 h-3.5" strokeWidth={2} />
                  </motion.button>
                  <span className="min-w-[20px] text-center font-mono tabular-nums text-xs font-bold">
                    {inCartQty}
                  </span>
                  <motion.button
                    type="button"
                    whileTap={prefersReducedMotion ? undefined : { scale: 0.9 }}
                    onClick={handleIncrement}
                    aria-label={`Tambah ${product.name}`}
                    className="w-7 h-7 rounded-full hover:bg-white/15 flex items-center justify-center cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" strokeWidth={2} />
                  </motion.button>
                </motion.div>
              ) : (
                <motion.button
                  layout={!prefersReducedMotion}
                  type="button"
                  disabled={isDisabled}
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.94 }}
                  transition={RESPONSIVE_SPRING}
                  onClick={handleInstantAdd}
                  data-testid={`product-quick-add-${product.id}`}
                  aria-label={`Tambah cepat ${product.name} ke keranjang`}
                  className="w-9 h-9 rounded-full bg-[#E6F2EE] text-[#003D29] hover:bg-[#003D29] hover:text-white transition-colors flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <Plus className="w-4 h-4" strokeWidth={2} />
                </motion.button>
              )}
            </motion.div>
          ) : (
            <span className="text-[11px] font-semibold text-[#B91C1C] whitespace-nowrap shrink-0">
              Habis
            </span>
          )}
        </motion.div>
      </div>
    </div>
  );
}
