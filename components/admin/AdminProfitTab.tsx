'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Award,
  BadgePercent,
  Clock,
  Coins,
  Download,
  ReceiptText,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  computeProfitDashboardMetrics,
  formatOrderTimestamp,
  getOrderStatusMeta,
  type AdminOrderRecord,
  type ProfitPeriod,
} from '@/lib/admin-utils';
import {
  computeBusyHoursHistogram,
  computeDailyClosingSummary,
} from '@/lib/profit-closing';
import { formatRupiah } from '@/lib/cart-utils';
import { buildProfitReportCsv } from '@/lib/csv-export';

interface AdminProfitTabProps {
  orders: AdminOrderRecord[];
}

const PERIOD_OPTIONS: Array<{ id: ProfitPeriod; label: string }> = [
  { id: 'today', label: 'Hari Ini' },
  { id: '7d', label: '7 Hari Terakhir' },
  { id: '30d', label: '30 Hari Terakhir' },
];

export function AdminProfitTab({ orders }: AdminProfitTabProps) {
  const [period, setPeriod] = useState<ProfitPeriod>('today');

  const metrics = useMemo(
    () => computeProfitDashboardMetrics(orders, period),
    [orders, period]
  );

  const dailyClosing = useMemo(
    () => computeDailyClosingSummary(orders),
    [orders]
  );

  const busyHours = useMemo(
    () => computeBusyHoursHistogram(orders),
    [orders]
  );

  const handleExportCsv = () => {
    const rows = metrics.includedOrders.map((order) => {
      const hpp =
        typeof order.totalHpp === 'number'
          ? order.totalHpp
          : Math.round(order.subtotal * 0.42);
      const diskon = Math.max(
        0,
        (order.member_discount_amount ?? 0) +
          (order.voucher_discount_amount ?? 0) +
          (order.first_buyer_promo_amount ?? 0) +
          (order.free_drink_discount_amount ?? 0) +
          (order.shipping_subsidy_amount ?? 0)
      );
      const profit =
        typeof order.estimatedProfit === 'number'
          ? order.estimatedProfit
          : order.grand_total - hpp;
      return {
        tanggal: formatOrderTimestamp(order.created_at_ms),
        orderId: order.order_code,
        namaPembeli: order.customer_name,
        totalOmzet: order.grand_total,
        totalHpp: hpp,
        ongkir: order.delivery_fee ?? 0,
        diskon,
        profitBersih: profit,
      };
    });

    const csvContent = buildProfitReportCsv(rows);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const dateSlug = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `Chescoffe-Profit-${period}-${dateSlug}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Tutup Buku Hari Ini (Daily Closing Summary Card) */}
      <section
        data-testid="daily-closing-summary-card"
        className="bg-white border border-black/5 rounded-2xl p-5 shadow-[0_4px_20px_rgba(0,61,41,0.05)] space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E5E7EB]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#E6F2EE] text-[#003D29] flex items-center justify-center">
              <Wallet className="w-4 h-4" strokeWidth={1.85} />
            </div>
            <div>
              <h2 className="text-sm font-semibold tracking-[-0.02em] text-[#0A1410]">
                Tutup Buku Hari Ini
              </h2>
              <p className="text-[11px] text-[#4B5563]">
                Rekap otomatis dari{' '}
                <strong className="font-mono tabular-nums text-[#0A1410]">
                  {dailyClosing.settledOrderCountToday}
                </strong>{' '}
                pesanan terbayar hari ini
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
          <div className="rounded-xl bg-[#F5F7F6] border border-[#E5E7EB] p-3.5 space-y-1">
            <div className="flex items-center justify-between text-[11px] font-medium text-[#4B5563]">
              <span>Total Omzet Hari Ini</span>
              <TrendingUp className="w-3.5 h-3.5 text-[#003D29]" strokeWidth={1.75} />
            </div>
            <p className="font-mono tabular-nums text-lg font-bold text-[#0A1410]">
              {formatRupiah(dailyClosing.totalOmzetToday)}
            </p>
          </div>

          <div className="rounded-xl bg-[#E6F2EE] border border-[#003D29]/20 p-3.5 space-y-1">
            <div className="flex items-center justify-between text-[11px] font-medium text-[#002B1D]">
              <span>Profit Bersih (setelah HPP)</span>
              <Wallet className="w-3.5 h-3.5 text-[#003D29]" strokeWidth={1.75} />
            </div>
            <p className="font-mono tabular-nums text-lg font-bold text-[#003D29]">
              {formatRupiah(dailyClosing.netProfitToday)}
            </p>
          </div>

          <div className="rounded-xl bg-[#F5F7F6] border border-[#E5E7EB] p-3.5 space-y-1">
            <div className="flex items-center justify-between text-[11px] font-medium text-[#4B5563]">
              <span>Total Tip Kurir</span>
              <Coins className="w-3.5 h-3.5 text-[#B45309]" strokeWidth={1.75} />
            </div>
            <p className="font-mono tabular-nums text-lg font-bold text-[#0A1410]">
              {formatRupiah(dailyClosing.totalCourierTipToday)}
            </p>
          </div>

          <div className="rounded-xl bg-[#F5F7F6] border border-[#E5E7EB] p-3.5 space-y-1">
            <div className="flex items-center justify-between text-[11px] font-medium text-[#4B5563]">
              <span>Menu Terlaris Hari Ini</span>
              <Award className="w-3.5 h-3.5 text-[#003D29]" strokeWidth={1.75} />
            </div>
            {dailyClosing.bestSellingMenuToday ? (
              <p className="text-sm font-bold text-[#0A1410] truncate">
                {dailyClosing.bestSellingMenuToday.name}{' '}
                <span className="font-mono tabular-nums text-xs font-semibold text-[#003D29]">
                  ({dailyClosing.bestSellingMenuToday.quantity}x)
                </span>
              </p>
            ) : (
              <p className="text-xs font-medium text-[#6B7280]">
                Belum ada penjualan
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Period Selector + 1-Click Export CSV */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold tracking-[-0.02em] text-[#0A1410]">
            Ringkasan Profit Bersih
          </h2>
          <p className="text-xs text-[#4B5563]">
            Kalkulasi otomatis dari pesanan terbayar/selesai berdasarkan HPP rahasia &amp; subsidi promo.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="Filter periode profit"
            className="inline-flex items-center p-1 rounded-xl bg-white border border-black/5 shadow-xs"
          >
            {PERIOD_OPTIONS.map((opt) => {
              const active = period === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setPeriod(opt.id)}
                  className={`h-8 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#003D29] text-white'
                      : 'text-[#4B5563] hover:text-[#0A1410]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={metrics.includedOrders.length === 0}
            className="h-10 px-3.5 rounded-xl bg-[#003D29] hover:bg-[#002B1D] disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" strokeWidth={2} />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* 3 Apple-Style Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Card 1: Total Omzet */}
        <div className="bg-white border border-black/5 rounded-2xl p-5 shadow-[0_4px_20px_rgba(0,61,41,0.05)] space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#4B5563]">
              Total Omzet
            </span>
            <div className="w-8 h-8 rounded-xl bg-[#F5F7F6] text-[#0A1410] flex items-center justify-center">
              <Coins className="w-4 h-4" strokeWidth={1.75} />
            </div>
          </div>
          <p className="font-mono tabular-nums text-2xl sm:text-[26px] font-bold tracking-[-0.03em] text-[#0A1410]">
            {formatRupiah(metrics.totalRevenue)}
          </p>
          <p className="text-[11px] text-[#4B5563] flex items-center gap-1.5">
            <ReceiptText className="w-3.5 h-3.5 text-[#003D29]" strokeWidth={1.5} />
            <span>
              Dari{' '}
              <strong className="font-mono tabular-nums text-[#0A1410]">
                {metrics.orderCount}
              </strong>{' '}
              pesanan terbayar / selesai
            </span>
          </p>
        </div>

        {/* Card 2: Total Modal (HPP) + Subsidi */}
        <div className="bg-white border border-black/5 rounded-2xl p-5 shadow-[0_4px_20px_rgba(0,61,41,0.05)] space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#4B5563]">
              Total Modal (HPP) + Subsidi
            </span>
            <div className="w-8 h-8 rounded-xl bg-amber-50 text-[#B45309] flex items-center justify-center">
              <BadgePercent className="w-4 h-4" strokeWidth={1.75} />
            </div>
          </div>
          <p className="font-mono tabular-nums text-2xl sm:text-[26px] font-bold tracking-[-0.03em] text-[#0A1410]">
            {formatRupiah(metrics.totalCostAndSubsidy)}
          </p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#4B5563]">
            <span>
              HPP:{' '}
              <strong className="font-mono tabular-nums text-[#0A1410]">
                {formatRupiah(metrics.totalHpp)}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Subsidi:{' '}
              <strong className="font-mono tabular-nums text-[#B45309]">
                {formatRupiah(metrics.totalSubsidy)}
              </strong>
            </span>
          </div>
        </div>

        {/* Card 3: Estimasi Profit Bersih (#003D29) */}
        <div className="bg-[#003D29] text-white border border-[#002B1D] rounded-2xl p-5 shadow-[0_8px_24px_rgba(0,61,41,0.18)] space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#E6F2EE]">
              Estimasi Profit Bersih
            </span>
            <div className="w-8 h-8 rounded-xl bg-white/15 text-white flex items-center justify-center">
              <TrendingUp className="w-4 h-4" strokeWidth={1.75} />
            </div>
          </div>
          <p className="font-mono tabular-nums text-2xl sm:text-[26px] font-bold tracking-[-0.03em] text-white">
            {formatRupiah(metrics.estimatedNetProfit)}
          </p>
          <div className="flex items-center gap-1.5 text-[11px] text-[#E6F2EE]">
            {metrics.estimatedNetProfit >= 0 ? (
              <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={2} />
            ) : (
              <ArrowDownRight className="w-3.5 h-3.5 text-amber-300" strokeWidth={2} />
            )}
            <span>
              Margin bersih{' '}
              <strong className="font-mono tabular-nums text-white">
                {metrics.marginPercent}%
              </strong>{' '}
              dari omzet periode ini
            </span>
          </div>
        </div>
      </div>

      {/* Jam Paling Ramai (Pure CSS Bar Chart from SELESAI orders) */}
      <section
        data-testid="busy-hours-chart"
        className="bg-white border border-black/5 rounded-2xl p-5 shadow-[0_4px_20px_rgba(0,61,41,0.05)] space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#003D29]" strokeWidth={1.85} />
            <div>
              <h3 className="text-sm font-semibold tracking-[-0.02em] text-[#0A1410]">
                Jam Paling Ramai
              </h3>
              <p className="text-[11px] text-[#4B5563]">
                Distribusi pesanan selesai (SELESAI) berdasarkan jam operasional
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-4 gap-3 pt-2 items-end h-36">
          {busyHours.map((bucket) => (
            <div
              key={bucket.id}
              className="flex flex-col items-center justify-end h-full gap-1.5"
            >
              <span className="font-mono tabular-nums text-[11px] font-bold text-[#0A1410]">
                {bucket.orderCount}
              </span>
              <div className="w-full max-w-[56px] flex-1 flex items-end bg-[#F5F7F6] rounded-xl p-1 overflow-hidden">
                <div
                  style={{ height: `${bucket.percentage}%` }}
                  className={`w-full rounded-lg transition-all duration-300 ${
                    bucket.orderCount > 0 ? 'bg-[#003D29]' : 'bg-transparent'
                  }`}
                />
              </div>
              <span className="font-mono tabular-nums text-[11px] font-medium text-[#4B5563]">
                {bucket.label}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Breakdown Table of Settled Orders */}
      <section className="bg-white border border-black/5 rounded-2xl shadow-[0_4px_20px_rgba(0,61,41,0.05)] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E5E7EB] flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[#0A1410]">
            Rincian Laba per Pesanan
          </h3>
          <span className="font-mono tabular-nums text-xs text-[#4B5563]">
            {metrics.includedOrders.length} transaksi
          </span>
        </div>

        {metrics.includedOrders.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#4B5563]">
            Belum ada pesanan terbayar pada periode ini.
          </div>
        ) : (
          <div className="divide-y divide-[#E5E7EB]">
            {metrics.includedOrders.slice(0, 25).map((order) => {
              const statusMeta = getOrderStatusMeta(order.status);
              const hpp =
                typeof order.totalHpp === 'number'
                  ? order.totalHpp
                  : Math.round(order.subtotal * 0.42);
              const subsidy = order.totalSubsidy ?? 0;
              const profit =
                typeof order.estimatedProfit === 'number'
                  ? order.estimatedProfit
                  : order.grand_total - hpp;

              return (
                <div
                  key={order.id}
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono tabular-nums text-xs font-bold text-[#0A1410]">
                        {order.order_code}
                      </span>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border ${statusMeta.bgClass} ${statusMeta.textClass} ${statusMeta.borderClass}`}
                      >
                        {statusMeta.label}
                      </span>
                      <span className="font-mono tabular-nums text-[11px] text-[#4B5563]">
                        {formatOrderTimestamp(order.created_at_ms)}
                      </span>
                    </div>
                    <p className="text-xs text-[#4B5563] truncate">
                      {order.customer_name} · {order.item_count} item
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 sm:gap-5 text-xs shrink-0">
                    <div>
                      <span className="text-[10px] text-[#4B5563] block">
                        Omzet
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-[#0A1410]">
                        {formatRupiah(order.grand_total)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-[#4B5563] block">
                        HPP + Subsidi
                      </span>
                      <span className="font-mono tabular-nums text-[#4B5563]">
                        {formatRupiah(hpp + subsidy)}
                      </span>
                    </div>
                    <div className="text-right min-w-[92px]">
                      <span className="text-[10px] text-[#4B5563] block">
                        Est. Profit
                      </span>
                      <span
                        className={`font-mono tabular-nums font-bold ${
                          profit >= 0 ? 'text-[#003D29]' : 'text-[#B91C1C]'
                        }`}
                      >
                        {formatRupiah(profit)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
