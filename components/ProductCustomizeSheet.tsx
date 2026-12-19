'use client';

import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import Image from 'next/image';
import {
  AnimatePresence,
  motion,
  useDragControls,
} from 'framer-motion';
import { useSafeReducedMotion } from '@/hooks/useSafeReducedMotion';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Coffee,
  Minus,
  Plus,
  Star,
} from 'lucide-react';
import type {
  IceLevelOption,
  Product,
  ProductOption,
  ProductVariant,
  ProductVariantId,
  SugarLevelOption,
  TemperatureOption,
} from '@/types';
import { useUI } from '@/context/UIContext';
import {
  calculateUnitPrice,
  formatPriceDelta,
  formatRupiah,
} from '@/lib/cart-utils';
import {
  ICE_LEVEL_OPTIONS,
  normalizeSugarLevel,
  PAID_ADDONS,
  SUGAR_LEVEL_OPTIONS,
} from '@/lib/addons';
import {
  calculateDiscountPercent,
  getDefaultVariantForProduct,
  normalizeProductImages,
  normalizePublicVariants,
  VARIANT_META,
} from '@/lib/product-variants';
import {
  BACKDROP_TRANSITION,
  MOBILE_SHEET_VARIANTS,
  REDUCED_SHEET_VARIANTS,
} from '@/lib/motion';
import { MotionButton } from '@/components/ui/MotionButton';
import { RollingNumber } from '@/components/ui/RollingNumber';

interface ProductCustomizeSheetProps {
  product: Product | null;
  onClose: () => void;
  onAddToCart: (params: {
    product: Product;
    variant?: ProductVariant;
    temperature: TemperatureOption;
    sugarLevel: SugarLevelOption;
    iceLevel?: IceLevelOption;
    selectedAddons: ProductOption[];
    note: string;
    quantity: number;
  }) => void;
}

const TEMPERATURES: TemperatureOption[] = ['Ice', 'Hot'];

