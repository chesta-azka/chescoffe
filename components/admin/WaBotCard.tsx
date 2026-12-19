'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  Copy,
  Cpu,
  KeyRound,
  Loader2,
  QrCode,
  RefreshCw,
  RotateCcw,
  Smartphone,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { adminFetch } from '@/lib/adminFetch';
import { useUI } from '@/context/UIContext';
import { sanitizeNumericDigits } from '@/lib/product-variants';
import {
  formatPairingCodeDisplay,
  normalizeBotPairingPhone,
} from '@/lib/wa-bot-utils';

interface WaBotStatusPayload {
  configured: boolean;
  connected: boolean;
  status: string;
  phone: string | null;
  pairingCode?: string | null;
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
  pairingCode: null,
  qr: null,
  memoryMB: null,
  possibleBan: false,
};

export function WaBotCard() {
  const { showToast } = useUI();
  const [botState, setBotState] = useState<WaBotStatusPayload>(INITIAL_STATE);
  const [loading, setLoading] = useState(true);
  const [botPhoneInput, setBotPhoneInput] = useState('');
  const [pairingCode, setPairingCode] = useState<string | null>(null);
  const [requestingPair, setRequestingPair] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const fetchStatus = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    try {
      const data = await adminFetch<WaBotStatusPayload>('/api/admin/wa', {
        method: 'GET',
      });
      setBotState(data);
      if (data.connected) {
        setPairingCode(null);
      } else if (data.pairingCode) {
        setPairingCode(data.pairingCode);
      }
      if (data.phone) {
        setBotPhoneInput((prev) => prev || sanitizeNumericDigits(data.phone || ''));
      }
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
    const bootTimer = window.setTimeout(() => {
      void fetchStatus(true);
    }, 0);
    const interval = window.setInterval(() => {
      void fetchStatus(false);
    }, 30000);
    return () => {
      window.clearTimeout(bootTimer);
      window.clearInterval(interval);
    };
  }, [fetchStatus]);

  const handleRequestPairingCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (requestingPair) return;
    setActionError(null);

    const normalized = normalizeBotPairingPhone(botPhoneInput);
    if (!normalized) {
      setActionError(
        'Masukkan Nomor WA Bot yang valid (format 628xxx atau 08xxx, 10–15 digit).'
      );
      return;
    }

    setRequestingPair(true);
    try {
      const res = await adminFetch<{
        ok?: boolean;
        pairingCode?: string;
        phone?: string;
        message?: string;
      }>('/api/admin/wa', {
        method: 'POST',
        body: { action: 'pair', phone: normalized },
      });

      if (res.pairingCode) {
        setPairingCode(res.pairingCode);
      }
      showToast(
        res.message || 'Pairing Code 8 digit berhasil dibuat.',
        'success'
      );
      await fetchStatus(false);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal meminta Pairing Code ke server Bot WA.';
      setActionError(msg);
      showToast(msg, 'error');
    } finally {
      setRequestingPair(false);
    }
  };

  const handleResetSession = async () => {
    if (resetting) return;
    setResetting(true);
    setActionError(null);
    try {
      const res = await adminFetch<{ ok?: boolean; message?: string }>(
        '/api/admin/wa',
        {
          method: 'POST',
          body: { action: 'logout' },
        }
      );
      setPairingCode(null);
      showToast(
        res.message || 'Sesi Bot WA berhasil direset. Silakan tautkan nomor baru.',
        'success'
      );
      await fetchStatus(true);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal mereset sesi Bot WA.';
      setActionError(msg);
      showToast(msg, 'error');
    } finally {
      setResetting(false);
    }
  };

  const handleCopyCode = async () => {
    const rawCode = pairingCode?.replace(/[^a-zA-Z0-9]/g, '');
    if (!rawCode || typeof navigator === 'undefined' || !navigator.clipboard) {
      return;
    }
    try {
      await navigator.clipboard.writeText(rawCode);
      setCopiedCode(true);
      showToast('Pairing Code berhasil disalin.', 'success');
      window.setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      showToast('Gagal menyalin Pairing Code.', 'error');
    }
  };

  const formattedCode = formatPairingCodeDisplay(pairingCode);
  const isQrImage =
    typeof botState.qr === 'string' &&
    (botState.qr.startsWith('data:image/') ||
      botState.qr.startsWith('https://') ||
      botState.qr.startsWith('http://'));

  const badgeConfig = (() => {
    if (loading && botState.status === 'LOADING') {
      return {
        label: 'Memuat...',
        cls: 'bg-[#F5F7F6] border-[#E5E7EB] text-[#4B5563]',
      };
    }
    if (!botState.configured || botState.status === 'NOT_CONFIGURED') {
      return {
        label: 'Belum Dikonfigurasi',
        cls: 'bg-[#F5F7F6] border-[#E5E7EB] text-[#4B5563]',
      };
    }
    if (botState.connected) {
      return {
        label: 'Terhubung',
        cls: 'bg-[#E6F2EE] border-[#003D29]/25 text-[#003D29]',
      };
    }
    return {
      label: 'Terputus',
      cls: 'bg-red-50 border-[#B91C1C]/30 text-[#B91C1C]',
    };
  })();

  return (
    <section
      aria-labelledby="wa-bot-status-heading"
      data-testid="admin-wa-bot-card"
      className="bg-white/90 backdrop-blur-md border border-black/5 rounded-[24px] p-5 sm:p-6 shadow-[0_8px_28px_rgba(0,61,41,0.06)] space-y-5"
    >
      {/* Header Status + Server RAM + Refresh */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div
            className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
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

          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="wa-bot-status-heading"
                className="text-base tracking-tight font-bold leading-tight text-[#0A1410]"
              >
                Koneksi Nomor Bot WA (Pairing Code)
              </h2>
              <span
                data-testid="wa-bot-status-badge"
                className={`px-2.5 py-0.5 rounded-full border text-[11px] font-semibold ${badgeConfig.cls}`}
              >
                {badgeConfig.label}
              </span>
              <span
                data-testid="wa-bot-ram-badge"
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#F5F7F6] border border-[#E5E7EB] text-[11px] font-mono tabular-nums text-[#4B5563]"
              >
                <Cpu className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>
                  {typeof botState.memoryMB === 'number'
                    ? `${botState.memoryMB} MB`
                    : '— MB'}
                </span>
              </span>
            </div>

            <p className="text-xs font-medium tracking-wide text-neutral-500">
              Nomor mesin pengirim pesan otomatis &amp; verifikasi COD (terpisah
              dari Nomor Admin penerima notifikasi).
            </p>

            <div className="pt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#0A1410]">
              <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                <Smartphone className="w-3.5 h-3.5 text-[#003D29]" strokeWidth={1.75} />
                <span>
                  {botState.phone
                    ? `Nomor Bot Aktif: ${botState.phone}`
                    : !botState.configured
                      ? 'Set WHATSAPP_BOT_BASE_URL di environment server'
                      : 'Belum ada nomor bot tertaut'}
                </span>
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void fetchStatus(true)}
            disabled={loading}
            data-testid="wa-bot-refresh-btn"
            className="h-10 px-3.5 rounded-xl bg-[#F5F7F6] border border-[#E5E7EB] text-xs font-semibold text-[#0A1410] hover:border-[#003D29]/40 transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
              strokeWidth={2}
            />
            <span>Refresh Status</span>
          </button>

          <button
            type="button"
            onClick={() => void handleResetSession()}
            disabled={resetting}
            data-testid="wa-bot-reset-btn"
            className="h-10 px-3.5 rounded-xl bg-white border border-[#B91C1C]/30 text-xs font-semibold text-[#B91C1C] hover:bg-red-50 transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RotateCcw
              className={`w-3.5 h-3.5 ${resetting ? 'animate-spin' : ''}`}
              strokeWidth={2}
            />
            <span>
              {resetting ? 'Mereset Sesi...' : 'Reset Sesi / Ganti Nomor Bot'}
            </span>
          </button>
        </div>
      </div>

      {/* Possible Ban Red Alert Banner */}
      {botState.possibleBan && (
        <div
          role="alert"
          data-testid="wa-bot-ban-alert"
          className="rounded-2xl bg-red-50 border border-[#B91C1C]/35 p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-[#B91C1C]"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={2} />
            <div>
              <p className="font-bold">
                Sesi Bot WA Terputus / Indikasi Banned
              </p>
              <p className="mt-0.5 text-[#991B1B]">
                Reset sesi lalu tautkan nomor bot cadangan (nokos) agar
                notifikasi order dan konfirmasi COD tetap berjalan.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleResetSession()}
            disabled={resetting}
            className="h-9 px-3.5 rounded-xl bg-[#B91C1C] text-white font-semibold hover:bg-[#991B1B] transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" strokeWidth={2} />
            <span>Reset Sesi Sekarang</span>
          </button>
        </div>
      )}

      {/* Server or Action Error */}
      {(actionError || (botState.error && !botState.possibleBan)) && (
        <div
          role="alert"
          data-testid="wa-bot-error-alert"
          className="rounded-2xl bg-amber-50 border border-[#B45309]/30 px-4 py-3 text-xs font-medium text-[#92400E] flex items-start gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={2} />
          <span>{actionError || botState.error}</span>
        </div>
      )}

      {/* Pairing Code Request Form */}
      <form
        onSubmit={handleRequestPairingCode}
        noValidate
        className="rounded-2xl bg-[#F5F7F6] border border-[#E5E7EB] p-4 sm:p-5 space-y-3.5"
      >
        <div className="flex items-center gap-2">
          <Bot className="w-4 h-4 text-[#003D29]" strokeWidth={1.75} />
          <h3 className="text-xs font-bold tracking-tight text-[#0A1410]">
            Tautkan Nomor Mesin Bot via Pairing Code
          </h3>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
          <div className="flex-1 min-w-0">
            <label
              htmlFor="wa-bot-phone-input"
              className="block text-xs font-semibold text-[#0A1410] mb-1.5"
            >
              Nomor WA Bot (Nokos / Nomor Mesin, contoh: 628xxx)
            </label>
            <input
              id="wa-bot-phone-input"
              data-testid="wa-bot-phone-input"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={botPhoneInput}
              onChange={(e) =>
                setBotPhoneInput(sanitizeNumericDigits(e.target.value))
              }
              placeholder="6281234567890"
              className="w-full h-11 px-3.5 rounded-xl bg-white border border-[#E5E7EB] text-sm font-mono tabular-nums text-[#0A1410] focus:outline-none focus:border-[#003D29]"
            />
          </div>

          <button
            type="submit"
            disabled={requestingPair}
            data-testid="wa-bot-pair-btn"
            className="h-11 px-5 rounded-xl bg-[#003D29] text-white text-xs font-semibold hover:bg-[#002B1D] transition-colors inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer disabled:opacity-50 shadow-[0_6px_18px_rgba(0,61,41,0.18)]"
          >
            {requestingPair ? (
              <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2} />
            ) : (
              <KeyRound className="w-4 h-4" strokeWidth={2} />
            )}
            <span>
              {requestingPair ? 'Meminta Kode...' : 'Minta Pairing Code'}
            </span>
          </button>
        </div>
      </form>

      {/* Large 8-Digit Pairing Code Display Box */}
      <div
        data-testid="wa-bot-pairing-code-box"
        className="rounded-2xl bg-gradient-to-br from-[#E6F2EE]/80 to-white border border-[#003D29]/20 p-5 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#003D29]" strokeWidth={1.75} />
            <span className="text-xs font-bold text-[#003D29]">
              8 Digit Pairing Code WhatsApp
            </span>
          </div>
          {formattedCode && (
            <button
              type="button"
              onClick={() => void handleCopyCode()}
              className="h-8 px-3 rounded-lg bg-white border border-[#003D29]/20 text-[11px] font-semibold text-[#003D29] hover:bg-[#E6F2EE] transition-colors inline-flex items-center gap-1.5 cursor-pointer"
            >
              {copiedCode ? (
                <Check className="w-3.5 h-3.5" strokeWidth={2} />
              ) : (
                <Copy className="w-3.5 h-3.5" strokeWidth={2} />
              )}
              <span>{copiedCode ? 'Tersalin' : 'Salin Kode'}</span>
            </button>
          )}
        </div>

        <div className="rounded-xl bg-white border border-[#003D29]/15 py-5 px-4 text-center">
          <p
            data-testid="wa-bot-pairing-code-value"
            className={`font-mono tabular-nums text-2xl sm:text-3xl font-bold tracking-[0.22em] ${
              formattedCode ? 'text-[#003D29]' : 'text-neutral-300'
            }`}
          >
            {formattedCode || '---- - ----'}
          </p>
        </div>

        <p className="text-xs font-medium text-[#4B5563] leading-relaxed">
          Cara menautkan: Buka{' '}
          <span className="font-semibold text-[#0A1410]">
            WhatsApp &gt; Perangkat Tertaut &gt; Tautkan Perangkat &gt; Tautkan
            dengan nomor telepon
          </span>
          , lalu masukkan 8 digit kode di atas.
        </p>
      </div>

      {/* Optional QR Code Fallback if server provides QR */}
      {!botState.connected && botState.qr && (
        <div className="rounded-2xl bg-[#F5F7F6] border border-[#E5E7EB] p-4 flex flex-col sm:flex-row items-center gap-4">
          <div className="w-32 h-32 rounded-xl bg-white border border-[#E5E7EB] flex items-center justify-center p-2 shrink-0 overflow-hidden">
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
                  strokeWidth={1.75}
                />
                <p className="font-mono text-[9px] break-all line-clamp-4 text-[#0A1410]">
                  {botState.qr}
                </p>
              </div>
            )}
          </div>
          <div className="space-y-1 text-center sm:text-left">
            <p className="text-xs font-semibold text-[#0A1410]">
              Alternatif: Scan QR Code
            </p>
            <p className="text-xs text-[#4B5563] leading-relaxed">
              Selain menggunakan Pairing Code 8 digit, Anda juga bisa scan QR
              dari menu Perangkat Tertaut di WhatsApp HP bot.
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
