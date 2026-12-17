'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Coffee, Minus, Plus, X } from 'lucide-react';
import type {
  Product,
  ProductOption,
  SugarLevelOption,
  TemperatureOption,
} from '@/types';
import {
  calculateUnitPrice,
  DEFAULT_ADDONS,
  formatPriceDelta,
  formatRupiah,
} from '@/lib/cart-utils';
import { BACKDROP_TRANSITION, MOBILE_SHEET_VARIANTS } from '@/lib/motion';
import { MotionButton } from '@/components/ui/MotionButton';

interface ProductCustomizeSheetProps {
  product: Product | null;
  onClose: () => void;
  onAddToCart: (params: {
    product: Product;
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
  const [temperature, setTemperature] = useState<TemperatureOption>(
    () => product.allowed_temperatures?.[0] ?? 'Ice'
  );
  const [sugarLevel, setSugarLevel] = useState<SugarLevelOption>(
    () => product.allowed_sugar_levels?.[0] ?? 'Normal'
  );
  const [selectedAddonIds, setSelectedAddonIds] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [imgError, setImgError] = useState(false);

  const availableAddons = useMemo<ProductOption[]>(() => {
    return product.addons?.length ? product.addons : DEFAULT_ADDONS;
  }, [product]);

  const selectedAddons = useMemo(
    () =>
      availableAddons.filter((addon) => selectedAddonIds.includes(addon.id)),
    [availableAddons, selectedAddonIds]
  );

  const unitPrice = calculateUnitPrice(product.base_price, selectedAddons);
  const totalPrice = unitPrice * quantity;

  const toggleAddon = (addonId: string) => {
    setSelectedAddonIds((prev) =>
      prev.includes(addonId)
        ? prev.filter((id) => id !== addonId)
        : [...prev, addonId]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onAddToCart({
      product,
      temperature,
      sugarLevel,
      selectedAddons,
      note,
      quantity,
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
            className="fixed inset-0 bg-[#111827]/45"
          />

          <motion.div
            variants={MOBILE_SHEET_VARIANTS}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="relative z-10 w-full max-w-[520px] max-h-[90vh] md:max-h-[86vh] origin-bottom md:origin-center bg-[#F9FAF8] border-t border-x md:border border-[#E5E7EB] rounded-t-3xl md:rounded-2xl flex flex-col overflow-hidden"
          >
            <div className="flex md:hidden justify-center pt-2.5 pb-1 shrink-0 bg-white">
              <div className="w-10 h-1 rounded-full bg-[#D1D5DB]" />
            </div>

            <div className="px-5 md:px-6 pt-3 md:pt-5 pb-4 bg-white border-b border-[#E5E7EB] flex items-start gap-3.5 shrink-0">
              <div className="relative w-16 h-16 rounded-xl overflow-hidden bg-[#F9FAF8] border border-[#E5E7EB] shrink-0">
                {!imgError && product.image_url ? (
                  <Image
                    src={product.image_url}
                    alt={product.name}
                    fill
                    sizes="64px"
                    referrerPolicy="no-referrer"
                    onError={() => setImgError(true)}
                    className="object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-[#006041]/60 bg-[#E6F2EE]">
                    <Coffee className="w-5 h-5" strokeWidth={1.5} />
                  </div>
                )}
              </div>

              <div className="flex-1 min-w-0">
                <h2
                  id="customize-sheet-title"
                  className="text-base font-semibold tracking-[-0.02em] text-[#111827]"
                >
                  {product.name}
                </h2>
                <p className="mt-0.5 text-xs leading-relaxed text-[#4B5563] line-clamp-2">
                  {product.description}
                </p>
                <p className="mt-1.5 font-mono tabular-nums text-xs font-semibold text-[#006041]">
                  {formatRupiah(product.base_price)}
                </p>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup kustomisasi menu"
                className="w-9 h-9 rounded-xl bg-[#F9FAF8] border border-[#E5E7EB] text-[#4B5563] hover:text-[#111827] flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.5} />
              </button>
            </div>

            <form
              id="customize-drink-form"
              onSubmit={handleSubmit}
              className="flex-1 overflow-y-auto px-5 py-4 space-y-5"
            >
              <fieldset>
                <div className="flex items-baseline justify-between mb-2.5">
                  <legend className="text-[13px] font-semibold tracking-[-0.01em] text-[#111827]">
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
                            ? 'bg-[#006041] text-white border-[#006041]'
                            : 'bg-white text-[#111827] border-[#E5E7EB] hover:border-[#006041]/45'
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
                  <legend className="text-[13px] font-semibold tracking-[-0.01em] text-[#111827]">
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
                            ? 'bg-[#006041] text-white border-[#006041]'
                            : 'bg-white text-[#111827] border-[#E5E7EB] hover:border-[#006041]/45'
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
                  <legend className="text-[13px] font-semibold tracking-[-0.01em] text-[#111827]">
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
                        className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#F9FAF8] transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                              isChecked
                                ? 'bg-[#006041] border-[#006041] text-white'
                                : 'bg-white border-[#D1D5DB]'
                            }`}
                          >
                            {isChecked && (
                              <Check className="w-3.5 h-3.5" strokeWidth={2} />
                            )}
                          </span>
                          <span className="text-[13px] font-medium text-[#111827]">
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
                    className="text-[13px] font-semibold tracking-[-0.01em] text-[#111827]"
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
                  className="w-full h-11 px-3.5 rounded-xl bg-white border border-[#E5E7EB] text-sm text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#006041] focus:ring-2 focus:ring-[#006041]/15 transition-colors"
                />
              </div>
            </form>

            <div className="px-5 py-3.5 bg-white border-t border-[#E5E7EB] flex items-center gap-2.5 shrink-0">
              <div className="flex items-center h-12 rounded-xl bg-[#F9FAF8] border border-[#E5E7EB] shrink-0">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  disabled={quantity <= 1}
                  aria-label="Kurangi jumlah"
                  className="w-9 h-full flex items-center justify-center text-[#111827] disabled:text-[#D1D5DB] transition-colors cursor-pointer"
                >
                  <Minus className="w-4 h-4" strokeWidth={1.5} />
                </button>
                <span className="w-7 text-center font-mono tabular-nums text-sm font-semibold text-[#111827]">
                  {quantity}
                </span>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.min(20, q + 1))}
                  aria-label="Tambah jumlah"
                  className="w-9 h-full flex items-center justify-center text-[#006041] transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" strokeWidth={1.5} />
                </button>
              </div>

              <MotionButton
                type="submit"
                form="customize-drink-form"
                className="flex-1 h-12 px-3 rounded-xl bg-[#006041] text-white text-[13px] font-semibold hover:bg-[#004B32] transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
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
