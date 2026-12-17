'use client';

import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Download, Share, WifiOff, X } from 'lucide-react';
import { CHESCOFFE_EASE } from '@/lib/motion';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const checkStandalone = () => {
      const standalone =
        window.matchMedia('(display-mode: standalone)').matches ||
        (window.navigator as Navigator & { standalone?: boolean }).standalone ===
          true;
      setIsInstalled(standalone);
    };

    const ua = window.navigator.userAgent || '';
    const iosDevice =
      /iPad|iPhone|iPod/.test(ua) &&
      !(window as Window & { MSStream?: unknown }).MSStream;

    const initTimer = window.setTimeout(() => {
      checkStandalone();
      setIsIOS(iosDevice);
    }, 0);

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.clearTimeout(initTimer);
      window.removeEventListener(
        'beforeinstallprompt',
        handleBeforeInstallPrompt
      );
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    canPrompt: Boolean(deferredPrompt) && !isInstalled,
    canShowIOSHint: isIOS && !isInstalled && !deferredPrompt,
    isInstalled,
    install,
  };
}

interface PWAInstallButtonProps {
  variant?: 'compact' | 'full';
  onAfterClick?: () => void;
}

export function PWAInstallButton({
  variant = 'compact',
  onAfterClick,
}: PWAInstallButtonProps) {
  const { canPrompt, canShowIOSHint, isInstalled, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled || (!canPrompt && !canShowIOSHint)) {
    return null;
  }

  const handleClick = async () => {
    if (canPrompt) {
      await install();
      onAfterClick?.();
      return;
    }
    if (canShowIOSHint) {
      setShowIOSGuide(true);
    }
  };

  return (
    <>
      {variant === 'compact' ? (
        <button
          type="button"
          onClick={() => void handleClick()}
          title="Pasang aplikasi Chescoffe di layar utama"
          className="hidden lg:inline-flex items-center gap-1.5 h-10 px-3 rounded-xl bg-[#E6F2EE] text-[#003D29] hover:bg-[#D5EAE2] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
          <span>Install App</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void handleClick()}
          className="w-full px-3.5 py-2.5 rounded-xl bg-[#E6F2EE] text-[#003D29] text-sm font-semibold flex items-center gap-2.5 hover:bg-[#D5EAE2] transition-colors cursor-pointer"
        >
          <Download className="w-4 h-4" strokeWidth={1.75} />
          <span>Pasang Aplikasi Chescoffe</span>
        </button>
      )}

      <AnimatePresence>
        {showIOSGuide && (
          <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowIOSGuide(false)}
              className="fixed inset-0 bg-[#0A1410]/45 backdrop-blur-sm"
            />
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Panduan pasang aplikasi Chescoffe"
              initial={{ opacity: 0, y: 20, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.96 }}
              transition={{ duration: 0.22, ease: CHESCOFFE_EASE }}
              className="relative z-10 w-full max-w-sm rounded-3xl bg-white/95 backdrop-blur-md border border-white/70 shadow-[0_20px_50px_rgba(0,61,41,0.2)] p-5 space-y-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#003D29]">
                    Install ke Layar Utama
                  </p>
                  <h3 className="text-base font-bold text-[#0A1410] mt-0.5">
                    Pasang Chescoffe di iPhone
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Tutup panduan"
                  className="w-8 h-8 rounded-full bg-[#F5F7F6] text-[#4B5563] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" strokeWidth={1.75} />
                </button>
              </div>
              <ol className="space-y-2 text-xs text-[#4B5563] leading-relaxed">
                <li className="flex items-start gap-2">
                  <span className="font-mono tabular-nums font-bold text-[#003D29]">
                    1.
                  </span>
                  <span>
                    Ketuk ikon{' '}
                    <strong className="text-[#0A1410] inline-flex items-center gap-0.5">
                      <Share className="w-3 h-3 inline" /> Bagikan
                    </strong>{' '}
                    di bar bawah Safari.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono tabular-nums font-bold text-[#003D29]">
                    2.
                  </span>
                  <span>
                    Gulir lalu pilih{' '}
                    <strong className="text-[#0A1410]">
                      Tambah ke Layar Utama
                    </strong>
                    .
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono tabular-nums font-bold text-[#003D29]">
                    3.
                  </span>
                  <span>
                    Ketuk <strong className="text-[#0A1410]">Tambah</strong> —
                    Chescoffe siap dibuka seperti aplikasi native.
                  </span>
                </li>
              </ol>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}

export function OfflineIndicator() {
  const [isOffline, setIsOffline] = useState(false);

  useEffect(() => {
    const syncStatus = () => {
      setIsOffline(!navigator.onLine);
    };

    const timer = window.setTimeout(syncStatus, 0);
    window.addEventListener('online', syncStatus);
    window.addEventListener('offline', syncStatus);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('online', syncStatus);
      window.removeEventListener('offline', syncStatus);
    };
  }, []);

  return (
    <AnimatePresence>
      {isOffline && (
        <motion.div
          role="status"
          aria-live="polite"
          initial={{ opacity: 0, y: -16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -16 }}
          transition={{ duration: 0.2, ease: CHESCOFFE_EASE }}
          className="fixed top-3 left-1/2 -translate-x-1/2 z-[65] px-4 py-2 rounded-full bg-[#0A1410]/90 backdrop-blur-md text-white text-xs font-semibold shadow-lg flex items-center gap-2 whitespace-nowrap"
        >
          <WifiOff className="w-3.5 h-3.5 text-[#FDE68A]" strokeWidth={1.75} />
          <span>Koneksi internet terputus. Beberapa data mungkin tertunda.</span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
