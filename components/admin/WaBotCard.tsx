'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Cpu,
  QrCode,
  RefreshCw,
  RotateCcw,
  Smartphone,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { adminFetch } from '@/lib/adminFetch';
import { useUI } from '@/context/UIContext';

interface WaBotStatusPayload {
  configured: boolean;
  connected: boolean;
  status: string;
  phone: string | null;
  qr: string | null;
  memoryMB: number | null;
  possibleBan: boolean;
  error?: string;
}

const INITIAL_STATE: WaBotStatusPayload = {
  configured: false,
  connected: false,
  status: 'LOADING',
  phone: null,
  qr: null,
  memoryMB: null,
  possibleBan: false,
};

export function WaBotCard() {
  const { showToast } = useUI();
  const [botState, setBotState] = useState<WaBotStatusPayload>(INITIAL_STATE);
  const [loading, setLoading] = useState(true);
  const [resetting, setResetting] = useState(false);

  const fetchStatus = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    try {
      const data = await adminFetch<WaBotStatusPayload>('/api/admin/wa', {
        method: 'GET',
      });
      setBotState(data);
    } catch (err) {
      setBotState((prev) => ({
        ...prev,
        connected: false,
        status: 'ERROR',
        error:
          err instanceof Error ? err.message : 'Gagal memuat status Bot WA.',
      }));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchStatus(true);
    const interval = setInterval(() => {
      void fetchStatus(false);
    }, 30000);
    return () => clearInterval(interval);
  }, [fetchStatus]);

  const handleResetSession = async () => {
    if (resetting) return;
    setResetting(true);
    try {
      const res = await adminFetch<{ ok?: boolean; message?: string }>(
        '/api/admin/wa',
        {
          method: 'POST',
          body: { action: 'reset' },
        }
      );
      showToast(
        res.message || 'Sesi WhatsApp berhasil direset. Memuat QR baru...',
        'success'
      );
      await fetchStatus(true);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal mereset sesi Bot WA.',
        'error'
      );
    } finally {
      setResetting(false);
    }
  };

  const isQrImage =
    typeof botState.qr === 'string' &&
    (botState.qr.startsWith('data:image/') ||
      botState.qr.startsWith('https://') ||
      botState.qr.startsWith('http://'));

  const badgeConfig = (() => {
    if (loading && botState.status === 'LOADING') {
      return {
        label: 'MEMUAT...',
        cls: 'bg-[#F5F7F6] border-[#E5E7EB] text-[#4B5563]',
      };
    }
    if (!botState.configured || botState.status === 'NOT_CONFIGURED') {
      return {
        label: 'BELUM DIKONFIGURASI',
        cls: 'bg-[#F5F7F6] border-[#E5E7EB] text-[#4B5563]',
      };
    }
    if (botState.connected) {
      return {
        label: 'CONNECTED',
        cls: 'bg-[#E6F2EE] border-[#003D29]/25 text-[#003D29]',
      };
    }
    return {
      label: botState.status || 'DISCONNECTED',
      cls: 'bg-red-50 border-[#B91C1C]/30 text-[#B91C1C]',
    };
  })();

  return (
    <section
      aria-labelledby="wa-bot-status-heading"
      data-testid="admin-wa-bot-card"
      className="bg-white/85 backdrop-blur-md border border-black/5 rounded-2xl p-4 sm:p-5 shadow-[0_4px_20px_rgba(0,61,41,0.05)] space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              botState.connected
                ? 'bg-[#E6F2EE] text-[#003D29]'
                : 'bg-[#F5F7F6] text-[#4B5563]'
            }`}
          >
            {botState.connected ? (
              <Wifi className="w-5 h-5" strokeWidth={1.75} />
            ) : (
              <WifiOff className="w-5 h-5" strokeWidth={1.75} />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="wa-bot-status-heading"
                className="text-sm font-semibold tracking-[-0.02em] text-[#0A1410]"
              >
                Bot WhatsApp COD &amp; Notif
              </h2>
              <span
                data-testid="wa-bot-status-badge"
                className={`px-2 py-0.5 rounded-md border text-[10px] font-mono font-semibold uppercase tracking-wider ${badgeConfig.cls}`}
              >
                {badgeConfig.label}
              </span>
              {typeof botState.memoryMB === 'number' && (
                <span
                  data-testid="wa-bot-ram-badge"
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F5F7F6] border border-[#E5E7EB] text-[10px] font-mono tabular-nums text-[#4B5563]"
                >
                  <Cpu className="w-3 h-3" strokeWidth={1.5} />
                  <span>RAM {botState.memoryMB} MB</span>
                </span>
              )}
            </div>

            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#4B5563]">
              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                <Smartphone className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span>
                  {botState.phone
                    ? botState.phone
                    : !botState.configured
                      ? 'Set WHATSAPP_BOT_BASE_URL di environment server'
                      : 'Nomor bot belum terhubung'}
                </span>
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void fetchStatus(true)}
            disabled={loading}
            className="h-9 px-3 rounded-xl bg-[#F5F7F6] border border-[#E5E7EB] text-xs font-medium text-[#0A1410] hover:border-[#003D29]/40 transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
              strokeWidth={1.5}
            />
            <span>Cek Status</span>
          </button>

          {botState.configured && (
            <button
              type="button"
              onClick={() => void handleResetSession()}
              disabled={resetting}
              data-testid="wa-bot-reset-btn"
              className="h-9 px-3 rounded-xl bg-white border border-[#E5E7EB] text-xs font-semibold text-[#003D29] hover:bg-[#E6F2EE] transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RotateCcw
                className={`w-3.5 h-3.5 ${resetting ? 'animate-spin' : ''}`}
                strokeWidth={1.75}
              />
              <span>{resetting ? 'Mereset...' : 'Reset Sesi'}</span>
            </button>
          )}
        </div>
      </div>

      {botState.possibleBan && (
        <div
          role="alert"
          data-testid="wa-bot-ban-alert"
          className="rounded-xl bg-red-50 border border-[#B91C1C]/35 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#B91C1C]"
        >
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            <span>Sesi WA Terputus / Kemungkinan Banned</span>
          </div>
          <button
            type="button"
            onClick={() => void handleResetSession()}
            disabled={resetting}
            className="h-8 px-3 rounded-lg bg-[#B91C1C] text-white font-semibold hover:bg-[#991B1B] transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Reset Sesi</span>
          </button>
        </div>
      )}

      {botState.error && !botState.possibleBan && (
        <p className="text-[11px] text-[#B45309] bg-amber-50 border border-[#B45309]/25 rounded-xl px-3 py-2">
          {botState.error}
        </p>
      )}

      {!botState.connected && botState.qr && (
        <div className="rounded-xl bg-[#F5F7F6] border border-[#E5E7EB] p-3.5 flex flex-col sm:flex-row items-center gap-4">
          <div className="w-36 h-36 rounded-xl bg-white border border-[#E5E7EB] flex items-center justify-center p-2 shrink-0 overflow-hidden">
            {isQrImage ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={botState.qr}
                alt="QR Code WhatsApp Bot"
                className="w-full h-full object-contain"
              />
            ) : (
              <div className="text-center space-y-1">
                <QrCode
                  className="w-7 h-7 text-[#003D29] mx-auto"
                  strokeWidth={1.5}
                />
                <p className="font-mono text-[9px] break-all line-clamp-4 text-[#0A1410]">
                  {botState.qr}
                </p>
              </div>
            )}
          </div>
          <div className="space-y-1 text-center sm:text-left">
            <p className="text-xs font-semibold text-[#0A1410]">
              Scan QR Code untuk Hubungkan Bot WhatsApp
            </p>
            <p className="text-[11px] text-[#4B5563] leading-relaxed">
              Buka WhatsApp di HP toko, pilih Perangkat Tertaut, lalu scan QR
              ini agar konfirmasi COD dan notifikasi kurir berjalan otomatis.
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
