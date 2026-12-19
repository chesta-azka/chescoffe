'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Award,
  CheckCircle2,
  Loader2,
  MessageCircle,
  Minus,
  Plus,
  RefreshCw,
  Search,
  ShieldBan,
  ShieldCheck,
  Star,
  UserRound,
  X,
} from 'lucide-react';
import { adminFetch } from '@/lib/adminFetch';
import { formatRupiah } from '@/lib/cart-utils';
import { normalizeIndonesianPhone } from '@/lib/shipping';
import {
  buildDiceBearAvatarUrl,
  generateForestGreenSvgAvatar,
} from '@/lib/avatar';
import { optimizeCloudinaryUrl } from '@/lib/imageToWebp';
import { getOrderStatusMeta } from '@/lib/admin-utils';
import type { AdminCustomerRecord } from '@/types';

type CustomerFilter = 'ALL' | 'ONLINE' | 'VIP' | 'BLACKLIST';

const FILTER_TABS: Array<{ id: CustomerFilter; label: string }> = [
  { id: 'ALL', label: 'Semua' },
  { id: 'ONLINE', label: 'Online' },
  { id: 'VIP', label: 'VIP (> Rp 100k)' },
  { id: 'BLACKLIST', label: 'Blacklist COD' },
];

interface AdminCustomersTabProps {
  onlineUids: Set<string>;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

function formatLastSeen(lastSeenMs: number | null, isOnline: boolean): string {
  if (isOnline) return 'Online sekarang';
  if (!lastSeenMs) return 'Belum tercatat';
  const diffMin = Math.max(1, Math.floor((Date.now() - lastSeenMs) / 60_000));
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} jam lalu`;
  const d = new Date(lastSeenMs);
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
}

function buildFollowUpWaHref(customer: AdminCustomerRecord): string | null {
  const digits = normalizeIndonesianPhone(customer.phone);
  if (!digits) return null;
  const firstName = customer.displayName.split(/\s+/)[0] || 'Kak';
  const text = `Halo Kak ${firstName}, terima kasih sudah ngopi bareng Chescoffe! Saat ini Kakak punya ${customer.stamps}/10 stempel loyalty. Ada menu favorit yang ingin dipesan hari ini?`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

export function AdminCustomersTab({
  onlineUids,
  onNotify,
}: AdminCustomersTabProps) {
  const [customers, setCustomers] = useState<AdminCustomerRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<CustomerFilter>('ALL');
  const [queryText, setQueryText] = useState('');
  const [selectedUid, setSelectedUid] = useState<string | null>(null);

  // Stamp adjustment form state
  const [stampDelta, setStampDelta] = useState<number>(1);
  const [stampReason, setStampReason] = useState('');
  const [submittingStamp, setSubmittingStamp] = useState(false);
  const [togglingBlacklist, setTogglingBlacklist] = useState(false);

  const loadCustomers = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      const data = await adminFetch<{ customers?: AdminCustomerRecord[] }>(
        '/api/admin/customers'
      );
      setCustomers(Array.isArray(data.customers) ? data.customers : []);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Gagal memuat pelanggan CRM.',
        'error'
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [onNotify]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void loadCustomers(false);
    }, 0);
    return () => window.clearTimeout(t);
  }, [loadCustomers]);

  const filteredCustomers = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return customers.filter((c) => {
      const isOnline = onlineUids.has(c.uid);
      if (filter === 'ONLINE' && !isOnline) return false;
      if (filter === 'VIP' && c.totalSpent <= 100_000) return false;
      if (filter === 'BLACKLIST' && !c.isBlacklisted) return false;
      if (!q) return true;
      return (
        c.displayName.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q)
      );
    });
  }, [customers, filter, onlineUids, queryText]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.uid === selectedUid) ?? null,
    [customers, selectedUid]
  );

  const handleAdjustStamps = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomer || submittingStamp) return;
    if (stampReason.trim().length < 3) {
      onNotify('Isi catatan alasan minimal 3 karakter.', 'error');
      return;
    }

    setSubmittingStamp(true);
    try {
      const data = await adminFetch<{
        stamps?: number;
        freeDrinksAvailable?: number;
        stampHistory?: AdminCustomerRecord['stampHistory'];
      }>('/api/admin/customers/stamps', {
        method: 'POST',
        body: {
          uid: selectedCustomer.uid,
          delta: stampDelta,
          reason: stampReason.trim(),
        },
      });

      setCustomers((prev) =>
        prev.map((c) =>
          c.uid === selectedCustomer.uid
            ? {
                ...c,
                stamps: data.stamps ?? c.stamps,
                freeDrinksAvailable:
                  data.freeDrinksAvailable ?? c.freeDrinksAvailable,
                stampHistory: data.stampHistory ?? c.stampHistory,
              }
            : c
        )
      );
      setStampReason('');
      setStampDelta(1);
      onNotify(
        `Stempel ${selectedCustomer.displayName} diperbarui (${stampDelta > 0 ? `+${stampDelta}` : stampDelta}).`,
        'success'
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Gagal mengubah stempel.',
        'error'
      );
    } finally {
      setSubmittingStamp(false);
    }
  };

  const handleToggleBlacklist = async (customer: AdminCustomerRecord) => {
    if (togglingBlacklist) return;
    setTogglingBlacklist(true);
    try {
      if (customer.isBlacklisted) {
        const params = new URLSearchParams();
        if (customer.phone) params.set('phone', customer.phone);
        params.set('userId', customer.uid);
        await adminFetch(`/api/admin/blacklist?${params.toString()}`, {
          method: 'DELETE',
        });
        setCustomers((prev) =>
          prev.map((c) =>
            c.uid === customer.uid ? { ...c, isBlacklisted: false } : c
          )
        );
        onNotify(`${customer.displayName} dihapus dari Blacklist COD.`, 'success');
      } else {
        await adminFetch('/api/admin/blacklist', {
          method: 'POST',
          body: {
            phone: customer.phone || undefined,
            userId: customer.uid,
            reason: 'Diblokir dari CRM Admin Chescoffe',
          },
        });
        setCustomers((prev) =>
          prev.map((c) =>
            c.uid === customer.uid ? { ...c, isBlacklisted: true } : c
          )
        );
        onNotify(`${customer.displayName} masuk daftar Blacklist COD.`, 'info');
      }
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Gagal mengubah status Blacklist COD.',
        'error'
      );
    } finally {
      setTogglingBlacklist(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Filter Bar + Search + Refresh */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
          {FILTER_TABS.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`h-9 px-3 rounded-xl border text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#003D29] text-white border-[#003D29]'
                    : 'bg-white text-slate-600 border-black/8 hover:text-[#0A1410]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-56">
            <Search
              className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              strokeWidth={1.8}
            />
            <input
              type="search"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="Cari nama, email, WA..."
              className="w-full h-9 pl-8 pr-3 rounded-xl bg-white border border-black/8 text-xs text-[#0A1410] placeholder:text-slate-400 focus:outline-none focus:border-[#003D29]"
            />
          </div>
          <button
            type="button"
            onClick={() => void loadCustomers(true)}
            disabled={refreshing}
            className="h-9 px-3 rounded-xl bg-white border border-black/8 text-xs font-medium text-[#0A1410] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
              strokeWidth={1.75}
            />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>
      </div>

