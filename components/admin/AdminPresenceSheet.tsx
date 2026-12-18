'use client';

import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Eye, Radio, UserRound, X } from 'lucide-react';
import { formatPresencePathLabel } from '@/lib/presence';
import type { LivePresenceUser } from '@/types';

interface AdminPresenceSheetProps {
  open: boolean;
  users: LivePresenceUser[];
  onClose: () => void;
}

function formatSecondsAgo(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 15) return 'Baru saja';
  if (diffSec < 60) return `${diffSec} dtk lalu`;
  return `${Math.floor(diffSec / 60)} mnt lalu`;
}

export function AdminPresenceSheet({
  open,
  users,
  onClose,
}: AdminPresenceSheetProps) {
  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Radar User Aktif Sekarang"
        >
          <motion.button
            type="button"
            aria-label="Tutup radar user aktif"
            onClick={onClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/40 backdrop-blur-[2px] cursor-pointer"
          />

          <motion.div
            initial={{ y: 36, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 36, opacity: 0 }}
            transition={{ type: 'spring', damping: 28, stiffness: 320 }}
            className="relative z-10 w-full sm:max-w-md bg-white/95 backdrop-blur-xl border border-black/8 rounded-t-3xl sm:rounded-3xl shadow-[0_24px_60px_rgba(0,61,41,0.2)] max-h-[80vh] flex flex-col overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-black/5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#E6F2EE] text-[#003D29] flex items-center justify-center shrink-0">
                  <Radio className="w-4 h-4" strokeWidth={2} />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-bold tracking-[-0.02em] text-[#0A1410] truncate">
                    User Aktif Sekarang
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    <span className="font-mono tabular-nums font-semibold text-[#003D29]">
                      {users.length}
                    </span>{' '}
                    pengunjung sedang membuka aplikasi
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup"
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={2} />
              </button>
            </div>

            <div className="overflow-y-auto divide-y divide-black/5 px-5 py-2">
              {users.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <Eye className="w-6 h-6 text-slate-300 mx-auto" strokeWidth={1.6} />
                  <p className="text-xs font-medium text-slate-500">
                    Belum ada pembeli yang aktif di halaman saat ini.
                  </p>
                </div>
              ) : (
                users.map((visitor) => (
                  <div
                    key={visitor.sessionId}
                    className="py-3 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                          visitor.isGuest
                            ? 'bg-slate-100 text-slate-500'
                            : 'bg-[#E6F2EE] text-[#003D29]'
                        }`}
                      >
                        <UserRound className="w-4 h-4" strokeWidth={1.8} />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                          <p className="text-xs font-semibold text-[#0A1410] truncate">
                            {visitor.name}
                          </p>
                          <span
                            className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${
                              visitor.isGuest
                                ? 'bg-slate-100 text-slate-500'
                                : 'bg-[#E6F2EE] text-[#003D29]'
                            }`}
                          >
                            {visitor.isGuest ? 'Guest' : 'Member'}
                          </span>
                        </div>
                        <p className="text-[11px] font-mono text-slate-500 truncate mt-0.5">
                          {visitor.name} · {formatPresencePathLabel(visitor.currentPath)}
                        </p>
                      </div>
                    </div>
                    <span className="text-[10px] font-mono tabular-nums text-slate-400 shrink-0">
                      {formatSecondsAgo(visitor.lastActive)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
