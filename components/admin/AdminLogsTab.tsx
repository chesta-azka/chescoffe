'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShoppingBag,
  Wrench,
} from 'lucide-react';
import { adminFetch } from '@/lib/adminFetch';
import type { AuditLogCategory, AuditLogEntry } from '@/types';

type LogFilter = 'ALL' | AuditLogCategory;

const LOG_FILTERS: Array<{ id: LogFilter; label: string }> = [
  { id: 'ALL', label: 'Semua' },
  { id: 'ORDER', label: 'Order' },
  { id: 'ADMIN', label: 'Admin' },
  { id: 'SECURITY', label: 'Security' },
];

interface AdminLogsTabProps {
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

function getCategoryStyle(category: AuditLogCategory) {
  if (category === 'SECURITY') {
    return {
      badge: 'bg-red-50 text-[#B91C1C] border-red-200',
      Icon: ShieldAlert,
    };
  }
  if (category === 'ORDER') {
    return {
      badge: 'bg-[#E6F2EE] text-[#003D29] border-[#003D29]/15',
      Icon: ShoppingBag,
    };
  }
  return {
    badge: 'bg-amber-50 text-amber-800 border-amber-200',
    Icon: Wrench,
  };
}

export function AdminLogsTab({ onNotify }: AdminLogsTabProps) {
  const [filter, setFilter] = useState<LogFilter>('ALL');
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [nextCursorMs, setNextCursorMs] = useState<number | null>(null);

  const fetchLogs = useCallback(
    async (opts: { category: LogFilter; beforeMs?: number | null; append?: boolean }) => {
      if (opts.append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
      }
      try {
        const params = new URLSearchParams({
          category: opts.category,
          limit: '50',
        });
        if (opts.beforeMs) {
          params.set('beforeMs', String(opts.beforeMs));
        }
        const data = await adminFetch<{
          logs?: AuditLogEntry[];
          hasMore?: boolean;
          nextCursorMs?: number | null;
        }>(`/api/admin/logs?${params.toString()}`);

        const fetched = Array.isArray(data.logs) ? data.logs : [];
        setLogs((prev) => (opts.append ? [...prev, ...fetched] : fetched));
        setHasMore(Boolean(data.hasMore));
        setNextCursorMs(data.nextCursorMs ?? null);
      } catch (err) {
        onNotify(
          err instanceof Error ? err.message : 'Gagal memuat audit logs.',
          'error'
        );
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [onNotify]
  );

  useEffect(() => {
    const t = window.setTimeout(() => {
      void fetchLogs({ category: filter, append: false });
    }, 0);
    return () => window.clearTimeout(t);
  }, [fetchLogs, filter]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {LOG_FILTERS.map((tab) => {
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

        <button
          type="button"
          onClick={() => void fetchLogs({ category: filter, append: false })}
          disabled={loading}
          className="h-9 px-3 rounded-xl bg-white border border-black/8 text-xs font-medium text-[#0A1410] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
            strokeWidth={1.75}
          />
          <span>Refresh</span>
        </button>
      </div>

      <section className="bg-white border border-black/5 rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-black/5 flex items-center justify-between">
          <span className="text-xs font-semibold text-[#0A1410]">
            System &amp; Security Audit Logs (Maks. 50 / halaman)
          </span>
          <span className="font-mono tabular-nums text-xs text-slate-500">
            {logs.length} entri
          </span>
        </div>

        {loading ? (
          <div aria-busy="true" aria-label="Menyiapkan audit logs" className="divide-y divide-black/5">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div key={idx} className="px-5 py-3.5 flex items-start gap-3">
                <div className="w-7 h-7 rounded-lg chescoffe-shimmer shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-3.5 w-48 rounded-md chescoffe-shimmer" />
                  <div className="h-3 w-72 rounded-md chescoffe-shimmer" />
                </div>
              </div>
            ))}
          </div>
        ) : logs.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <Activity className="w-6 h-6 text-slate-300 mx-auto" strokeWidth={1.6} />
            <p className="text-xs text-slate-500">
              Belum ada aktivitas tercatat untuk kategori ini.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-black/5">
            {logs.map((entry) => {
              const style = getCategoryStyle(entry.category);
              const Icon = style.Icon;
              const metaEntries = Object.entries(entry.metadata || {}).filter(
                ([, v]) => v !== undefined && v !== null && v !== ''
              );

              return (
                <div
                  key={entry.id}
                  className="px-5 py-3 flex flex-col sm:flex-row sm:items-start justify-between gap-2"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border inline-flex items-center gap-1 ${style.badge}`}
                      >
                        <Icon className="w-3 h-3" strokeWidth={1.8} />
                        {entry.category}
                      </span>
                      <span className="font-mono text-xs font-semibold text-[#0A1410]">
                        {entry.action}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">
                      Aktor:{' '}
                      <span className="font-medium text-[#0A1410]">
                        {entry.actor}
                      </span>
                    </p>
                    {metaEntries.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        {metaEntries.slice(0, 6).map(([k, v]) => (
                          <span
                            key={k}
                            className="text-[11px] font-mono text-slate-600 bg-[#F5F7F6] px-2 py-0.5 rounded"
                          >
                            {k}: {String(v)}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <span className="font-mono tabular-nums text-[11px] text-slate-400 shrink-0">
                    {new Date(entry.createdAtMs).toLocaleString('id-ID', {
                      day: '2-digit',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {hasMore && nextCursorMs && (
          <div className="p-4 border-t border-black/5 text-center">
            <button
              type="button"
              disabled={loadingMore}
              onClick={() =>
                void fetchLogs({
                  category: filter,
                  beforeMs: nextCursorMs,
                  append: true,
                })
              }
              className="h-9 px-4 rounded-xl bg-[#F5F7F6] hover:bg-[#E6F2EE] text-[#003D29] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {loadingMore && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Muat Lebih Banyak</span>
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
