'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Coffee,
  Minus,
  Plus,
  X,
} from 'lucide-react';
import type {
  Product,
  ProductOption,
  ProductVariant,
  ProductVariantId,
  SugarLevelOption,
  TemperatureOption,
} from '@/types';
import {
  calculateUnitPrice,
  DEFAULT_ADDONS,
  formatPriceDelta,
  formatRupiah,
} from '@/lib/cart-utils';
import {
  calculateDiscountPercent,
  getDefaultVariantForProduct,
  normalizeProductImages,
  normalizePublicVariants,
  VARIANT_META,
} from '@/lib/product-variants';
import { BACKDROP_TRANSITION, MOBILE_SHEET_VARIANTS } from '@/lib/motion';
import { MotionButton } from '@/components/ui/MotionButton';

interface ProductCustomizeSheetProps {
  product: Product | null;
  onClose: () => void;
  onAddToCart: (params: {
    product: Product;
    variant?: ProductVariant;
    temperature: TemperatureOption;
    sugarLevel: SugarLevelOption;
    selectedAddons: ProductOption[];
    note: string;
    quantity: number;
  }) => void;
}

const TEMPERATURES: TemperatureOption[] = ['Ice', 'Hot'];
const SUGAR_LEVELS: SugarLevelOption[] = ['Normal', 'Less Sugar', 'No Sugar'];

