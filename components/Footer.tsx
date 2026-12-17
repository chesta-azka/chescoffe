'use client';

import React from 'react';
import Link from 'next/link';
import { Clock, MapPin, MessageCircle } from 'lucide-react';
import { useUI } from '@/context/UIContext';
import type { StoreSettings } from '@/types';

interface FooterProps {
  storeSettings: StoreSettings;
}

export function Footer({ storeSettings }: FooterProps) {
  const { openTrackModal } = useUI();
  const waNumber = (storeSettings.admin_whatsapp ?? '6281200000000').replace(
    /\D/g,
    ''
  );
  const waHref = `https://wa.me/${waNumber}?text=${encodeURIComponent(
    'Halo Chescoffe, saya ingin bertanya tentang pesanan kopi.'
  )}`;

  return (
    <footer className="mt-16 border-t border-[#E5E7EB] bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10">
          <div className="md:col-span-5 space-y-4">
            <Link
              href="/"
              className="inline-block text-base font-bold tracking-[0.14em] text-[#003D29] uppercase"
            >
              CHESCOFFE
            </Link>
            <p className="text-sm text-[#4B5563] leading-relaxed max-w-sm">
              Kedai kopi specialty lokal yang meracik setiap pesanan segar saat dipesan, dengan pengiriman langsung dari Sukamulya menuju area Cisauk dan sekitarnya.
            </p>
            <div className="space-y-2 pt-1 text-xs text-[#4B5563]">
              <div className="flex items-start gap-2.5">
                <MapPin
                  className="w-4 h-4 text-[#003D29] shrink-0 mt-0.5"
                  strokeWidth={1.5}
                />
                <span>{storeSettings.address}</span>
              </div>
              <div className="flex items-center gap-2.5">
                <Clock
                  className="w-4 h-4 text-[#003D29] shrink-0"
                  strokeWidth={1.5}
                />
                <span>
                  Setiap hari ·{' '}
                  <span className="font-mono tabular-nums font-medium text-[#0A1410]">
                    {storeSettings.open_hour}–{storeSettings.close_hour} WIB
                  </span>
                </span>
              </div>
            </div>
          </div>

          <div className="md:col-span-3 space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-[#0A1410]">
              Navigasi
            </h3>
            <ul className="space-y-2.5 text-sm text-[#4B5563]">
              <li>
                <Link
                  href="/"
                  className="hover:text-[#003D29] transition-colors"
                >
                  Beranda
                </Link>
              </li>
              <li>
                <Link
                  href="/menu"
                  className="hover:text-[#003D29] transition-colors"
                >
                  Menu Lengkap
                </Link>
              </li>
              <li>
                <button
                  type="button"
                  onClick={openTrackModal}
                  className="hover:text-[#003D29] transition-colors cursor-pointer"
                >
                  Lacak Pesanan
                </button>
              </li>
              <li>
                <Link
                  href="/login"
                  className="hover:text-[#003D29] transition-colors"
                >
                  Masuk / Member Rewards
                </Link>
              </li>
            </ul>
          </div>

          <div className="md:col-span-4 space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-[#0A1410]">
              Bantuan &amp; Pemesanan Khusus
            </h3>
            <p className="text-sm text-[#4B5563] leading-relaxed">
              Butuh kopi literan untuk acara kantor atau kendala pesanan? Hubungi barista kami langsung via WhatsApp.
            </p>
            <div className="pt-1">
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-[#E6F2EE] text-xs font-semibold text-[#003D29] hover:bg-[#D5EAE2] transition-colors"
              >
                <MessageCircle className="w-4 h-4" strokeWidth={1.5} />
                <span>Hubungi WhatsApp Chescoffe</span>
              </a>
            </div>
          </div>
        </div>

        <div className="mt-12 pt-6 border-t border-[#E5E7EB] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-[#4B5563]">
          <p>
            © {new Date().getFullYear()} Chescoffe Sukamulya. Semua hak cipta dilindungi.
          </p>
          <p className="font-mono tabular-nums text-[11px]">
            Sukamulya, Rumpin · Cisauk
          </p>
        </div>
      </div>
    </footer>
  );
}