export function ProductCustomizeSheet({
  product,
  onClose,
  onAddToCart,
}: ProductCustomizeSheetProps) {
  const productId = product?.id ?? null;
  const { setCustomizeSheetOpen } = useUI();
  const isClient = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );

  useEffect(() => {
    if (!productId) return;
    setCustomizeSheetOpen(true);
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      setCustomizeSheetOpen(false);
      document.body.style.overflow = '';
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [productId, onClose, setCustomizeSheetOpen]);

  if (!isClient) return null;

  return createPortal(
    <AnimatePresence>
      {product && (
        <ProductCustomizeForm
          key={product.id}
          product={product}
          onClose={onClose}
          onAddToCart={onAddToCart}
        />
      )}
    </AnimatePresence>,
    document.body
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
  const { showToast } = useUI();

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
  const [sugarLevel, setSugarLevel] = useState<SugarLevelOption>(() =>
    normalizeSugarLevel(product.allowed_sugar_levels?.[0] ?? 'Normal Sugar')
  );
  const [iceLevel, setIceLevel] = useState<IceLevelOption>('Normal Ice');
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

  const showIceSelector =
    selectedVariant.id === 'cup' && temperature === 'Ice';

  const availableAddons = useMemo<ProductOption[]>(
    () => PAID_ADDONS.map((addon) => ({ ...addon })),
    []
  );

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
    if (
      nextIdx !== activeSlide &&
      nextIdx >= 0 &&
      nextIdx < galleryImages.length
    ) {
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
      iceLevel: showIceSelector ? iceLevel : undefined,
      selectedAddons,
      note,
      quantity: clampedQty,
    });
    showToast(
      `${clampedQty}x ${product.name} (${VARIANT_META[selectedVariant.id].shortLabel}) masuk keranjang`,
      'success'
    );
    onClose();
  };

  const dragControls = useDragControls();
  const prefersReducedMotion = useSafeReducedMotion();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="customize-sheet-title"
      className="fixed inset-0 z-[60] flex items-end md:items-center justify-center md:p-6"
    >
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={BACKDROP_TRANSITION}
        onClick={onClose}
        className="fixed inset-0 z-[55] bg-[#0A1410]/50 backdrop-blur-md"
      />

      <motion.div
        variants={
          prefersReducedMotion ? REDUCED_SHEET_VARIANTS : MOBILE_SHEET_VARIANTS
        }
        initial="hidden"
        animate="visible"
        exit="exit"
        drag={prefersReducedMotion ? false : 'y'}
        dragControls={dragControls}
        dragListener={false}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 0.45 }}
        onDragEnd={(_, info) => {
          if (info.offset.y > 90 || info.velocity.y > 250) {
            onClose();
          }
        }}
        className="relative z-[60] w-full max-w-[520px] max-h-[92vh] md:max-h-[88vh] origin-bottom md:origin-center bg-white rounded-t-[32px] md:rounded-[32px] flex flex-col overflow-hidden shadow-[0_24px_60px_rgba(0,43,29,0.35)]"
      >
        {/* Sheet Pull-Down Grabber Handle (Drag Initiator with iOS resistance feel) */}
        <div
          onPointerDown={(e) => dragControls.start(e)}
          className="absolute top-0 inset-x-0 h-10 z-30 flex items-center justify-center cursor-grab active:cursor-grabbing touch-none"
        >
          <div className="w-10 h-1.5 rounded-full bg-white/70 backdrop-blur-md shadow-xs" />
        </div>

        {/* Scrollable Body: Deep Forest Top Gallery + Overlapping White Curved Sheet */}
        <form
          id="customize-drink-form"
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto bg-white"
        >
          {/* #003D29 Top Visual Header with Swipeable 2–4 WebP Gallery */}
          <div className="relative bg-[#003D29]">
            <div
              ref={galleryRef}
              onScroll={handleGalleryScroll}
              aria-label={`Galeri foto ${product.name}`}
              className="flex overflow-x-auto snap-x snap-mandatory scroll-smooth no-scrollbar"
            >
              {galleryImages.map((src, idx) => (
                <div
                  key={`${product.id}-img-${idx}`}
                  className="relative w-full h-60 sm:h-64 shrink-0 snap-center bg-[#002B1D]"
                >
                  {!failedImages[idx] ? (
                    <Image
                      src={src}
                      alt={`${product.name} foto ${idx + 1}`}
                      fill
                      sizes="(max-width: 640px) 100vw, 520px"
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setFailedImages((prev) => ({ ...prev, [idx]: true }))
                      }
                      className="object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-[#E6F2EE]/40">
                      <Coffee className="w-10 h-10" strokeWidth={1.5} />
                    </div>
                  )}
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-b from-black/25 via-transparent to-[#002B1D]/55"
                  />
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
                  className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/35 backdrop-blur-md border border-white/25 text-white items-center justify-center disabled:opacity-35 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" strokeWidth={2} />
                </button>
                <button
                  type="button"
                  onClick={() => scrollToSlide(activeSlide + 1)}
                  disabled={activeSlide >= galleryImages.length - 1}
                  aria-label="Foto berikutnya"
                  className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/35 backdrop-blur-md border border-white/25 text-white items-center justify-center disabled:opacity-35 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" strokeWidth={2} />
                </button>

                {/* Indicator Dots positioned safely above curved white sheet */}
                <div className="absolute bottom-11 inset-x-0 flex items-center justify-center gap-1.5 z-10">
                  {galleryImages.map((_, idx) => (
                    <button
                      key={`dot-${idx}`}
                      type="button"
                      onClick={() => scrollToSlide(idx)}
                      aria-label={`Lihat foto ${idx + 1}`}
                      className={`h-1.5 rounded-full transition-all cursor-pointer ${
                        activeSlide === idx
                          ? 'w-5 bg-white'
                          : 'w-1.5 bg-white/50'
                      }`}
                    />
                  ))}
                </div>
              </>
            )}
          </div>

          {/* White Curved Sheet Overlapping Top Photo (-mt-8 rounded-t-[32px]) */}
          <div className="relative z-10 bg-white rounded-t-[32px] -mt-8 px-6 pt-7 pb-6 space-y-5 shadow-[0_-10px_28px_rgba(0,0,0,0.12)]">
            {/* Signature Ombe Floating Round Rating Badge (-top-6 right-6) */}
            <div
              data-testid="sheet-floating-rating-badge"
              aria-label="Rating menu 4.9 dari 5"
              className="absolute -top-6 right-6 w-12 h-12 rounded-full bg-[#003D29] text-white border-[3px] border-white shadow-[0_8px_20px_rgba(0,61,41,0.34)] flex flex-col items-center justify-center"
            >
              <Star
                className="w-3 h-3 fill-amber-300 text-amber-300"
                strokeWidth={1.5}
              />
              <span className="font-mono tabular-nums text-[11px] font-bold leading-none mt-0.5">
                4.9
              </span>
            </div>

            {/* Product Title & Price Header */}
            <div className="pr-10 space-y-1.5">
              <span className="inline-block text-[11px] font-bold uppercase tracking-[0.08em] text-[#003D29]">
                {product.category}
              </span>
              <h2
                id="customize-sheet-title"
                className="text-xl font-bold tracking-[-0.025em] text-[#0A1410] leading-tight"
              >
                {product.name}
              </h2>
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <p
                  data-testid="sheet-variant-price"
                  className="font-mono tabular-nums text-lg font-bold text-[#003D29]"
                >
                  {formatRupiah(selectedVariant.price)}
                </p>
                {variantDiscountPct && selectedVariant.compareAtPrice ? (
                  <>
                    <span className="font-mono tabular-nums text-xs text-[#9CA3AF] line-through">
                      {formatRupiah(selectedVariant.compareAtPrice)}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-[#E6F2EE] text-[#003D29] font-mono tabular-nums text-[10px] font-bold">
                      Hemat {variantDiscountPct}%
                    </span>
                  </>
                ) : null}
              </div>
              <p className="text-[13px] leading-relaxed text-[#4B5563] pt-1">
                {product.description}
              </p>
            </div>

            {/* 3 Variant Size Pills (Cup / 250ml / 1 Liter) */}
            <fieldset>
              <div className="flex items-baseline justify-between mb-2.5">
                <legend className="text-[13px] font-bold tracking-[-0.01em] text-[#0A1410]">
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
                      className={`relative p-3 rounded-2xl border text-left transition-all active:scale-[0.97] flex flex-col justify-between gap-1 ${
                        isDisabled
                          ? 'bg-[#F5F7F6] border-black/5 opacity-55 cursor-not-allowed'
                          : isSelected
                            ? 'bg-[#003D29] text-white border-[#003D29] cursor-pointer shadow-[0_8px_18px_rgba(0,61,41,0.22)]'
                            : 'bg-[#F5F7F6] text-[#0A1410] border-black/5 hover:border-[#003D29]/40 cursor-pointer'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-bold">{shortTitle}</span>
                        {pct && !isDisabled ? (
                          <span
                            className={`text-[9px] font-mono tabular-nums font-bold px-1.5 py-0.5 rounded-full ${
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
                          className={`font-mono tabular-nums text-xs font-bold block ${
                            isSelected ? 'text-white' : 'text-[#003D29]'
                          }`}
                        >
                          {isDisabled ? 'Habis' : formatRupiah(variant.price)}
                        </span>
                        {variant.id === '1liter' && !isDisabled && (
                          <span
                            className={`text-[9px] font-semibold leading-tight block mt-0.5 ${
                              isSelected ? 'text-[#E6F2EE]' : 'text-[#003D29]'
                            }`}
                          >
                            Hemat!
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
              {selectedVariant.id === 'cup' ? (
                <p className="mt-2 text-[11px] text-[#4B5563]">
                  Tersedia untuk Pick-Up &amp; pengantaran jarak maks. 8 km.
                </p>
              ) : (
                <p className="mt-2 text-[11px] text-[#003D29] font-medium">
                  Botol tersegel higienis — bisa diantar hingga 20 km.
                </p>
              )}
            </fieldset>

            {/* Temperature Pills */}
            <fieldset>
              <div className="flex items-baseline justify-between mb-2">
                <legend className="text-[13px] font-bold tracking-[-0.01em] text-[#0A1410]">
                  Suhu
                </legend>
                <span className="text-[11px] font-medium text-[#4B5563]">
                  Pilih 1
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
                      className={`h-11 rounded-full text-xs font-bold transition-all active:scale-[0.97] border cursor-pointer ${
                        isSelected
                          ? 'bg-[#003D29] text-white border-[#003D29] shadow-[0_6px_14px_rgba(0,61,41,0.2)]'
                          : 'bg-[#F5F7F6] text-[#0A1410] border-black/5 hover:border-[#003D29]/40'
                      }`}
                    >
                      {temp}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {/* Sugar Level Pills (Gratis) */}
            <fieldset>
              <div className="flex items-baseline justify-between mb-2">
                <legend className="text-[13px] font-bold tracking-[-0.01em] text-[#0A1410]">
                  Level Gula
                </legend>
                <span className="text-[11px] font-medium text-[#003D29]">
                  Gratis · Pilih 1
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {SUGAR_LEVEL_OPTIONS.map((level) => {
                  const isSelected = sugarLevel === level;
                  return (
                    <button
                      key={level}
                      type="button"
                      onClick={() => setSugarLevel(level)}
                      aria-pressed={isSelected}
                      data-testid={`sugar-pill-${level.toLowerCase().replace(/\s+/g, '-')}`}
                      className={`h-10 px-2 rounded-full text-xs font-semibold whitespace-nowrap transition-all active:scale-[0.97] border cursor-pointer ${
                        isSelected
                          ? 'bg-[#003D29] text-white border-[#003D29] shadow-[0_6px_14px_rgba(0,61,41,0.18)]'
                          : 'bg-[#F5F7F6] text-[#0A1410] border-black/5 hover:border-[#003D29]/40'
                      }`}
                    >
                      {level === 'Normal Sugar' ? 'Normal' : level}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {/* Ice Level Pills (Gratis · Khusus Varian Cup Dingin) */}
            {showIceSelector && (
              <fieldset>
                <div className="flex items-baseline justify-between mb-2">
                  <legend className="text-[13px] font-bold tracking-[-0.01em] text-[#0A1410]">
                    Level Es
                  </legend>
                  <span className="text-[11px] font-medium text-[#003D29]">
                    Gratis · Khusus Cup
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {ICE_LEVEL_OPTIONS.map((level) => {
                    const isSelected = iceLevel === level;
                    return (
                      <button
                        key={level}
                        type="button"
                        onClick={() => setIceLevel(level)}
                        aria-pressed={isSelected}
                        data-testid={`ice-pill-${level.toLowerCase().replace(/\s+/g, '-')}`}
                        className={`h-10 px-2 rounded-full text-xs font-semibold whitespace-nowrap transition-all active:scale-[0.97] border cursor-pointer ${
                          isSelected
                            ? 'bg-[#003D29] text-white border-[#003D29] shadow-[0_6px_14px_rgba(0,61,41,0.18)]'
                            : 'bg-[#F5F7F6] text-[#0A1410] border-black/5 hover:border-[#003D29]/40'
                        }`}
                      >
                        {level === 'Normal Ice' ? 'Normal' : level}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            )}

            {/* 1-Click Paid Add-Ons (Multi-Select · Server-Validated) */}
            <fieldset>
              <div className="flex items-baseline justify-between mb-2">
                <legend className="text-[13px] font-bold tracking-[-0.01em] text-[#0A1410]">
                  Add-On 1-Klik
                </legend>
                <span className="text-[11px] text-[#4B5563]">
                  Opsional · Bisa pilih lebih dari 1
                </span>
              </div>
              <div className="bg-[#F5F7F6] border border-black/5 rounded-2xl divide-y divide-black/5 overflow-hidden">
                {availableAddons.map((addon) => {
                  const isChecked = selectedAddonIds.includes(addon.id);
                  return (
                    <button
                      key={addon.id}
                      type="button"
                      role="checkbox"
                      aria-checked={isChecked}
                      data-testid={`addon-option-${addon.id}`}
                      onClick={() => toggleAddon(addon.id)}
                      className={`w-full px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                        isChecked
                          ? 'bg-[#E6F2EE]/70'
                          : 'hover:bg-[#E6F2EE]/40'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                            isChecked
                              ? 'bg-[#003D29] border-[#003D29] text-white'
                              : 'bg-white border-black/15'
                          }`}
                        >
                          {isChecked && (
                            <Check className="w-3 h-3" strokeWidth={2.5} />
                          )}
                        </span>
                        <span className="text-[13px] font-semibold text-[#0A1410]">
                          {addon.label}
                        </span>
                      </div>
                      <span
                        className={`font-mono tabular-nums text-xs font-semibold shrink-0 ${
                          isChecked ? 'text-[#003D29]' : 'text-[#4B5563]'
                        }`}
                      >
                        {formatPriceDelta(addon.price_delta)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {/* Optional Barista Note */}
            <div>
              <div className="flex items-baseline justify-between mb-1.5">
                <label
                  htmlFor="drink-custom-note"
                  className="text-[13px] font-bold tracking-[-0.01em] text-[#0A1410]"
                >
                  Catatan Barista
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
                className="w-full h-11 px-4 rounded-2xl bg-[#F5F7F6] border border-black/8 text-sm text-[#0A1410] placeholder:text-[#9CA3AF] focus:outline-none focus:bg-white focus:border-[#003D29] focus:ring-2 focus:ring-[#003D29]/15 transition-colors"
              />
            </div>
          </div>
        </form>

        {/* Bottom Sticky Pill Stepper + Full-Rounded CTA */}
        <div className="px-5 py-3.5 pb-safe glass-light border-b-0 border-x-0 rounded-none flex items-center gap-2.5 shrink-0">
          <div className="flex items-center h-12 rounded-full bg-white border border-black/10 px-1 shrink-0">
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              disabled={clampedQty <= 1}
              aria-label="Kurangi jumlah"
              className="w-9 h-9 rounded-full flex items-center justify-center text-[#0A1410] hover:bg-[#F5F7F6] disabled:text-[#D1D5DB] transition-colors cursor-pointer"
            >
              <Minus className="w-4 h-4" strokeWidth={2} />
            </button>
            <span className="w-7 text-center font-mono tabular-nums text-sm font-bold text-[#0A1410]">
              {clampedQty}
            </span>
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.min(maxStock, q + 1))}
              disabled={clampedQty >= maxStock}
              aria-label="Tambah jumlah"
              className="w-9 h-9 rounded-full flex items-center justify-center text-[#003D29] hover:bg-[#E6F2EE] disabled:text-[#D1D5DB] transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" strokeWidth={2} />
            </button>
          </div>

          <MotionButton
            type="submit"
            form="customize-drink-form"
            disabled={!selectedVariant.isAvailable || selectedVariant.stock <= 0}
            className="flex-1 h-12 px-4 rounded-full bg-[#003D29] text-white text-[13px] font-bold hover:bg-[#002B1D] transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-45 cursor-pointer shadow-[0_10px_24px_rgba(0,61,41,0.28)]"
          >
            <span>Tambah ke Keranjang</span>
            <span aria-hidden="true" className="text-[#E6F2EE]/60">
              ·
            </span>
            <span className="font-mono tabular-nums font-bold">
              <RollingNumber value={totalPrice} prefix="Rp " />
            </span>
          </MotionButton>
        </div>
      </motion.div>
    </div>
  );
}
