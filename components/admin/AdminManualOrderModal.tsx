'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Loader2,
  Minus,
  Plus,
  PlusCircle,
  ReceiptText,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AdminProduct,
  IceLevelOption,
  ProductVariantId,
  SugarLevelOption,
  TemperatureOption,
} from '@/types';
import { adminFetch } from '@/lib/adminFetch';
import { formatRupiah } from '@/lib/cart-utils';

interface AdminManualOrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: AdminProduct[];
  onOrderCreated: (orderCode: string) => Promise<void>;
}

interface DraftManualLine {
  key: string;
  productId: string;
  productName: string;
  variantId: ProductVariantId;
  variantLabel: string;
  unitPrice: number;
  temperature: TemperatureOption;
  sugarLevel: SugarLevelOption;
  iceLevel: IceLevelOption;
  quantity: number;
}

const SUGAR_OPTIONS: SugarLevelOption[] = ['Normal', 'Less Sugar', 'No Sugar'];
const ICE_OPTIONS: IceLevelOption[] = ['Normal', 'Less Ice', 'No Ice'];

export function AdminManualOrderModal({
  isOpen,
  onClose,
  products,
  onOrderCreated,
}: AdminManualOrderModalProps) {
  const firstProduct = products[0] ?? null;

  const [selectedProductId, setSelectedProductId] = useState(
    firstProduct?.id ?? ''
  );
  const [selectedVariantId, setSelectedVariantId] =
    useState<ProductVariantId>('cup');
  const [temperature, setTemperature] = useState<TemperatureOption>('Ice');
  const [sugarLevel, setSugarLevel] = useState<SugarLevelOption>('Normal');
  const [iceLevel, setIceLevel] = useState<IceLevelOption>('Normal');
  const [draftQty, setDraftQty] = useState(1);

  const [lines, setLines] = useState<DraftManualLine[]>([]);
  const [customerName, setCustomerName] = useState('Pelanggan Walk-In');
  const [customerPhone, setCustomerPhone] = useState('');
  const [fulfillmentType, setFulfillmentType] = useState<'pickup' | 'delivery'>(
    'pickup'
  );
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'qris' | 'cod'>(
    'cash'
  );
  const [orderStatus, setOrderStatus] = useState<
    'SELESAI' | 'DITERIMA' | 'DIBUAT'
  >('SELESAI');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryFeeInput, setDeliveryFeeInput] = useState('0');
  const [discountInput, setDiscountInput] = useState('0');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const effectiveSelectedProductId = selectedProductId || (products[0]?.id ?? '');

  const activeProduct = useMemo(
    () =>
      products.find((p) => p.id === effectiveSelectedProductId) ??
      products[0] ??
      null,
    [products, effectiveSelectedProductId]
  );

  const availableVariants = useMemo(() => {
    if (!activeProduct) return [];
    const list = activeProduct.variants ?? [];
    if (list.length > 0) return list;
    return [
      {
        id: 'cup' as const,
        type: 'CUP' as const,
        label: 'Cup',
        price: activeProduct.base_price,
        stock: activeProduct.stock ?? 20,
        isAvailable: activeProduct.is_available,
      },
    ];
  }, [activeProduct]);

  const activeVariant = useMemo(
    () =>
      availableVariants.find((v) => v.id === selectedVariantId) ??
      availableVariants[0] ??
      null,
    [availableVariants, selectedVariantId]
  );

  const handleProductChange = (nextId: string) => {
    setSelectedProductId(nextId);
    const nextProd = products.find((p) => p.id === nextId);
    const firstVar =
      nextProd?.variants?.find((v) => v.isAvailable && v.stock > 0) ??
      nextProd?.variants?.[0];
    if (firstVar) {
      setSelectedVariantId(firstVar.id);
    }
  };

  const handleAddLine = () => {
    if (!activeProduct || !activeVariant) return;
    const key = `${activeProduct.id}:${activeVariant.id}:${temperature}:${sugarLevel}:${temperature === 'Ice' ? iceLevel : 'hot'}`;
    setLines((prev) => {
      const existingIdx = prev.findIndex((item) => item.key === key);
      if (existingIdx >= 0) {
        return prev.map((item, idx) =>
          idx === existingIdx
            ? { ...item, quantity: Math.min(50, item.quantity + draftQty) }
            : item
        );
      }
      return [
        ...prev,
        {
          key,
          productId: activeProduct.id,
          productName: activeProduct.name,
          variantId: activeVariant.id,
          variantLabel: activeVariant.label,
          unitPrice: activeVariant.price,
          temperature,
          sugarLevel,
          iceLevel,
          quantity: draftQty,
        },
      ];
    });
    setDraftQty(1);
    setFormError(null);
  };

  const handleChangeLineQty = (key: string, delta: number) => {
    setLines((prev) =>
      prev
        .map((line) =>
          line.key === key
            ? { ...line, quantity: Math.max(0, Math.min(50, line.quantity + delta)) }
            : line
        )
        .filter((line) => line.quantity > 0)
    );
  };

  const effectiveItems = useMemo<DraftManualLine[]>(() => {
    if (lines.length > 0) return lines;
    if (!activeProduct || !activeVariant) return [];
    return [
      {
        key: `single:${activeProduct.id}:${activeVariant.id}`,
        productId: activeProduct.id,
        productName: activeProduct.name,
        variantId: activeVariant.id,
        variantLabel: activeVariant.label,
        unitPrice: activeVariant.price,
        temperature,
        sugarLevel,
        iceLevel,
        quantity: draftQty,
      },
    ];
  }, [lines, activeProduct, activeVariant, temperature, sugarLevel, iceLevel, draftQty]);

  const subtotal = useMemo(
    () =>
      effectiveItems.reduce(
        (sum, item) => sum + item.unitPrice * item.quantity,
        0
      ),
    [effectiveItems]
  );

  const deliveryFee =
    fulfillmentType === 'delivery'
      ? Math.max(0, Math.round(Number(deliveryFeeInput) || 0))
      : 0;
  const discountAmount = Math.min(
    subtotal,
    Math.max(0, Math.round(Number(discountInput) || 0))
  );
  const grandTotal = Math.max(0, subtotal + deliveryFee - discountAmount);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedName = customerName.trim();
    if (trimmedName.length < 2) {
      setFormError('Nama pelanggan minimal 2 karakter.');
      return;
    }

    if (effectiveItems.length === 0) {
      setFormError('Pilih minimal 1 menu untuk dicatat ke pesanan manual.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await adminFetch<{
        ok?: boolean;
        orderCode: string;
        grandTotal: number;
      }>('/api/admin/orders/manual', {
        method: 'POST',
        body: {
          customerName: trimmedName,
          customerPhone: customerPhone.trim(),
          fulfillmentType,
          paymentMethod,
          status: orderStatus,
          deliveryAddress: deliveryAddress.trim(),
          deliveryFee,
          discountAmount,
          notes: notes.trim(),
          items: effectiveItems.map((item) => ({
            product_id: item.productId,
            variant_id: item.variantId,
            temperature: item.temperature,
            sugar_level:
              item.sugarLevel === 'Normal' ? 'Normal Sugar' : item.sugarLevel,
            ...(item.temperature === 'Ice' && item.variantId === 'cup'
              ? {
                  ice_level:
                    item.iceLevel === 'Normal' ? 'Normal' : item.iceLevel,
                }
              : {}),
            quantity: item.quantity,
            note: notes.trim(),
          })),
        },
      });

      setLines([]);
      setCustomerPhone('');
      setDiscountInput('0');
      setNotes('');
      await onOrderCreated(res.orderCode);
      onClose();
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'Gagal mencatat pesanan Kasir Mini.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="kasir-mini-title"
      data-testid="admin-kasir-mini-modal"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-xs p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-2xl max-h-[92vh] bg-white rounded-t-3xl sm:rounded-3xl border border-black/10 shadow-2xl flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E5E7EB] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#E6F2EE] text-[#003D29] flex items-center justify-center">
              <ReceiptText className="w-4 h-4" strokeWidth={1.75} />
            </div>
            <div>
              <h2
                id="kasir-mini-title"
                className="text-sm font-semibold tracking-[-0.02em] text-[#0A1410]"
              >
                Kasir Mini · Catat Order Manual
              </h2>
              <p className="text-[11px] text-[#4B5563]">
                Untuk pesanan WA langsung, walk-in, atau tunai agar stok &amp; omzet sinkron.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal Kasir Mini"
            className="w-8 h-8 rounded-full bg-[#F5F7F6] text-[#4B5563] hover:text-[#0A1410] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto px-5 py-4 space-y-4"
        >
          {/* Item Builder */}
          <div className="rounded-2xl bg-[#F5F7F6] border border-[#E5E7EB] p-3.5 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="kasir-product"
                  className="block text-[11px] font-medium text-[#0A1410] mb-1"
                >
                  Pilih Menu
                </label>
                <select
                  id="kasir-product"
                  value={activeProduct?.id ?? ''}
                  onChange={(e) => handleProductChange(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-white border border-[#E5E7EB] text-xs font-medium text-[#0A1410] focus:outline-none focus:border-[#003D29]"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="kasir-variant"
                  className="block text-[11px] font-medium text-[#0A1410] mb-1"
                >
                  Ukuran / Kemasan
                </label>
                <select
                  id="kasir-variant"
                  value={activeVariant?.id ?? 'cup'}
                  onChange={(e) =>
                    setSelectedVariantId(e.target.value as ProductVariantId)
                  }
                  className="w-full h-10 px-3 rounded-xl bg-white border border-[#E5E7EB] text-xs font-medium text-[#0A1410] focus:outline-none focus:border-[#003D29]"
                >
                  {availableVariants.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label} — {formatRupiah(v.price)} (Stok {v.stock})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div>
                <label
                  htmlFor="kasir-temp"
                  className="block text-[11px] font-medium text-[#0A1410] mb-1"
                >
                  Suhu
                </label>
                <select
                  id="kasir-temp"
                  value={temperature}
                  onChange={(e) =>
                    setTemperature(e.target.value === 'Hot' ? 'Hot' : 'Ice')
                  }
                  className="w-full h-9 px-2.5 rounded-xl bg-white border border-[#E5E7EB] text-xs text-[#0A1410]"
                >
                  <option value="Ice">Ice</option>
                  <option value="Hot">Hot</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="kasir-sugar"
                  className="block text-[11px] font-medium text-[#0A1410] mb-1"
                >
                  Level Gula
                </label>
                <select
                  id="kasir-sugar"
                  value={sugarLevel}
                  onChange={(e) =>
                    setSugarLevel(e.target.value as SugarLevelOption)
                  }
                  className="w-full h-9 px-2.5 rounded-xl bg-white border border-[#E5E7EB] text-xs text-[#0A1410]"
                >
                  {SUGAR_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="kasir-ice"
                  className="block text-[11px] font-medium text-[#0A1410] mb-1"
                >
                  Level Es
                </label>
                <select
                  id="kasir-ice"
                  disabled={temperature === 'Hot' || activeVariant?.id !== 'cup'}
                  value={iceLevel}
                  onChange={(e) => setIceLevel(e.target.value as IceLevelOption)}
                  className="w-full h-9 px-2.5 rounded-xl bg-white border border-[#E5E7EB] text-xs text-[#0A1410] disabled:opacity-50"
                >
                  {ICE_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <span className="block text-[11px] font-medium text-[#0A1410] mb-1">
                  Qty
                </span>
                <div className="h-9 px-2 rounded-xl bg-white border border-[#E5E7EB] flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setDraftQty((q) => Math.max(1, q - 1))}
                    aria-label="Kurangi jumlah"
                    className="w-6 h-6 rounded-md hover:bg-[#F5F7F6] flex items-center justify-center cursor-pointer"
                  >
                    <Minus className="w-3.5 h-3.5" strokeWidth={1.75} />
                  </button>
                  <span className="font-mono tabular-nums text-xs font-semibold">
                    {draftQty}
                  </span>
                  <button
                    type="button"
                    onClick={() => setDraftQty((q) => Math.min(50, q + 1))}
                    aria-label="Tambah jumlah"
                    className="w-6 h-6 rounded-md hover:bg-[#F5F7F6] flex items-center justify-center cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
                  </button>
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleAddLine}
                disabled={!activeProduct || !activeVariant}
                className="h-9 px-3.5 rounded-xl bg-[#E6F2EE] border border-[#003D29]/25 text-xs font-semibold text-[#003D29] hover:bg-[#003D29] hover:text-white transition-colors inline-flex items-center gap-1.5 cursor-pointer"
              >
                <PlusCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Tambah ke Daftar Struk</span>
              </button>
            </div>
          </div>

          {/* Selected Lines Preview */}
          {lines.length > 0 && (
            <div className="rounded-2xl border border-[#E5E7EB] divide-y divide-[#E5E7EB]">
              {lines.map((line) => (
                <div
                  key={line.key}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-[#0A1410] truncate">
                      {line.productName} ({line.variantLabel})
                    </p>
                    <p className="text-[11px] text-[#4B5563]">
                      {line.temperature} · Gula {line.sugarLevel}
                      {line.temperature === 'Ice' && line.variantId === 'cup'
                        ? ` · Es ${line.iceLevel}`
                        : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <div className="flex items-center gap-1 border border-[#E5E7EB] rounded-lg px-1.5 h-7">
                      <button
                        type="button"
                        onClick={() => handleChangeLineQty(line.key, -1)}
                        className="text-[#4B5563] hover:text-[#0A1410] cursor-pointer"
                      >
                        <Minus className="w-3 h-3" strokeWidth={1.75} />
                      </button>
                      <span className="font-mono tabular-nums font-semibold w-5 text-center">
                        {line.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleChangeLineQty(line.key, 1)}
                        className="text-[#4B5563] hover:text-[#0A1410] cursor-pointer"
                      >
                        <Plus className="w-3 h-3" strokeWidth={1.75} />
                      </button>
                    </div>
                    <span className="font-mono tabular-nums font-semibold text-[#0A1410] w-20 text-right">
                      {formatRupiah(line.unitPrice * line.quantity)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleChangeLineQty(line.key, -line.quantity)}
                      aria-label="Hapus item"
                      className="text-[#B91C1C] hover:opacity-75 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Customer & Operational Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="kasir-customer-name"
                className="block text-[11px] font-medium text-[#0A1410] mb-1"
              >
                Nama Pembeli
              </label>
              <input
                id="kasir-customer-name"
                type="text"
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-[#F5F7F6] border border-[#E5E7EB] text-xs text-[#0A1410] focus:outline-none focus:border-[#003D29]"
              />
            </div>

            <div>
              <label
                htmlFor="kasir-customer-phone"
                className="block text-[11px] font-medium text-[#0A1410] mb-1"
              >
                No. WhatsApp (Opsional)
              </label>
              <input
                id="kasir-customer-phone"
                type="tel"
                placeholder="0812xxxxxxxx"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-[#F5F7F6] border border-[#E5E7EB] text-xs font-mono tabular-nums text-[#0A1410] focus:outline-none focus:border-[#003D29]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="kasir-fulfillment"
                className="block text-[11px] font-medium text-[#0A1410] mb-1"
              >
                Pengambilan
              </label>
              <select
                id="kasir-fulfillment"
                value={fulfillmentType}
                onChange={(e) =>
                  setFulfillmentType(
                    e.target.value === 'delivery' ? 'delivery' : 'pickup'
                  )
                }
                className="w-full h-10 px-3 rounded-xl bg-[#F5F7F6] border border-[#E5E7EB] text-xs text-[#0A1410]"
              >
                <option value="pickup">Ambil / Walk-In</option>
                <option value="delivery">Antar Kurir</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="kasir-payment"
                className="block text-[11px] font-medium text-[#0A1410] mb-1"
              >
                Pembayaran
              </label>
              <select
                id="kasir-payment"
                value={paymentMethod}
                onChange={(e) =>
                  setPaymentMethod(
                    e.target.value === 'qris'
                      ? 'qris'
                      : e.target.value === 'cod'
                        ? 'cod'
                        : 'cash'
                  )
                }
                className="w-full h-10 px-3 rounded-xl bg-[#F5F7F6] border border-[#E5E7EB] text-xs text-[#0A1410]"
              >
                <option value="cash">Tunai / Cash</option>
                <option value="qris">QRIS</option>
                <option value="cod">COD</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="kasir-status"
                className="block text-[11px] font-medium text-[#0A1410] mb-1"
              >
                Status Awal
              </label>
              <select
                id="kasir-status"
                value={orderStatus}
                onChange={(e) =>
                  setOrderStatus(
                    e.target.value === 'DITERIMA'
                      ? 'DITERIMA'
                      : e.target.value === 'DIBUAT'
                        ? 'DIBUAT'
                        : 'SELESAI'
                  )
                }
                className="w-full h-10 px-3 rounded-xl bg-[#F5F7F6] border border-[#E5E7EB] text-xs text-[#0A1410]"
              >
                <option value="SELESAI">Selesai (Langsung Lunas)</option>
                <option value="DITERIMA">Masuk Antrean Dapur</option>
                <option value="DIBUAT">Sedang Diracik</option>
              </select>
            </div>
          </div>

          {fulfillmentType === 'delivery' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label
                  htmlFor="kasir-address"
                  className="block text-[11px] font-medium text-[#0A1410] mb-1"
                >
                  Alamat Antar
                </label>
                <input
                  id="kasir-address"
                  type="text"
                  placeholder="Contoh: Cluster Sukamulya Blok B2"
                  value={deliveryAddress}
                  onChange={(e) => setDeliveryAddress(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-[#F5F7F6] border border-[#E5E7EB] text-xs text-[#0A1410]"
                />
              </div>
              <div>
                <label
                  htmlFor="kasir-delivery-fee"
                  className="block text-[11px] font-medium text-[#0A1410] mb-1"
                >
                  Ongkir (Rp)
                </label>
                <input
                  id="kasir-delivery-fee"
                  type="number"
                  min={0}
                  step={500}
                  value={deliveryFeeInput}
                  onChange={(e) => setDeliveryFeeInput(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-[#F5F7F6] border border-[#E5E7EB] text-xs font-mono tabular-nums text-[#0A1410]"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="kasir-discount"
                className="block text-[11px] font-medium text-[#0A1410] mb-1"
              >
                Potongan / Diskon Manual (Rp)
              </label>
              <input
                id="kasir-discount"
                type="number"
                min={0}
                step={500}
                value={discountInput}
                onChange={(e) => setDiscountInput(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-[#F5F7F6] border border-[#E5E7EB] text-xs font-mono tabular-nums text-[#0A1410]"
              />
            </div>
            <div>
              <label
                htmlFor="kasir-notes"
                className="block text-[11px] font-medium text-[#0A1410] mb-1"
              >
                Catatan Struk (Opsional)
              </label>
              <input
                id="kasir-notes"
                type="text"
                placeholder="Order WA / request tambahan"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-[#F5F7F6] border border-[#E5E7EB] text-xs text-[#0A1410]"
              />
            </div>
          </div>

          {formError && (
            <div
              role="alert"
              className="rounded-xl bg-red-50 border border-[#B91C1C]/30 p-3 text-xs text-[#B91C1C] flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={1.75} />
              <span>{formError}</span>
            </div>
          )}

          {/* Total Summary + Submit */}
          <div className="pt-3 border-t border-[#E5E7EB] flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[11px] text-[#4B5563]">Total Struk Manual</p>
              <p className="font-mono tabular-nums text-lg font-bold text-[#003D29]">
                {formatRupiah(grandTotal)}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="h-11 px-4 rounded-xl bg-[#F5F7F6] border border-[#E5E7EB] text-xs font-medium text-[#4B5563] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting || effectiveItems.length === 0}
                data-testid="kasir-mini-submit-btn"
                className="h-11 px-5 rounded-xl bg-[#003D29] text-white text-xs font-semibold hover:bg-[#002B1D] transition-colors inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                {submitting && (
                  <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.75} />
                )}
                <span>Simpan Order Manual</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
