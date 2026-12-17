'use client';

import React, { useState } from 'react';
import {
  AlertCircle,
  Bike,
  Check,
  Loader2,
  MapPin,
  Power,
  ReceiptText,
  Save,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import type { StoreSettings } from '@/types';
import { formatRupiah } from '@/lib/cart-utils';
import { DEFAULT_STORE_SETTINGS } from '@/lib/seed-data';
import {
  isValidCoordinate,
  isValidIndonesianWhatsApp,
  normalizeIndonesianPhone,
} from '@/lib/shipping';
import type { TodayAdminSummary } from '@/lib/admin-utils';

export interface AdminStoreSettingsUpdate {
  delivery_base_fee: number;
  delivery_per_km_fee: number;
  max_delivery_km: number;
  admin_whatsapp: string;
  pickup_gate_name: string;
  pickup_gate_lat: number;
  pickup_gate_lng: number;
  first_buyer_promo_enabled: boolean;
  first_buyer_promo_type: 'FIXED' | 'PERCENT';
  first_buyer_promo_value: number;
  first_buyer_promo_max_discount: number;
}

interface AdminSettingsTabProps {
  settings: StoreSettings;
  summary: TodayAdminSummary;
  onToggleStoreOpen: (nextOpen: boolean) => Promise<void>;
  onSaveSettings: (partial: AdminStoreSettingsUpdate) => Promise<void>;
}

export function AdminSettingsTab({
  settings,
  summary,
  onToggleStoreOpen,
  onSaveSettings,
}: AdminSettingsTabProps) {
  const [baseFeeInput, setBaseFeeInput] = useState(
    String(settings.delivery_base_fee)
  );
  const [perKmFeeInput, setPerKmFeeInput] = useState(
    String(settings.delivery_per_km_fee)
  );
  const [maxKmInput, setMaxKmInput] = useState(String(settings.max_delivery_km));
  const [waAdminInput, setWaAdminInput] = useState(
    settings.admin_whatsapp ?? '6281200000000'
  );

  const [pickupGateName, setPickupGateName] = useState(
    settings.pickup_gate_name ??
      DEFAULT_STORE_SETTINGS.pickup_gate_name ??
      'Gerbang Cluster Chescoffe'
  );
  const [pickupGateLat, setPickupGateLat] = useState(
    String(
      settings.pickup_gate_lat ??
        DEFAULT_STORE_SETTINGS.pickup_gate_lat ??
        settings.store_lat
    )
  );
  const [pickupGateLng, setPickupGateLng] = useState(
    String(
      settings.pickup_gate_lng ??
        DEFAULT_STORE_SETTINGS.pickup_gate_lng ??
        settings.store_lng
    )
  );

  const [firstBuyerEnabled, setFirstBuyerEnabled] = useState(
    settings.first_buyer_promo_enabled ?? true
  );
  const [firstBuyerType, setFirstBuyerType] = useState<'FIXED' | 'PERCENT'>(
    settings.first_buyer_promo_type === 'PERCENT' ? 'PERCENT' : 'FIXED'
  );
  const [firstBuyerValue, setFirstBuyerValue] = useState(
    String(settings.first_buyer_promo_value ?? 5000)
  );
  const [firstBuyerMaxDiscount, setFirstBuyerMaxDiscount] = useState(
    String(settings.first_buyer_promo_max_discount ?? 8000)
  );

  const [isTogglingOpen, setIsTogglingOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const handleToggleOpen = async () => {
    setIsTogglingOpen(true);
    setFormError(null);
    try {
      await onToggleStoreOpen(!settings.is_open);
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'Gagal mengubah status buka/tutup toko.'
      );
    } finally {
      setIsTogglingOpen(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSavedNotice(false);

    const parsedBase = Number(baseFeeInput);
    const parsedPerKm = Number(perKmFeeInput);
    const parsedMaxKm = Number(maxKmInput);
    const trimmedWa = waAdminInput.trim();

    const trimmedGateName = pickupGateName.trim();
    const parsedGateLat = Number(pickupGateLat);
    const parsedGateLng = Number(pickupGateLng);

    const parsedPromoValue = Number(firstBuyerValue);
    const parsedPromoMax = Number(firstBuyerMaxDiscount);

    if (!Number.isFinite(parsedBase) || parsedBase < 0 || parsedBase > 500000) {
      setFormError('Tarif Zona Dalam (<= 1 km) tidak valid.');
      return;
    }

    if (
      !Number.isFinite(parsedPerKm) ||
      parsedPerKm < 0 ||
      parsedPerKm > 100000
    ) {
      setFormError('Tarif ongkir per km harus antara Rp 0 – Rp 100.000.');
      return;
    }

    if (!Number.isFinite(parsedMaxKm) || parsedMaxKm < 1 || parsedMaxKm > 100) {
      setFormError('Jarak maksimal pengantaran harus antara 1 – 100 km.');
      return;
    }

    if (!isValidIndonesianWhatsApp(trimmedWa)) {
      setFormError('Nomor WA Admin harus diawali 08... atau 628....');
      return;
    }

    if (trimmedGateName.length < 2) {
      setFormError('Nama titik gerbang pick-up minimal 2 karakter.');
      return;
    }

    if (!isValidCoordinate(parsedGateLat, parsedGateLng)) {
      setFormError('Koordinat lokasi gerbang pick-up tidak valid.');
      return;
    }

    if (
      !Number.isFinite(parsedPromoValue) ||
      parsedPromoValue < 0 ||
      parsedPromoValue > 500000
    ) {
      setFormError('Nilai promo order pertama tidak valid.');
      return;
    }

    if (
      !Number.isFinite(parsedPromoMax) ||
      parsedPromoMax < 1000 ||
      parsedPromoMax > 500000
    ) {
      setFormError('Batas maksimal diskon order pertama minimal Rp 1.000.');
      return;
    }

    setIsSaving(true);
    try {
      await onSaveSettings({
        delivery_base_fee: Math.round(parsedBase),
        delivery_per_km_fee: Math.round(parsedPerKm),
        max_delivery_km: Math.round(parsedMaxKm),
        admin_whatsapp: normalizeIndonesianPhone(trimmedWa),
        pickup_gate_name: trimmedGateName,
        pickup_gate_lat: parsedGateLat,
        pickup_gate_lng: parsedGateLng,
        first_buyer_promo_enabled: firstBuyerEnabled,
        first_buyer_promo_type: firstBuyerType,
        first_buyer_promo_value: Math.round(parsedPromoValue),
        first_buyer_promo_max_discount: Math.round(parsedPromoMax),
      });
      setSavedNotice(true);
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'Gagal menyimpan pengaturan toko.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Today Summary Cards */}
      <section aria-labelledby="today-summary-heading" className="space-y-2.5">
        <h2
          id="today-summary-heading"
          className="text-sm font-semibold tracking-[-0.02em] text-[#0A1410]"
        >
          Ringkasan Hari Ini
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="bg-white border border-black/5 rounded-2xl p-4 shadow-[0_4px_20px_rgba(0,61,41,0.05)]">
            <div className="flex items-center justify-between text-[#4B5563]">
              <span className="text-xs font-medium">Total Pesanan Masuk</span>
              <ReceiptText className="w-4 h-4" strokeWidth={1.5} />
            </div>
            <p className="mt-2 font-mono tabular-nums text-2xl font-semibold tracking-[-0.02em] text-[#0A1410]">
              {summary.totalIncomingOrders}
            </p>
            <p className="mt-0.5 text-[11px] text-[#4B5563]">
              Terbayar &amp; diproses hari ini
            </p>
          </div>

          <div className="bg-white border border-black/5 rounded-2xl p-4 shadow-[0_4px_20px_rgba(0,61,41,0.05)]">
            <div className="flex items-center justify-between text-[#4B5563]">
              <span className="text-xs font-medium">Total Omzet Hari Ini</span>
              <TrendingUp className="w-4 h-4 text-[#003D29]" strokeWidth={1.5} />
            </div>
            <p className="mt-2 font-mono tabular-nums text-2xl font-semibold tracking-[-0.02em] text-[#0A1410]">
              {formatRupiah(summary.totalRevenueToday)}
            </p>
            <p className="mt-0.5 text-[11px] text-[#4B5563]">
              Termasuk ongkir &amp; diskon promo
            </p>
          </div>

          <div className="bg-white border border-black/5 rounded-2xl p-4 shadow-[0_4px_20px_rgba(0,61,41,0.05)]">
            <div className="flex items-center justify-between text-[#4B5563]">
              <span className="text-xs font-medium">Sedang Diantar</span>
              <Bike className="w-4 h-4 text-[#B45309]" strokeWidth={1.5} />
            </div>
            <p className="mt-2 font-mono tabular-nums text-2xl font-semibold tracking-[-0.02em] text-[#0A1410]">
              {summary.onDeliveryCount}
            </p>
            <p className="mt-0.5 text-[11px] text-[#4B5563]">
              Aktif di rute kurir saat ini
            </p>
          </div>
        </div>
      </section>

      {/* Big Store Open / Close Toggle */}
      <section aria-labelledby="store-status-heading" className="space-y-2.5">
        <h2
          id="store-status-heading"
          className="text-sm font-semibold tracking-[-0.02em] text-[#0A1410]"
        >
          Status Operasional Toko
        </h2>

        <div className="bg-white border border-black/5 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-[0_4px_20px_rgba(0,61,41,0.05)]">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span
                className={`w-2.5 h-2.5 rounded-full ${
                  settings.is_open ? 'bg-[#003D29]' : 'bg-[#B91C1C]'
                }`}
              />
              <span
                className={`text-sm font-semibold tracking-[-0.02em] ${
                  settings.is_open ? 'text-[#003D29]' : 'text-[#B91C1C]'
                }`}
              >
                {settings.is_open
                  ? 'TOKO SEDANG BUKA'
                  : 'TOKO SEDANG TUTUP'}
              </span>
            </div>
            <p className="text-xs text-[#4B5563] leading-relaxed">
              {settings.is_open
                ? 'Pelanggan dapat melihat menu dan langsung melakukan pemesanan.'
                : 'Banner tutup tampil di storefront; pesanan baru sementara dihentikan.'}
            </p>
          </div>

          <button
            type="button"
            disabled={isTogglingOpen}
            onClick={handleToggleOpen}
            className={`h-12 px-5 rounded-xl text-xs font-semibold transition-colors inline-flex items-center justify-center gap-2 shrink-0 disabled:opacity-50 ${
              settings.is_open
                ? 'bg-[#B91C1C] text-white hover:bg-[#991B1B]'
                : 'bg-[#003D29] text-white hover:bg-[#002B1D]'
            }`}
          >
            {isTogglingOpen ? (
              <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.5} />
            ) : (
              <Power className="w-4 h-4" strokeWidth={1.5} />
            )}
            <span>{settings.is_open ? 'Tutup Toko Sekarang' : 'Buka Toko Sekarang'}</span>
          </button>
        </div>
      </section>

      {/* Shipping Fee, Pick-Up Gate, First-Buyer Promo & Admin WhatsApp Form */}
      <section aria-labelledby="store-config-heading" className="space-y-2.5">
        <h2
          id="store-config-heading"
          className="text-sm font-semibold tracking-[-0.02em] text-[#0A1410]"
        >
          Ongkir, Lokasi Pick-Up Gerbang &amp; Promo Order Pertama
        </h2>

        <form
          onSubmit={handleSubmit}
          className="bg-white border border-black/5 rounded-2xl p-5 space-y-5 shadow-[0_4px_20px_rgba(0,61,41,0.05)]"
        >
          {/* Shipping & WhatsApp */}
          <div className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label
                  htmlFor="setting-base-fee"
                  className="block text-xs font-medium text-[#0A1410] mb-1"
                >
                  Flat Zona Dalam &le; 4 km (Rp)
                </label>
                <input
                  id="setting-base-fee"
                  type="number"
                  min={0}
                  step={500}
                  value={baseFeeInput}
                  onChange={(e) => setBaseFeeInput(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[#F5F7F6] border border-[#E5E7EB] text-sm font-mono tabular-nums text-[#0A1410] focus:outline-none focus:border-[#003D29]"
                />
              </div>

              <div>
                <label
                  htmlFor="setting-per-km-fee"
                  className="block text-xs font-medium text-[#0A1410] mb-1"
                >
                  Tarif Ongkir per km (Rp)
                </label>
                <input
                  id="setting-per-km-fee"
                  type="number"
                  min={0}
                  step={500}
                  value={perKmFeeInput}
                  onChange={(e) => setPerKmFeeInput(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[#F5F7F6] border border-[#E5E7EB] text-sm font-mono tabular-nums text-[#0A1410] focus:outline-none focus:border-[#003D29]"
                />
              </div>

              <div>
                <label
                  htmlFor="setting-max-km"
                  className="block text-xs font-medium text-[#0A1410] mb-1"
                >
                  Batas Jarak Maks. (km)
                </label>
                <input
                  id="setting-max-km"
                  type="number"
                  min={1}
                  max={100}
                  value={maxKmInput}
                  onChange={(e) => setMaxKmInput(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[#F5F7F6] border border-[#E5E7EB] text-sm font-mono tabular-nums text-[#0A1410] focus:outline-none focus:border-[#003D29]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="setting-wa-admin"
                className="block text-xs font-medium text-[#0A1410] mb-1"
              >
                Nomor WhatsApp Admin
              </label>
              <input
                id="setting-wa-admin"
                type="tel"
                value={waAdminInput}
                onChange={(e) => setWaAdminInput(e.target.value)}
                placeholder="0812xxxxxxxx atau 62812xxxxxxxx"
                className="w-full h-10 px-3 rounded-lg bg-[#F5F7F6] border border-[#E5E7EB] text-sm font-mono tabular-nums text-[#0A1410] focus:outline-none focus:border-[#003D29]"
              />
              <p className="mt-1 text-[11px] text-[#4B5563]">
                Dipakai juga untuk tombol 1-klik WA &ldquo;Saya Sudah di Gerbang&rdquo;.
              </p>
            </div>
          </div>

          {/* Pick-Up Gerbang Cluster Location */}
          <div className="pt-4 border-t border-[#E5E7EB] space-y-3">
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-[#003D29]" strokeWidth={1.5} />
              <h3 className="text-xs font-semibold text-[#0A1410]">
                Lokasi Titik Pick-Up Gerbang Cluster
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label
                  htmlFor="setting-gate-name"
                  className="block text-xs font-medium text-[#0A1410] mb-1"
                >
                  Nama Titik Gerbang
                </label>
                <input
                  id="setting-gate-name"
                  type="text"
                  value={pickupGateName}
                  onChange={(e) => setPickupGateName(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[#F5F7F6] border border-[#E5E7EB] text-sm text-[#0A1410] focus:outline-none focus:border-[#003D29]"
                />
              </div>

              <div>
                <label
                  htmlFor="setting-gate-lat"
                  className="block text-xs font-medium text-[#0A1410] mb-1"
                >
                  Latitude Gerbang
                </label>
                <input
                  id="setting-gate-lat"
                  type="number"
                  step="0.000001"
                  value={pickupGateLat}
                  onChange={(e) => setPickupGateLat(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[#F5F7F6] border border-[#E5E7EB] text-sm font-mono tabular-nums text-[#0A1410] focus:outline-none focus:border-[#003D29]"
                />
              </div>

              <div>
                <label
                  htmlFor="setting-gate-lng"
                  className="block text-xs font-medium text-[#0A1410] mb-1"
                >
                  Longitude Gerbang
                </label>
                <input
                  id="setting-gate-lng"
                  type="number"
                  step="0.000001"
                  value={pickupGateLng}
                  onChange={(e) => setPickupGateLng(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[#F5F7F6] border border-[#E5E7EB] text-sm font-mono tabular-nums text-[#0A1410] focus:outline-none focus:border-[#003D29]"
                />
              </div>
            </div>
          </div>

          {/* First Buyer Promo Configuration */}
          <div className="pt-4 border-t border-[#E5E7EB] space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#003D29]" strokeWidth={1.5} />
                <div>
                  <h3 className="text-xs font-semibold text-[#0A1410]">
                    Promo Otomatis Pembeli Pertama
                  </h3>
                  <p className="text-[11px] text-[#4B5563]">
                    Aktif otomatis untuk pelanggan yang belum pernah memiliki pesanan sukses.
                  </p>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={firstBuyerEnabled}
                aria-label="Aktifkan promo order pertama"
                onClick={() => setFirstBuyerEnabled((prev) => !prev)}
                className={`relative w-10 h-6 rounded-full transition-colors shrink-0 ${
                  firstBuyerEnabled ? 'bg-[#003D29]' : 'bg-[#D4D4CE]'
                }`}
              >
                <span
                  className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                    firstBuyerEnabled ? 'translate-x-5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label
                  htmlFor="setting-first-type"
                  className="block text-xs font-medium text-[#0A1410] mb-1"
                >
                  Tipe Potongan
                </label>
                <select
                  id="setting-first-type"
                  value={firstBuyerType}
                  onChange={(e) =>
                    setFirstBuyerType(
                      e.target.value === 'PERCENT' ? 'PERCENT' : 'FIXED'
                    )
                  }
                  className="w-full h-10 px-3 rounded-lg bg-[#F5F7F6] border border-[#E5E7EB] text-sm text-[#0A1410] focus:outline-none focus:border-[#003D29]"
                >
                  <option value="FIXED">Nominal (Rp)</option>
                  <option value="PERCENT">Persen (%)</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="setting-first-value"
                  className="block text-xs font-medium text-[#0A1410] mb-1"
                >
                  {firstBuyerType === 'PERCENT'
                    ? 'Nilai Diskon (%)'
                    : 'Nominal Potongan (Rp)'}
                </label>
                <input
                  id="setting-first-value"
                  type="number"
                  min={0}
                  step={firstBuyerType === 'PERCENT' ? 1 : 500}
                  value={firstBuyerValue}
                  onChange={(e) => setFirstBuyerValue(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[#F5F7F6] border border-[#E5E7EB] text-sm font-mono tabular-nums text-[#0A1410] focus:outline-none focus:border-[#003D29]"
                />
              </div>

              <div>
                <label
                  htmlFor="setting-first-max"
                  className="block text-xs font-medium text-[#0A1410] mb-1"
                >
                  Maks. Diskon Anti-Boncos (Rp)
                </label>
                <input
                  id="setting-first-max"
                  type="number"
                  min={1000}
                  step={500}
                  value={firstBuyerMaxDiscount}
                  onChange={(e) => setFirstBuyerMaxDiscount(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[#F5F7F6] border border-[#E5E7EB] text-sm font-mono tabular-nums text-[#0A1410] focus:outline-none focus:border-[#003D29]"
                />
              </div>
            </div>
          </div>

          {formError && (
            <div
              role="alert"
              className="rounded-xl bg-[#F5F7F6] border border-[#B91C1C]/35 p-3 text-xs text-[#B91C1C] flex items-start gap-2"
            >
              <AlertCircle
                className="w-4 h-4 shrink-0 mt-0.5"
                strokeWidth={1.5}
              />
              <span>{formError}</span>
            </div>
          )}

          {savedNotice && (
            <div className="rounded-xl bg-[#E6F2EE] border border-[#003D29]/25 p-3 text-xs text-[#003D29] flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" strokeWidth={1.5} />
              <span>Pengaturan toko berhasil disimpan melalui server.</span>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isSaving}
              className="h-11 px-5 rounded-xl bg-[#003D29] text-white text-xs font-medium hover:bg-[#002B1D] transition-colors inline-flex items-center gap-2 disabled:opacity-50"
            >
              {isSaving ? (
                <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.5} />
              ) : (
                <Save className="w-4 h-4" strokeWidth={1.5} />
              )}
              <span>Simpan Pengaturan</span>
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
