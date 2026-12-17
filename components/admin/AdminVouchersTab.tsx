'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Ticket,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { formatRupiah } from '@/lib/cart-utils';
import type { Voucher, VoucherType } from '@/types';

const VOUCHER_TYPE_OPTIONS: Array<{
  id: VoucherType;
  label: string;
  hint: string;
}> = [
  { id: 'FIXED', label: 'Potongan Nominal (Rp)', hint: 'Contoh: Rp 5.000' },
  { id: 'PERCENT', label: 'Diskon Persen (%)', hint: 'Wajib batas maks. Rp' },
  { id: 'FREE_ONGKIR', label: 'Subsidi Ongkir', hint: 'Wajib batas maks. Rp' },
];

function formatDateTimeShort(iso: string | null): string {
  if (!iso) return 'Tanpa batas';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return 'Tanpa batas';
  return new Date(ms).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function toLocalDateInput(iso: string | null): string {
  if (!iso) return '';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function AdminVouchersTab() {
  const { getIdToken } = useAuth();

  const [vouchers, setVouchers] = useState<Voucher[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [editingCode, setEditingCode] = useState<string | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);

  const [codeInput, setCodeInput] = useState('');
  const [typeInput, setTypeInput] = useState<VoucherType>('FIXED');
  const [valueInput, setValueInput] = useState('5000');
  const [maxDiscountInput, setMaxDiscountInput] = useState('10000');
  const [minOrderInput, setMinOrderInput] = useState('35000');
  const [quotaInput, setQuotaInput] = useState('50');
  const [expiresDateInput, setExpiresDateInput] = useState('');
  const [isActiveInput, setIsActiveInput] = useState(true);

  const [isSaving, setIsSaving] = useState(false);
  const [togglingCode, setTogglingCode] = useState<string | null>(null);
  const [confirmDeleteCode, setConfirmDeleteCode] = useState<string | null>(null);
  const [deletingCode, setDeletingCode] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(0);

  const fetchVouchersList = useCallback(async () => {
    let token = await getIdToken();
    if (!token) token = await getIdToken(true);
    if (!token) {
      throw new Error('Sesi admin tidak valid. Silakan masuk ulang.');
    }

    const res = await fetch('/api/admin/vouchers', {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    const data = (await res.json().catch(() => ({}))) as {
      vouchers?: Voucher[];
      error?: string;
    };
    if (!res.ok) {
      throw new Error(data.error || 'Gagal memuat daftar voucher.');
    }
    return Array.isArray(data.vouchers) ? data.vouchers : [];
  }, [getIdToken]);

  const reloadVouchers = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const list = await fetchVouchersList();
      setVouchers(list);
      setNowMs(Date.now());
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal memuat daftar voucher.'
      );
    } finally {
      setLoading(false);
    }
  }, [fetchVouchersList]);

  useEffect(() => {
    let cancelled = false;
    fetchVouchersList()
      .then((list) => {
        if (cancelled) return;
        setVouchers(list);
        setNowMs(Date.now());
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMsg(
          err instanceof Error ? err.message : 'Gagal memuat daftar voucher.'
        );
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [fetchVouchersList]);

  const openCreateForm = () => {
    setEditingCode(null);
    setCodeInput('');
    setTypeInput('FIXED');
    setValueInput('5000');
    setMaxDiscountInput('10000');
    setMinOrderInput('35000');
    setQuotaInput('50');
    setExpiresDateInput('');
    setIsActiveInput(true);
    setErrorMsg(null);
    setIsFormOpen(true);
  };

  const openEditForm = (v: Voucher) => {
    setEditingCode(v.code);
    setCodeInput(v.code);
    setTypeInput(v.type);
    setValueInput(String(v.value));
    setMaxDiscountInput(
      typeof v.maxDiscount === 'number' ? String(v.maxDiscount) : '10000'
    );
    setMinOrderInput(String(v.minOrder));
    setQuotaInput(String(v.quota));
    setExpiresDateInput(toLocalDateInput(v.expiresAt));
    setIsActiveInput(v.isActive);
    setErrorMsg(null);
    setIsFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    let token = await getIdToken();
    if (!token) token = await getIdToken(true);
    if (!token) {
      setErrorMsg('Sesi admin kedaluwarsa. Silakan muat ulang halaman.');
      return;
    }

    const payload: Record<string, unknown> = {
      code: codeInput.trim().toUpperCase(),
      type: typeInput,
      value: typeInput === 'FREE_ONGKIR' ? 0 : Number(valueInput),
      maxDiscount:
        typeInput === 'PERCENT' || typeInput === 'FREE_ONGKIR'
          ? Number(maxDiscountInput)
          : null,
      minOrder: Number(minOrderInput || 0),
      quota: Number(quotaInput || 1),
      expiresAt: expiresDateInput
        ? new Date(`${expiresDateInput}T23:59:59+07:00`).toISOString()
        : null,
      isActive: isActiveInput,
    };

    setIsSaving(true);
    try {
      const res = await fetch('/api/admin/vouchers', {
        method: editingCode ? 'PATCH' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as {
        voucher?: Voucher;
        error?: string;
      };
      if (!res.ok) {
        setErrorMsg(data.error || 'Gagal menyimpan voucher.');
        return;
      }

      setSuccessMsg(
        editingCode
          ? `Voucher ${editingCode} berhasil diperbarui.`
          : `Voucher ${data.voucher?.code ?? payload.code} berhasil dibuat.`
      );
      setIsFormOpen(false);
      await reloadVouchers();
    } catch {
      setErrorMsg('Koneksi terputus saat menyimpan voucher.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleActive = async (voucher: Voucher) => {
    setTogglingCode(voucher.code);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      let token = await getIdToken();
      if (!token) token = await getIdToken(true);
      if (!token) {
        setErrorMsg('Sesi admin tidak valid.');
        return;
      }

      const res = await fetch('/api/admin/vouchers', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          code: voucher.code,
          isActive: !voucher.isActive,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setErrorMsg(data.error || 'Gagal mengubah status voucher.');
        return;
      }

      setVouchers((prev) =>
        prev.map((v) =>
          v.code === voucher.code ? { ...v, isActive: !v.isActive } : v
        )
      );
    } catch {
      setErrorMsg('Gagal menghubungi server.');
    } finally {
      setTogglingCode(null);
    }
  };

  const handleDelete = async (code: string) => {
    setDeletingCode(code);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      let token = await getIdToken();
      if (!token) token = await getIdToken(true);
      if (!token) {
        setErrorMsg('Sesi admin tidak valid.');
        return;
      }

      const res = await fetch(
        `/api/admin/vouchers?code=${encodeURIComponent(code)}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setErrorMsg(data.error || 'Gagal menghapus voucher.');
        return;
      }

      setVouchers((prev) => prev.filter((v) => v.code !== code));
      setConfirmDeleteCode(null);
      setSuccessMsg(`Voucher ${code} dihapus.`);
    } catch {
      setErrorMsg('Koneksi terputus saat menghapus voucher.');
    } finally {
      setDeletingCode(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold tracking-[-0.02em] text-[#0A1410]">
            Voucher Anti-Boncos ({vouchers.length})
          </h2>
          <p className="text-xs text-[#4B5563] mt-0.5">
            Atur potongan nominal, persen dengan batas maksimal, atau subsidi ongkir dengan kuota ketat.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void reloadVouchers()}
            disabled={loading}
            className="h-10 px-3 rounded-xl bg-white border border-[#E5E7EB] text-xs font-medium text-[#0A1410] hover:border-[#003D29]/40 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
              strokeWidth={1.5}
            />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={openCreateForm}
            className="h-10 px-4 rounded-xl bg-[#003D29] text-white text-xs font-medium hover:bg-[#002B1D] transition-colors inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" strokeWidth={1.5} />
            <span>Buat Voucher</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl bg-[#FEF2F2] border border-[#B91C1C]/30 px-4 py-3 text-xs text-[#B91C1C] flex items-start gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.5} />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="rounded-xl bg-[#E6F2EE] border border-[#003D29]/25 px-4 py-3 text-xs text-[#003D29] flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" strokeWidth={1.5} />
            {successMsg}
          </span>
          <button
            type="button"
            onClick={() => setSuccessMsg(null)}
            aria-label="Tutup pesan"
          >
            <X className="w-3.5 h-3.5" strokeWidth={1.5} />
          </button>
        </div>
      )}

      {isFormOpen && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-[#003D29]/25 rounded-2xl p-5 space-y-4 shadow-[0_4px_20px_rgba(0,61,41,0.06)]"
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E5E7EB]">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#003D29]" strokeWidth={1.5} />
              <h3 className="text-sm font-semibold text-[#0A1410]">
                {editingCode ? `Edit Voucher ${editingCode}` : 'Buat Voucher Baru'}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setIsFormOpen(false)}
              className="w-8 h-8 rounded-lg bg-[#F5F7F6] border border-[#E5E7EB] flex items-center justify-center text-[#4B5563]"
            >
              <X className="w-4 h-4" strokeWidth={1.5} />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            <div>
              <label
                htmlFor="voucher-code"
                className="block text-xs font-medium text-[#0A1410] mb-1"
              >
                Kode Voucher *
              </label>
              <input
                id="voucher-code"
                type="text"
                required
                disabled={Boolean(editingCode)}
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                placeholder="NGOPIHEMAT"
                className="w-full h-10 px-3 rounded-lg bg-[#F5F7F6] border border-[#E5E7EB] text-sm font-mono uppercase text-[#0A1410] focus:outline-none focus:border-[#003D29] disabled:opacity-60"
              />
            </div>

            <div>
              <label
                htmlFor="voucher-type"
                className="block text-xs font-medium text-[#0A1410] mb-1"
              >
                Tipe Diskon *
              </label>
              <select
                id="voucher-type"
                value={typeInput}
                onChange={(e) => {
                  const next = e.target.value as VoucherType;
                  setTypeInput(next);
                  if (next === 'PERCENT') {
                    setValueInput('15');
                    setMaxDiscountInput('10000');
                  } else if (next === 'FREE_ONGKIR') {
                    setValueInput('0');
                    setMaxDiscountInput('10000');
                  } else {
                    setValueInput('5000');
                  }
                }}
                className="w-full h-10 px-3 rounded-lg bg-[#F5F7F6] border border-[#E5E7EB] text-sm text-[#0A1410] focus:outline-none focus:border-[#003D29]"
              >
                {VOUCHER_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {typeInput !== 'FREE_ONGKIR' && (
              <div>
                <label
                  htmlFor="voucher-value"
                  className="block text-xs font-medium text-[#0A1410] mb-1"
                >
                  {typeInput === 'PERCENT'
                    ? 'Nilai Diskon (%) *'
                    : 'Nominal Potongan (Rp) *'}
                </label>
                <input
                  id="voucher-value"
                  type="number"
                  required
                  min={typeInput === 'PERCENT' ? 1 : 1000}
                  max={typeInput === 'PERCENT' ? 100 : 500000}
                  step={typeInput === 'PERCENT' ? 1 : 500}
                  value={valueInput}
                  onChange={(e) => setValueInput(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[#F5F7F6] border border-[#E5E7EB] text-sm font-mono tabular-nums text-[#0A1410] focus:outline-none focus:border-[#003D29]"
                />
              </div>
            )}

            {(typeInput === 'PERCENT' || typeInput === 'FREE_ONGKIR') && (
              <div>
                <label
                  htmlFor="voucher-max-discount"
                  className="block text-xs font-medium text-[#0A1410] mb-1"
                >
                  Batas Maks. Diskon (Rp) *
                </label>
                <input
                  id="voucher-max-discount"
                  type="number"
                  required
                  min={1000}
                  max={500000}
                  step={500}
                  value={maxDiscountInput}
                  onChange={(e) => setMaxDiscountInput(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[#F5F7F6] border border-[#E5E7EB] text-sm font-mono tabular-nums text-[#0A1410] focus:outline-none focus:border-[#003D29]"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="voucher-min-order"
                className="block text-xs font-medium text-[#0A1410] mb-1"
              >
                Min. Belanja (Rp)
              </label>
              <input
                id="voucher-min-order"
                type="number"
                min={0}
                step={1000}
                value={minOrderInput}
                onChange={(e) => setMinOrderInput(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[#F5F7F6] border border-[#E5E7EB] text-sm font-mono tabular-nums text-[#0A1410] focus:outline-none focus:border-[#003D29]"
              />
            </div>

            <div>
              <label
                htmlFor="voucher-quota"
                className="block text-xs font-medium text-[#0A1410] mb-1"
              >
                Kuota Pemakaian *
              </label>
              <input
                id="voucher-quota"
                type="number"
                required
                min={1}
                step={1}
                value={quotaInput}
                onChange={(e) => setQuotaInput(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[#F5F7F6] border border-[#E5E7EB] text-sm font-mono tabular-nums text-[#0A1410] focus:outline-none focus:border-[#003D29]"
              />
            </div>

            <div>
              <label
                htmlFor="voucher-expires"
                className="block text-xs font-medium text-[#0A1410] mb-1"
              >
                Berlaku Hingga (Opsional)
              </label>
              <input
                id="voucher-expires"
                type="date"
                value={expiresDateInput}
                onChange={(e) => setExpiresDateInput(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[#F5F7F6] border border-[#E5E7EB] text-sm text-[#0A1410] focus:outline-none focus:border-[#003D29]"
              />
            </div>

            <div className="flex items-center justify-between bg-[#F5F7F6] border border-[#E5E7EB] rounded-lg px-3 h-10 sm:mt-5">
              <span className="text-xs font-medium text-[#0A1410]">
                {isActiveInput ? 'Voucher Aktif' : 'Nonaktif'}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={isActiveInput}
                onClick={() => setIsActiveInput((prev) => !prev)}
                className={`relative w-10 h-6 rounded-full transition-colors ${
                  isActiveInput ? 'bg-[#003D29]' : 'bg-[#D4D4CE]'
                }`}
              >
                <span
                  className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                    isActiveInput ? 'translate-x-5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setIsFormOpen(false)}
              className="h-10 px-4 rounded-xl bg-white border border-[#E5E7EB] text-xs font-medium text-[#4B5563]"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="h-10 px-5 rounded-xl bg-[#003D29] text-white text-xs font-semibold hover:bg-[#002B1D] transition-colors inline-flex items-center gap-2 disabled:opacity-50"
            >
              {isSaving && (
                <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.5} />
              )}
              <span>{editingCode ? 'Simpan Perubahan' : 'Simpan Voucher'}</span>
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="bg-white border border-black/5 rounded-2xl p-8 text-center text-xs text-[#4B5563]">
          <Loader2 className="w-5 h-5 animate-spin text-[#003D29] mx-auto mb-2" />
          Memuat daftar voucher...
        </div>
      ) : vouchers.length === 0 ? (
        <div className="bg-white border border-black/5 rounded-2xl p-10 text-center space-y-2.5 shadow-[0_4px_20px_rgba(0,61,41,0.05)]">
          <div className="w-11 h-11 rounded-xl bg-[#E6F2EE] text-[#003D29] flex items-center justify-center mx-auto">
            <Ticket className="w-5 h-5" strokeWidth={1.5} />
          </div>
          <p className="text-sm font-semibold text-[#0A1410]">
            Belum ada voucher promo
          </p>
          <p className="text-xs text-[#4B5563] max-w-sm mx-auto">
            Buat voucher diskon nominal, persen dengan batas cap, atau subsidi ongkir agar promo tetap aman dari boncos.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {vouchers.map((v) => {
            const isExpired =
              nowMs > 0 && v.expiresAt !== null && Date.parse(v.expiresAt) < nowMs;
            const isExhausted = v.usedCount >= v.quota;
            const remaining = Math.max(0, v.quota - v.usedCount);

            return (
              <div
                key={v.code}
                className="bg-white border border-black/5 rounded-2xl p-4 sm:p-5 space-y-3 shadow-[0_4px_20px_rgba(0,61,41,0.05)]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-sm font-bold tracking-wider text-[#0A1410] px-2.5 py-0.5 rounded-lg bg-[#E6F2EE] border border-[#003D29]/20">
                        {v.code}
                      </span>
                      <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-md bg-[#F5F7F6] border border-[#E5E7EB] text-[#4B5563]">
                        {v.type === 'FIXED'
                          ? 'Nominal'
                          : v.type === 'PERCENT'
                            ? 'Persen'
                            : 'Subsidi Ongkir'}
                      </span>
                      {isExpired && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-red-50 border border-[#B91C1C]/25 text-[#B91C1C]">
                          Kedaluwarsa
                        </span>
                      )}
                      {isExhausted && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-amber-50 border border-amber-600/30 text-[#B45309]">
                          Kuota Habis
                        </span>
                      )}
                    </div>

                    <p className="mt-2 font-mono tabular-nums text-sm font-semibold text-[#003D29]">
                      {v.type === 'FIXED'
                        ? `Potongan ${formatRupiah(v.value)}`
                        : v.type === 'PERCENT'
                          ? `Diskon ${v.value}% · Maks. ${formatRupiah(v.maxDiscount ?? 0)}`
                          : `Subsidi Ongkir · Maks. ${formatRupiah(v.maxDiscount ?? 0)}`}
                    </p>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={v.isActive}
                    disabled={togglingCode === v.code}
                    onClick={() => void handleToggleActive(v)}
                    className={`relative w-10 h-6 rounded-full transition-colors shrink-0 disabled:opacity-50 ${
                      v.isActive ? 'bg-[#003D29]' : 'bg-[#D4D4CE]'
                    }`}
                  >
                    <span
                      className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                        v.isActive ? 'translate-x-5' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2 text-[11px] bg-[#F5F7F6] border border-[#E5E7EB] rounded-xl p-2.5">
                  <div>
                    <p className="text-[#4B5563]">Min. Belanja</p>
                    <p className="font-mono tabular-nums font-semibold text-[#0A1410]">
                      {formatRupiah(v.minOrder)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#4B5563]">Terpakai</p>
                    <p className="font-mono tabular-nums font-semibold text-[#0A1410]">
                      {v.usedCount}/{v.quota}{' '}
                      <span className="text-[#4B5563] font-normal">
                        ({remaining} sisa)
                      </span>
                    </p>
                  </div>
                  <div>
                    <p className="text-[#4B5563]">Berlaku s/d</p>
                    <p className="font-mono tabular-nums font-semibold text-[#0A1410]">
                      {formatDateTimeShort(v.expiresAt)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-1.5 pt-1">
                  {confirmDeleteCode === v.code ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteCode(null)}
                        className="h-8 px-2.5 rounded-lg bg-[#F5F7F6] border border-[#E5E7EB] text-[11px] font-medium text-[#4B5563]"
                      >
                        Batal
                      </button>
                      <button
                        type="button"
                        disabled={deletingCode === v.code}
                        onClick={() => void handleDelete(v.code)}
                        className="h-8 px-2.5 rounded-lg bg-[#B91C1C] text-white text-[11px] font-medium inline-flex items-center gap-1 disabled:opacity-50"
                      >
                        {deletingCode === v.code && (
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
                        onClick={() => openEditForm(v)}
                        className="h-8 px-3 rounded-lg bg-[#F5F7F6] border border-[#E5E7EB] text-xs font-medium text-[#0A1410] hover:border-[#003D29]/40 transition-colors inline-flex items-center gap-1.5"
                      >
                        <Pencil className="w-3.5 h-3.5" strokeWidth={1.5} />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteCode(v.code)}
                        aria-label={`Hapus voucher ${v.code}`}
                        className="w-8 h-8 rounded-lg bg-[#F5F7F6] border border-[#E5E7EB] text-[#4B5563] hover:text-[#B91C1C] hover:border-[#B91C1C]/40 transition-colors flex items-center justify-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