      {/* Customer List */}
      <section className="bg-white border border-black/5 rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-black/5 flex items-center justify-between">
          <span className="text-xs font-semibold text-[#0A1410]">
            Daftar Pelanggan Terdaftar
          </span>
          <span className="font-mono tabular-nums text-xs text-slate-500">
            {filteredCustomers.length} pelanggan
          </span>
        </div>

        {loading ? (
          <div aria-busy="true" aria-label="Menyiapkan daftar pelanggan" className="divide-y divide-black/5">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div key={idx} className="px-5 py-3.5 flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-full chescoffe-shimmer shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-3.5 w-40 rounded-md chescoffe-shimmer" />
                  <div className="h-3 w-56 rounded-md chescoffe-shimmer" />
                </div>
                <div className="h-6 w-20 rounded-lg chescoffe-shimmer shrink-0" />
              </div>
            ))}
          </div>
        ) : filteredCustomers.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <UserRound className="w-6 h-6 text-slate-300 mx-auto" strokeWidth={1.6} />
            <p className="text-xs text-slate-500">
              Tidak ada pelanggan yang cocok dengan filter ini.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-black/5">
            {filteredCustomers.map((c) => {
              const isOnline = onlineUids.has(c.uid);
              const avatarSrc = c.photoURL
                ? optimizeCloudinaryUrl(c.photoURL)
                : buildDiceBearAvatarUrl(c.displayName || c.email || c.uid);
              const fallbackSvg = generateForestGreenSvgAvatar(c.displayName || c.uid);

              return (
                <button
                  key={c.uid}
                  type="button"
                  onClick={() => {
                    setSelectedUid(c.uid);
                    setStampDelta(1);
                    setStampReason('');
                  }}
                  className="w-full text-left px-5 py-3.5 hover:bg-[#F5F7F6]/80 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="relative shrink-0">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={avatarSrc}
                        alt={c.displayName}
                        onError={(e) => {
                          e.currentTarget.src = fallbackSvg;
                        }}
                        className="w-10 h-10 rounded-full object-cover bg-[#E6F2EE] border border-black/5"
                      />
                      <span
                        className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full ring-2 ring-white ${
                          isOnline ? 'bg-emerald-500' : 'bg-slate-300'
                        }`}
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-semibold text-[#0A1410] truncate">
                          {c.displayName}
                        </span>
                        {c.totalSpent > 100_000 && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                            VIP
                          </span>
                        )}
                        {c.isBlacklisted && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-red-50 text-[#B91C1C] border border-red-200">
                            Blacklist COD
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 truncate">
                        {c.email || '—'} {c.phone ? `· ${c.phone}` : ''}
                      </p>
                      <p
                        className={`text-[11px] mt-0.5 ${
                          isOnline
                            ? 'text-emerald-700 font-medium'
                            : 'text-slate-400'
                        }`}
                      >
                        {formatLastSeen(c.lastSeenMs, isOnline)}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 sm:gap-6 shrink-0 pl-13 sm:pl-0">
                    <div>
                      <span className="text-[10px] text-slate-500 block">
                        Order
                      </span>
                      <span className="font-mono tabular-nums text-xs font-bold text-[#0A1410]">
                        {c.totalOrders}x
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 block">
                        Total LTV
                      </span>
                      <span className="font-mono tabular-nums text-xs font-bold text-[#003D29]">
                        {formatRupiah(c.totalSpent)}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] text-slate-500 block">
                        Stempel
                      </span>
                      <span className="font-mono tabular-nums text-xs font-bold text-[#0A1410] inline-flex items-center gap-1">
                        {c.stamps}/10
                        <Star
                          className="w-3 h-3 fill-[#003D29] text-[#003D29]"
                          strokeWidth={1.5}
                        />
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Customer Detail Drawer */}
      <AnimatePresence>
        {selectedCustomer && (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-end sm:justify-end"
            role="dialog"
            aria-modal="true"
            aria-label={`Detail pelanggan ${selectedCustomer.displayName}`}
          >
            <motion.button
              type="button"
              aria-label="Tutup detail pelanggan"
              onClick={() => setSelectedUid(null)}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/40 backdrop-blur-[2px] cursor-pointer"
            />

            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 30, stiffness: 320 }}
              className="relative z-10 w-full sm:max-w-lg h-[90vh] sm:h-full bg-white/95 backdrop-blur-xl border-l border-black/8 shadow-2xl flex flex-col overflow-hidden rounded-t-3xl sm:rounded-none"
            >
              <div className="px-5 py-4 border-b border-black/5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-[#0A1410] truncate">
                    {selectedCustomer.displayName}
                  </h3>
                  <p className="text-xs text-slate-500 truncate">
                    {selectedCustomer.email || 'Tanpa email'}{' '}
                    {selectedCustomer.phone ? `· ${selectedCustomer.phone}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedUid(null)}
                  className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" strokeWidth={2} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-6">
                <div className="grid grid-cols-3 divide-x divide-black/5 border-y border-black/5 py-3 text-center">
                  <div>
                    <p className="text-[11px] text-slate-500">Total Order</p>
                    <p className="font-mono tabular-nums text-base font-bold text-[#0A1410]">
                      {selectedCustomer.totalOrders}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500">Total Belanja</p>
                    <p className="font-mono tabular-nums text-base font-bold text-[#003D29]">
                      {formatRupiah(selectedCustomer.totalSpent)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500">Stempel / Gratis</p>
                    <p className="font-mono tabular-nums text-base font-bold text-[#0A1410]">
                      {selectedCustomer.stamps}/10 · {selectedCustomer.freeDrinksAvailable}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  {(() => {
                    const waHref = buildFollowUpWaHref(selectedCustomer);
                    return waHref ? (
                      <a
                        href={waHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-10 px-3 rounded-xl bg-[#003D29] hover:bg-[#002B1D] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <MessageCircle className="w-4 h-4" strokeWidth={1.8} />
                        <span>Follow Up WA</span>
                      </a>
                    ) : (
                      <div className="h-10 px-3 rounded-xl bg-slate-100 text-slate-400 text-xs font-medium inline-flex items-center justify-center gap-1.5">
                        <MessageCircle className="w-4 h-4" strokeWidth={1.8} />
                        <span>Nomor WA Kosong</span>
                      </div>
                    );
                  })()}

                  <button
                    type="button"
                    disabled={togglingBlacklist}
                    onClick={() => void handleToggleBlacklist(selectedCustomer)}
                    className={`h-10 px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 ${
                      selectedCustomer.isBlacklisted
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                        : 'bg-red-50 border-red-200 text-[#B91C1C] hover:bg-red-100'
                    }`}
                  >
                    {togglingBlacklist ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : selectedCustomer.isBlacklisted ? (
                      <ShieldCheck className="w-4 h-4" strokeWidth={1.8} />
                    ) : (
                      <ShieldBan className="w-4 h-4" strokeWidth={1.8} />
                    )}
                    <span>
                      {selectedCustomer.isBlacklisted
                        ? 'Buka Blacklist COD'
                        : 'Blacklist COD'}
                    </span>
                  </button>
                </div>

                <form
                  onSubmit={(e) => void handleAdjustStamps(e)}
                  className="space-y-3 border-t border-black/5 pt-4"
                >
                  <div className="flex items-center gap-1.5">
                    <Award className="w-4 h-4 text-[#003D29]" strokeWidth={1.8} />
                    <h4 className="text-xs font-bold text-[#0A1410]">
                      Tambah / Kurangi Stempel Manual
                    </h4>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setStampDelta((d) => Math.max(-10, d === 1 ? -1 : d - 1))}
                      className="w-9 h-9 rounded-xl border border-black/10 flex items-center justify-center text-[#0A1410] hover:bg-slate-50 cursor-pointer"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <span className="font-mono tabular-nums text-sm font-bold min-w-[54px] text-center text-[#003D29]">
                      {stampDelta > 0 ? `+${stampDelta}` : stampDelta}
                    </span>
                    <button
                      type="button"
                      onClick={() => setStampDelta((d) => Math.min(10, d === -1 ? 1 : d + 1))}
                      className="w-9 h-9 rounded-xl border border-black/10 flex items-center justify-center text-[#0A1410] hover:bg-slate-50 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                    <input
                      type="text"
                      required
                      maxLength={140}
                      value={stampReason}
                      onChange={(e) => setStampReason(e.target.value)}
                      placeholder="Alasan (mis: Kompensasi telat)"
                      className="flex-1 h-9 px-3 rounded-xl border border-black/10 text-xs text-[#0A1410] focus:outline-none focus:border-[#003D29]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submittingStamp || stampReason.trim().length < 3}
                    className="w-full h-10 rounded-xl bg-[#003D29] hover:bg-[#002B1D] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {submittingStamp ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4" />
                    )}
                    <span>Simpan Penyesuaian Stempel</span>
                  </button>
                </form>

                <div className="space-y-2 border-t border-black/5 pt-4">
                  <h4 className="text-xs font-bold text-[#0A1410]">
                    Mutasi Stempel ({selectedCustomer.stampHistory.length})
                  </h4>
                  {selectedCustomer.stampHistory.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      Belum ada riwayat mutasi stempel.
                    </p>
                  ) : (
                    <div className="divide-y divide-black/5">
                      {selectedCustomer.stampHistory.slice(0, 12).map((item) => (
                        <div
                          key={item.id}
                          className="py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-medium text-[#0A1410] truncate">
                              {item.reason}
                            </p>
                            <p className="text-[11px] text-slate-400">
                              {new Date(item.createdAt).toLocaleString('id-ID', {
                                day: '2-digit',
                                month: 'short',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                              {item.actor ? ` · ${item.actor}` : ''}
                            </p>
                          </div>
                          <span
                            className={`font-mono tabular-nums font-bold shrink-0 ${
                              item.delta > 0 ? 'text-[#003D29]' : 'text-[#B91C1C]'
                            }`}
                          >
                            {item.delta > 0 ? `+${item.delta}` : item.delta}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2 border-t border-black/5 pt-4">
                  <h4 className="text-xs font-bold text-[#0A1410]">
                    Riwayat Pesanan ({selectedCustomer.orders.length})
                  </h4>
                  {selectedCustomer.orders.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      Pelanggan ini belum memiliki pesanan.
                    </p>
                  ) : (
                    <div className="divide-y divide-black/5">
                      {selectedCustomer.orders.map((ord) => {
                        const meta = getOrderStatusMeta(ord.status);
                        return (
                          <div
                            key={ord.orderCode}
                            className="py-2.5 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-mono tabular-nums text-xs font-bold text-[#0A1410]">
                                  {ord.orderCode}
                                </span>
                                <span
                                  className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${meta.bgClass} ${meta.textClass} ${meta.borderClass}`}
                                >
                                  {meta.label}
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-500 truncate mt-0.5">
                                {ord.itemSummary}
                              </p>
                            </div>
                            <span className="font-mono tabular-nums text-xs font-semibold text-[#0A1410] shrink-0">
                              {formatRupiah(ord.grandTotal)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
