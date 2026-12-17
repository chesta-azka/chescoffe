'use client';

import React, { useState } from 'react';
import {
  AlertCircle,
  Bike,
  Check,
  Loader2,
  Power,
  ReceiptText,
  Save,
  TrendingUp,
} from 'lucide-react';
import type { StoreSettings } from '@/types';
import { formatRupiah } from '@/lib/cart-utils';
import {
  isValidIndonesianWhatsApp,
  normalizeIndonesianPhone,
} from '@/lib/shipping';
import type { TodayAdminSummary } from '@/lib/admin-utils';

interface AdminSettingsTabProps {
  settings: StoreSettings;
  summary: TodayAdminSummary;
  onToggleStoreOpen: (nextOpen: boolean) => Promise<void>;
  onSaveSettings: (partial: {
    delivery_base_fee: number;
    delivery_per_km_fee: number;
    max_delivery_km: number;
    admin_whatsapp: string;
  }) => Promise<void>;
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

    setIsSaving(true);
    try {
      await onSaveSettings({
        delivery_base_fee: Math.round(parsedBase),
        delivery_per_km_fee: Math.round(parsedPerKm),
        max_delivery_km: Math.round(parsedMaxKm),
        admin_whatsapp: normalizeIndonesianPhone(trimmedWa),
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
          className="text-sm font-semibold tracking-[-0.02em] text-[#111827]"
        >
          Ringkasan Hari Ini
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="bg-white border border-[#E5E7EB] rounded-2xl p-4">
            <div className="flex items-center justify-between text-[#4B5563]">
              <span className="text-xs font-medium">Total Pesanan Masuk</span>
              <ReceiptText className="w-4 h-4" strokeWidth={1.5} />
            </div>
            <p className="mt-2 font-mono tabular-nums text-2xl font-semibold tracking-[-0.02em] text-[#111827]">
              {summary.totalIncomingOrders}
            </p>
            <p className="mt-0.5 text-[11px] text-[#4B5563]">
              Terbayar &amp; diproses hari ini
            </p>
          </div>

          <div className="bg-white border border-[#E5E7EB] rounded-2xl p-4">
            <div className="flex items-center justify-between text-[#4B5563]">
              <span className="text-xs font-medium">Total Omzet Hari Ini</span>
              <TrendingUp className="w-4 h-4 text-[#15803D]" strokeWidth={1.5} />
            </div>
            <p className="mt-2 font-mono tabular-nums text-2xl font-semibold tracking-[-0.02em] text-[#111827]">
              {formatRupiah(summary.totalRevenueToday)}
            </p>
            <p className="mt-0.5 text-[11px] text-[#4B5563]">
              Termasuk ongkir &amp; diskon member
            </p>
          </div>

          <div className="bg-white border border-[#E5E7EB] rounded-2xl p-4">
            <div className="flex items-center justify-between text-[#4B5563]">
              <span className="text-xs font-medium">Sedang Diantar</span>
              <Bike className="w-4 h-4 text-[#B45309]" strokeWidth={1.5} />
            </div>
            <p className="mt-2 font-mono tabular-nums text-2xl font-semibold tracking-[-0.02em] text-[#111827]">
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
          className="text-sm font-semibold tracking-[-0.02em] text-[#111827]"
        >
          Status Operasional Toko
        </h2>

        <div className="bg-white border border-[#E5E7EB] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span
                className={`w-2.5 h-2.5 rounded-full ${
                  settings.is_open ? 'bg-[#15803D]' : 'bg-[#B91C1C]'
                }`}
              />
              <span
                className={`text-sm font-semibold tracking-[-0.02em] ${
                  settings.is_open ? 'text-[#15803D]' : 'text-[#B91C1C]'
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
                : 'bg-[#15803D] text-white hover:bg-[#166534]'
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

      {/* Shipping Fee & Admin WhatsApp Form */}
      <section aria-labelledby="store-config-heading" className="space-y-2.5">
        <h2
          id="store-config-heading"
          className="text-sm font-semibold tracking-[-0.02em] text-[#111827]"
        >
          Tarif Ongkir &amp; Kontak WhatsApp Admin
        </h2>

        <form
          onSubmit={handleSubmit}
          className="bg-white border border-[#E5E7EB] rounded-2xl p-5 space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label
                htmlFor="setting-base-fee"
                className="block text-xs font-medium text-[#111827] mb-1"
              >
                Flat Zona Dalam &le; 1 km (Rp)
              </label>
              <input
                id="setting-base-fee"
                type="number"
                min={0}
                step={500}
                value={baseFeeInput}
                onChange={(e) => setBaseFeeInput(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[#F9FAF8] border border-[#E5E7EB] text-sm font-mono tabular-nums text-[#111827] focus:outline-none focus:border-[#006041]"
              />
            </div>

            <div>
              <label
                htmlFor="setting-per-km-fee"
                className="block text-xs font-medium text-[#111827] mb-1"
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
                className="w-full h-10 px-3 rounded-lg bg-[#F9FAF8] border border-[#E5E7EB] text-sm font-mono tabular-nums text-[#111827] focus:outline-none focus:border-[#006041]"
              />
            </div>

            <div>
              <label
                htmlFor="setting-max-km"
                className="block text-xs font-medium text-[#111827] mb-1"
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
                className="w-full h-10 px-3 rounded-lg bg-[#F9FAF8] border border-[#E5E7EB] text-sm font-mono tabular-nums text-[#111827] focus:outline-none focus:border-[#006041]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="setting-wa-admin"
              className="block text-xs font-medium text-[#111827] mb-1"
            >
              Nomor WhatsApp Admin
            </label>
            <input
              id="setting-wa-admin"
              type="tel"
              value={waAdminInput}
              onChange={(e) => setWaAdminInput(e.target.value)}
              placeholder="0812xxxxxxxx atau 62812xxxxxxxx"
              className="w-full h-10 px-3 rounded-lg bg-[#F9FAF8] border border-[#E5E7EB] text-sm font-mono tabular-nums text-[#111827] focus:outline-none focus:border-[#006041]"
            />
            <p className="mt-1 text-[11px] text-[#4B5563]">
              Format otomatis dinormalisasi ke awalan 628... saat disimpan.
            </p>
          </div>

          {formError && (
            <div
              role="alert"
              className="rounded-xl bg-[#F9FAF8] border border-[#B91C1C]/35 p-3 text-xs text-[#B91C1C] flex items-start gap-2"
            >
              <AlertCircle
                className="w-4 h-4 shrink-0 mt-0.5"
                strokeWidth={1.5}
              />
              <span>{formError}</span>
            </div>
          )}

          {savedNotice && (
            <div className="rounded-xl bg-[#F9FAF8] border border-[#15803D]/35 p-3 text-xs text-[#15803D] flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" strokeWidth={1.5} />
              <span>Pengaturan toko berhasil disimpan ke Firestore.</span>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isSaving}
              className="h-11 px-5 rounded-xl bg-[#006041] text-white text-xs font-medium hover:bg-[#004B32] transition-colors inline-flex items-center gap-2 disabled:opacity-50"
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
