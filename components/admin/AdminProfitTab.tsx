'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  BadgePercent,
  Coins,
  Download,
  ReceiptText,
  TrendingUp,
} from 'lucide-react';
import {
  computeProfitDashboardMetrics,
  formatOrderTimestamp,
  getOrderStatusMeta,
  type AdminOrderRecord,
  type ProfitPeriod,
} from '@/lib/admin-utils';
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