export function ProductCustomizeSheet({
  product,
  onClose,
  onAddToCart,
}: ProductCustomizeSheetProps) {
  const productId = product?.id ?? null;

  useEffect(() => {
    if (!productId) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [productId, onClose]);

  return (
    <AnimatePresence>
      {product && (
        <ProductCustomizeForm
          key={product.id}
          product={product}
          onClose={onClose}
          onAddToCart={onAddToCart}
        />
      )}
    </AnimatePresence>
  );
}

function ProductCustomizeForm({
  product,
  onClose,
  onAddToCart,
}: {
  product: Product;
  onClose: () => void;
  onAddToCart: ProductCustomizeSheetProps['onAddToCart'];
}) {
  const galleryImages = useMemo(
    () => normalizeProductImages(product.images, product.image_url),
    [product.images, product.image_url]
  );

  const variants = useMemo(
    () =>
      normalizePublicVariants(product.variants, {
        category: product.category,
        basePrice: product.base_price,
        stock: product.stock ?? 50,
        isAvailable: product.is_available,
      }).filter((v) => v.price > 0),
    [product]
  );

  const [selectedVariantId, setSelectedVariantId] = useState<ProductVariantId>(
    () => getDefaultVariantForProduct(product).id
  );
  const [temperature, setTemperature] = useState<TemperatureOption>(
    () => product.allowed_temperatures?.[0] ?? 'Ice'
  );
  const [sugarLevel, setSugarLevel] = useState<SugarLevelOption>(
    () => product.allowed_sugar_levels?.[0] ?? 'Normal'
  );
  const [selectedAddonIds, setSelectedAddonIds] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [activeSlide, setActiveSlide] = useState(0);
  const [failedImages, setFailedImages] = useState<Record<number, boolean>>({});
  const galleryRef = useRef<HTMLDivElement | null>(null);

  const selectedVariant = useMemo(
    () =>
      variants.find((v) => v.id === selectedVariantId) ??
      variants[0] ??
      getDefaultVariantForProduct(product),
    [variants, selectedVariantId, product]
  );

  const maxStock = Math.max(
    1,
    Math.min(20, Math.round(selectedVariant.stock || 0) || 1)
  );
  const clampedQty = Math.min(quantity, maxStock);

  const availableAddons = useMemo<ProductOption[]>(() => {
    return product.addons?.length ? product.addons : DEFAULT_ADDONS;
  }, [product]);

  const selectedAddons = useMemo(
    () =>
      availableAddons.filter((addon) => selectedAddonIds.includes(addon.id)),
    [availableAddons, selectedAddonIds]
  );

  const unitPrice = calculateUnitPrice(selectedVariant.price, selectedAddons);
  const totalPrice = unitPrice * clampedQty;
  const variantDiscountPct = calculateDiscountPercent(
    selectedVariant.price,
    selectedVariant.compareAtPrice
  );

  const scrollToSlide = (index: number) => {
    const el = galleryRef.current;
    if (!el) return;
    const clampedIdx = Math.max(0, Math.min(galleryImages.length - 1, index));
    el.scrollTo({
      left: clampedIdx * el.clientWidth,
      behavior: 'smooth',
    });
    setActiveSlide(clampedIdx);
  };

  const handleGalleryScroll = () => {
    const el = galleryRef.current;
    if (!el || el.clientWidth <= 0) return;
    const nextIdx = Math.round(el.scrollLeft / el.clientWidth);
    if (nextIdx !== activeSlide && nextIdx >= 0 && nextIdx < galleryImages.length) {
      setActiveSlide(nextIdx);
    }
  };

  const handleSelectVariant = (variant: ProductVariant) => {
    if (!variant.isAvailable || variant.stock <= 0) return;
    setSelectedVariantId(variant.id);
    const nextMax = Math.max(1, Math.min(20, Math.round(variant.stock)));
    setQuantity((q) => Math.min(q, nextMax));
  };

  const toggleAddon = (addonId: string) => {
    setSelectedAddonIds((prev) =>
      prev.includes(addonId)
        ? prev.filter((id) => id !== addonId)
        : [...prev, addonId]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVariant.isAvailable || selectedVariant.stock <= 0) return;
    onAddToCart({
      product,
      variant: selectedVariant,
      temperature,
      sugarLevel,
      selectedAddons,
      note,
      quantity: clampedQty,
    });
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="customize-sheet-title"
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center md:p-6"
    >
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={BACKDROP_TRANSITION}
        onClick={onClose}
        className="fixed inset-0 bg-[#0A1410]/45 backdrop-blur-md"
      />

      <motion.div
        variants={MOBILE_SHEET_VARIANTS}
        initial="hidden"
        animate="visible"
        exit="exit"
        className="relative z-10 w-full max-w-[540px] max-h-[92vh] md:max-h-[88vh] origin-bottom md:origin-center bg-[#F5F7F6] border-t border-x md:border border-[#E5E7EB] rounded-t-3xl md:rounded-2xl flex flex-col overflow-hidden"
      >
        <div className="flex md:hidden justify-center pt-2.5 pb-1 shrink-0 bg-white">
          <div className="w-10 h-1 rounded-full bg-[#D1D5DB]" />
        </div>

        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup kustomisasi menu"
          className="absolute top-3.5 right-3.5 z-20 w-9 h-9 rounded-xl bg-white/90 backdrop-blur-md border border-black/10 text-[#0A1410] hover:bg-white flex items-center justify-center shadow-xs cursor-pointer"
        >
          <X className="w-4 h-4" strokeWidth={1.5} />
        </button>

        {/* Scrollable Body including Swipeable 2-4 Photo Gallery */}
        <form
          id="customize-drink-form"
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto"
        >
          {/* Swipeable 2–4 Photo Gallery */}
          <div className="relative bg-white border-b border-[#E5E7EB]">
            <div
              ref={galleryRef}
              onScroll={handleGalleryScroll}
              aria-label={`Galeri foto ${product.name}`}
              className="flex overflow-x-auto snap-x snap-mandatory scroll-smooth [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {galleryImages.map((src, idx) => (
                <div
                  key={`${product.id}-img-${idx}`}
                  className="relative w-full h-52 sm:h-56 shrink-0 snap-center bg-[#E6F2EE]"
                >
                  {!failedImages[idx] ? (
                    <Image
                      src={src}
                      alt={`${product.name} foto ${idx + 1}`}
                      fill
                      sizes="(max-width: 640px) 100vw, 540px"
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setFailedImages((prev) => ({ ...prev, [idx]: true }))
                      }
                      className="object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-[#003D29]/50">
                      <Coffee className="w-8 h-8" strokeWidth={1.5} />
                    </div>
                  )}
                </div>
              ))}
            </div>

            {galleryImages.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => scrollToSlide(activeSlide - 1)}
                  disabled={activeSlide === 0}
                  aria-label="Foto sebelumnya"
                  className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/85 backdrop-blur-md border border-black/10 text-[#0A1410] items-center justify-center disabled:opacity-35 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" strokeWidth={1.75} />
                </button>
                <button
                  type="button"
                  onClick={() => scrollToSlide(activeSlide + 1)}
                  disabled={activeSlide >= galleryImages.length - 1}
                  aria-label="Foto berikutnya"
                  className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/85 backdrop-blur-md border border-black/10 text-[#0A1410] items-center justify-center disabled:opacity-35 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" strokeWidth={1.75} />
                </button>

                {/* Indicator Dots */}
                <div className="absolute bottom-3 inset-x-0 flex items-center justify-center gap-1.5">
                  {galleryImages.map((_, idx) => (
                    <button
                      key={`dot-${idx}`}
                      type="button"
                      onClick={() => scrollToSlide(idx)}
                      aria-label={`Lihat foto ${idx + 1}`}
                      className={`h-1.5 rounded-full transition-all cursor-pointer ${
                        activeSlide === idx
                          ? 'w-5 bg-[#003D29]'
                          : 'w-1.5 bg-white/80 border border-black/15'
                      }`}
                    />
                  ))}
                </div>
              </>
            )}
          </div>

          {/* Product Info Header */}
          <div className="px-5 py-4 bg-white border-b border-[#E5E7EB]">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#003D29]">
                  {product.category}
                </span>
                <h2
                  id="customize-sheet-title"
                  className="mt-0.5 text-lg font-semibold tracking-[-0.02em] text-[#0A1410]"
                >
                  {product.name}
                </h2>
              </div>
              <div className="text-right shrink-0">
                <div className="flex items-center justify-end gap-1.5">
                  {variantDiscountPct && selectedVariant.compareAtPrice ? (
                    <span className="font-mono tabular-nums text-xs text-[#9CA3AF] line-through">
                      {formatRupiah(selectedVariant.compareAtPrice)}
                    </span>
                  ) : null}
                  <p
                    data-testid="sheet-variant-price"
                    className="font-mono tabular-nums text-base font-bold text-[#003D29]"
                  >
                    {formatRupiah(selectedVariant.price)}
                  </p>
                </div>
                {variantDiscountPct ? (
                  <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded-md bg-[#E6F2EE] text-[#003D29] font-mono tabular-nums text-[10px] font-semibold">
                    Hemat {variantDiscountPct}%
                  </span>
                ) : null}
              </div>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[#4B5563]">
              {product.description}
            </p>
          </div>

          <div className="px-5 py-4 space-y-5">
            {/* Variant Size Pills (Cup / Botol 250ml / 1 Liter) */}
            <fieldset>
              <div className="flex items-baseline justify-between mb-2.5">
                <legend className="text-[13px] font-semibold tracking-[-0.01em] text-[#0A1410]">
                  Ukuran Kemasan
                </legend>
                <span className="text-[11px] font-medium text-[#4B5563]">
                  Wajib · Pilih 1
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {variants.map((variant) => {
                  const isSelected = selectedVariant.id === variant.id;
                  const isDisabled = !variant.isAvailable || variant.stock <= 0;
                  const pct = calculateDiscountPercent(
                    variant.price,
                    variant.compareAtPrice
                  );
                  const shortTitle = VARIANT_META[variant.id].shortLabel;

                  return (
                    <button
                      key={variant.id}
                      type="button"
                      disabled={isDisabled}
                      onClick={() => handleSelectVariant(variant)}
                      aria-pressed={isSelected}
                      data-testid={`variant-pill-${variant.id}`}
                      className={`relative p-2.5 rounded-xl border text-left transition-all flex flex-col justify-between gap-1 ${
                        isDisabled
                          ? 'bg-[#F5F7F6] border-[#E5E7EB] opacity-55 cursor-not-allowed'
                          : isSelected
                            ? 'bg-[#003D29] text-white border-[#003D29] cursor-pointer shadow-xs'
                            : 'bg-white text-[#0A1410] border-[#E5E7EB] hover:border-[#003D29]/45 cursor-pointer'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-semibold">
                          {shortTitle}
                        </span>
                        {pct && !isDisabled ? (
                          <span
                            className={`text-[9px] font-mono tabular-nums font-semibold px-1.5 py-0.5 rounded-md ${
                              isSelected
                                ? 'bg-white/20 text-white'
                                : 'bg-[#E6F2EE] text-[#003D29]'
                            }`}
                          >
                            -{pct}%
                          </span>
                        ) : null}
                      </div>

                      <div>
                        <span
                          className={`font-mono tabular-nums text-xs font-semibold block ${
                            isSelected ? 'text-white' : 'text-[#003D29]'
                          }`}
                        >
                          {isDisabled ? 'Habis' : formatRupiah(variant.price)}
                        </span>
                        {variant.id === '1liter' && !isDisabled && (
                          <span
                            className={`text-[9px] leading-tight block mt-0.5 ${
                              isSelected ? 'text-[#E6F2EE]' : 'text-[#4B5563]'
                            }`}
                          >
                            Paling Hemat
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
              {selectedVariant.id === 'cup' && (
                <p className="mt-2 text-[11px] text-[#4B5563]">
                  Tersedia untuk Pick-Up &amp; pengantaran jarak maks. 8 km.
                </p>
              )}
              {selectedVariant.id !== 'cup' && (
                <p className="mt-2 text-[11px] text-[#003D29] font-medium">
                  Botol tersegel higienis — bisa diantar hingga 20 km.
                </p>
              )}
            </fieldset>

            <fieldset>
              <div className="flex items-baseline justify-between mb-2.5">
                <legend className="text-[13px] font-semibold tracking-[-0.01em] text-[#0A1410]">
                  Suhu
                </legend>
                <span className="text-[11px] font-medium text-[#4B5563]">
                  Wajib · Pilih 1
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                {TEMPERATURES.map((temp) => {
                  const isSelected = temperature === temp;
                  return (
                    <button
                      key={temp}
                      type="button"
                      onClick={() => setTemperature(temp)}
                      aria-pressed={isSelected}
                      className={`h-11 rounded-xl text-sm font-semibold transition-colors border cursor-pointer ${
                        isSelected
                          ? 'bg-[#003D29] text-white border-[#003D29]'
                          : 'bg-white text-[#0A1410] border-[#E5E7EB] hover:border-[#003D29]/45'
                      }`}
                    >
                      {temp}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <fieldset>
              <div className="flex items-baseline justify-between mb-2.5">
                <legend className="text-[13px] font-semibold tracking-[-0.01em] text-[#0A1410]">
                  Tingkat Gula
                </legend>
                <span className="text-[11px] font-medium text-[#4B5563]">
                  Wajib · Pilih 1
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {SUGAR_LEVELS.map((level) => {
                  const isSelected = sugarLevel === level;
                  return (
                    <button
                      key={level}
                      type="button"
                      onClick={() => setSugarLevel(level)}
                      aria-pressed={isSelected}
                      className={`h-11 px-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors border cursor-pointer ${
                        isSelected
                          ? 'bg-[#003D29] text-white border-[#003D29]'
                          : 'bg-white text-[#0A1410] border-[#E5E7EB] hover:border-[#003D29]/45'
                      }`}
                    >
                      {level}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <fieldset>
              <div className="flex items-baseline justify-between mb-2.5">
                <legend className="text-[13px] font-semibold tracking-[-0.01em] text-[#0A1410]">
                  Tambahan
                </legend>
                <span className="text-[11px] text-[#4B5563]">Opsional</span>
              </div>
              <div className="bg-white border border-[#E5E7EB] rounded-2xl divide-y divide-[#E5E7EB] overflow-hidden">
                {availableAddons.map((addon) => {
                  const isChecked = selectedAddonIds.includes(addon.id);
                  return (
                    <button
                      key={addon.id}
                      type="button"
                      role="checkbox"
                      aria-checked={isChecked}
                      onClick={() => toggleAddon(addon.id)}
                      className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#F5F7F6] transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                            isChecked
                              ? 'bg-[#003D29] border-[#003D29] text-white'
                              : 'bg-white border-[#D1D5DB]'
                          }`}
                        >
                          {isChecked && (
                            <Check className="w-3.5 h-3.5" strokeWidth={2} />
                          )}
                        </span>
                        <span className="text-[13px] font-medium text-[#0A1410]">
                          {addon.label}
                        </span>
                      </div>
                      <span className="font-mono tabular-nums text-xs text-[#4B5563] shrink-0">
                        {formatPriceDelta(addon.price_delta)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <div>
              <div className="flex items-baseline justify-between mb-2">
                <label
                  htmlFor="drink-custom-note"
                  className="text-[13px] font-semibold tracking-[-0.01em] text-[#0A1410]"
                >
                  Catatan
                </label>
                <span className="text-[11px] text-[#4B5563]">Opsional</span>
              </div>
              <input
                id="drink-custom-note"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value.slice(0, 140))}
                placeholder="Contoh: Es sedikit, pisahkan gula"
                maxLength={140}
                className="w-full h-11 px-3.5 rounded-xl bg-white border border-[#E5E7EB] text-sm text-[#0A1410] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#003D29] focus:ring-2 focus:ring-[#003D29]/15 transition-colors"
              />
            </div>
          </div>
        </form>

        <div className="px-5 py-3.5 pb-safe bg-white border-t border-[#E5E7EB] flex items-center gap-2.5 shrink-0">
          <div className="flex items-center h-12 rounded-xl bg-[#F5F7F6] border border-[#E5E7EB] shrink-0">
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              disabled={clampedQty <= 1}
              aria-label="Kurangi jumlah"
              className="w-9 h-full flex items-center justify-center text-[#0A1410] disabled:text-[#D1D5DB] transition-colors cursor-pointer"
            >
              <Minus className="w-4 h-4" strokeWidth={1.5} />
            </button>
            <span className="w-7 text-center font-mono tabular-nums text-sm font-semibold text-[#0A1410]">
              {clampedQty}
            </span>
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.min(maxStock, q + 1))}
              disabled={clampedQty >= maxStock}
              aria-label="Tambah jumlah"
              className="w-9 h-full flex items-center justify-center text-[#003D29] disabled:text-[#D1D5DB] transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" strokeWidth={1.5} />
            </button>
          </div>

          <MotionButton
            type="submit"
            form="customize-drink-form"
            disabled={!selectedVariant.isAvailable || selectedVariant.stock <= 0}
            className="flex-1 h-12 px-3 rounded-xl bg-[#003D29] text-white text-[13px] font-semibold hover:bg-[#002B1D] transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-45 cursor-pointer"
          >
            <span>+ Tambah ke Keranjang</span>
            <span aria-hidden="true" className="text-[#E6F2EE]/60">
              ·
            </span>
            <span className="font-mono tabular-nums font-semibold">
              {formatRupiah(totalPrice)}
            </span>
          </MotionButton>
        </div>
      </motion.div>
    </div>
  );
}
