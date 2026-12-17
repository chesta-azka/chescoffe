'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Gift,
  LogIn,
  Navigation,
  PackageSearch,
  Tag,
  X,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useCart } from '@/context/CartContext';
import { useUI } from '@/context/UIContext';
import { useStoreCatalog } from '@/hooks/useStoreCatalog';
import { getFeaturedProducts } from '@/lib/catalog-utils';
import { STAGGER_CONTAINER_VARIANTS, STAGGER_ITEM_VARIANTS } from '@/lib/motion';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { LoyaltyCard } from '@/components/LoyaltyCard';
import { ProductCard } from '@/components/ProductCard';
import { MenuGridSkeleton } from '@/components/ProductSkeleton';
import { ProductCustomizeSheet } from '@/components/ProductCustomizeSheet';
import { CartDrawer } from '@/components/CartDrawer';
import { TrackOrderModal } from '@/components/TrackOrderModal';
import { FloatingCartBar } from '@/components/FloatingCartBar';
import { MotionButton, MotionLink } from '@/components/ui/MotionButton';
import type { Product } from '@/types';

const VALUE_PROPS = [
  {
    icon: Tag,
    title: 'Harga Outlet & Diskon Member 10%',
    description:
      'Pesan langsung dengan harga asli tanpa markup. Masuk lewat Email atau Google untuk potongan 10% otomatis di setiap transaksi.',
  },
  {
    icon: Gift,
    title: 'Kartu 10 Stempel — 2 Stempel Awal Gratis',
    description:
      'Begitu daftar akun member, 2 stempel langsung terisi gratis. Kumpulkan hingga 10 stempel untuk menukar 1 kopi pilihan tanpa biaya.',
  },
  {
    icon: Navigation,
    title: 'Ongkir Transparan & Live GPS Kurir',
    description:
      'Tarif antar dihitung presisi mengikuti rute jalan dari Sukamulya/Cisauk mulai Rp 3.000, lengkap dengan pantauan kurir langsung di peta.',
  },
];

export function LandingClient() {
  const { products, storeSettings, isLoading } = useStoreCatalog();
  const { user, authReady } = useAuth();
  const { addItem, itemCount, isHydrated } = useCart();
  const { openTrackModal } = useUI();

  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [bannerDismissed, setBannerDismissed] = useState(false);

  const featuredProducts = useMemo(
    () => getFeaturedProducts(products, 4),
    [products]
  );

  const showGuestMemberBanner = authReady && !user && !bannerDismissed;

  return (
    <div
      className={`min-h-screen flex flex-col bg-[#F9FAF8] text-[#111827] ${
        isHydrated && itemCount > 0 ? 'pb-20 md:pb-0' : ''
      }`}
    >
      <Navbar
        isOpen={storeSettings.is_open}
        openHour={storeSettings.open_hour}
        closeHour={storeSettings.close_hour}
      />

      {showGuestMemberBanner && (
        <div className="bg-[#E6F2EE] border-b border-[#006041]/15">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <Gift
                className="w-4 h-4 text-[#006041] shrink-0"
                strokeWidth={1.5}
              />
              <p className="text-xs font-medium text-[#004B32] truncate sm:whitespace-normal">
                Daftar akun member sekarang — langsung klaim{' '}
                <span className="font-semibold text-[#006041]">
                  2 Stempel Gratis
                </span>{' '}
                + diskon otomatis{' '}
                <span className="font-mono tabular-nums font-semibold text-[#006041]">
                  10%
                </span>
                .
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Link
                href="/login?tab=register"
                className="h-7 px-3 rounded-lg bg-[#006041] text-white text-[11px] font-semibold hover:bg-[#004B32] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <LogIn className="w-3 h-3" strokeWidth={1.5} />
                <span>Klaim Sekarang</span>
              </Link>
              <button
                type="button"
                onClick={() => setBannerDismissed(true)}
                aria-label="Tutup banner promo member"
                className="w-7 h-7 rounded-lg text-[#006041] hover:bg-white/70 flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" strokeWidth={1.5} />
              </button>
            </div>
          </div>
        </div>
      )}

      <main className="flex-1">
        {/* Hero Section */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-12 sm:pt-14 sm:pb-16 lg:pt-16 lg:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            <div className="lg:col-span-6 space-y-6">
              <p className="text-xs font-semibold tracking-[0.08em] text-[#006041] uppercase">
                Specialty Coffee · Sukamulya, Cisauk
              </p>

              <h1 className="text-4xl sm:text-5xl lg:text-[52px] font-semibold tracking-[-0.03em] leading-[1.08] text-[#111827] [text-wrap:balance]">
                Kopi Harian, Diracik Segar dari Sukamulya.
              </h1>

              <p className="text-base sm:text-[17px] leading-[1.65] text-[#4B5563] max-w-xl">
                Biji Arabica pilihan yang diekstrak saat kamu pesan. Atur suhu, tingkat gula, dan tambahan susu sesuai selera — diantar langsung dengan ongkir per kilometer yang transparan.
              </p>

              <div className="pt-1 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                <MotionLink
                  href="/menu"
                  className="h-12 px-6 rounded-xl bg-[#006041] text-white text-sm font-semibold hover:bg-[#004B32] transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shadow-[0_1px_2px_rgba(0,96,65,0.2)]"
                >
                  <span>Pesan Sekarang</span>
                  <ArrowRight className="w-4 h-4" strokeWidth={1.5} />
                </MotionLink>

                <MotionButton
                  type="button"
                  onClick={openTrackModal}
                  className="h-12 px-6 rounded-xl bg-white border border-[#E5E7EB] text-[#111827] text-sm font-semibold hover:border-[#006041]/50 hover:text-[#006041] transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
                >
                  <PackageSearch
                    className="w-4 h-4 text-[#006041]"
                    strokeWidth={1.5}
                  />
                  <span>Lacak Pesanan</span>
                </MotionButton>
              </div>

              <div className="pt-4 border-t border-[#E5E7EB] flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#4B5563]">
                <span>
                  Buka setiap hari{' '}
                  <span className="font-mono tabular-nums font-semibold text-[#111827]">
                    {storeSettings.open_hour}–{storeSettings.close_hour}
                  </span>
                </span>
                <span aria-hidden="true" className="text-[#D1D5DB]">
                  ·
                </span>
                <span>
                  Ongkir mulai{' '}
                  <span className="font-mono tabular-nums font-semibold text-[#111827]">
                    Rp 3.000
                  </span>
                </span>
                <span aria-hidden="true" className="text-[#D1D5DB]">
                  ·
                </span>
                <span>
                  Member hemat{' '}
                  <span className="font-mono tabular-nums font-semibold text-[#006041]">
                    10%
                  </span>{' '}
                  + 2 Stempel Gratis
                </span>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative aspect-[4/3] w-full rounded-2xl overflow-hidden border border-[#E5E7EB] bg-[#E6F2EE] shadow-[0_4px_20px_rgba(17,24,39,0.06)]">
                <Image
                  src="/images/hero-editorial-coffee.jpg"
                  alt="Es kopi susu gula aren Chescoffe disajikan segar di atas meja travertine"
                  fill
                  priority
                  sizes="(max-width: 1024px) 100vw, 50vw"
                  referrerPolicy="no-referrer"
                  className="object-cover"
                />
              </div>
            </div>
          </div>
        </section>

        {/* 10-Stamp Digital Loyalty Card Section */}
        <section
          id="loyalty-card"
          className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-14 sm:pb-20"
        >
          <LoyaltyCard />
        </section>

        {/* Featured Signature Menu Section */}
        <section className="border-t border-[#E5E7EB] bg-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8 sm:mb-10">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#006041]">
                  Pilihan Favorit Barista
                </p>
                <h2 className="mt-2 text-2xl sm:text-3xl font-semibold tracking-[-0.025em] text-[#111827]">
                  Signature Menu
                </h2>
              </div>

              <Link
                href="/menu"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#006041] hover:text-[#004B32] transition-colors whitespace-nowrap"
              >
                <span>Lihat Semua Menu</span>
                <ArrowRight className="w-4 h-4" strokeWidth={1.5} />
              </Link>
            </div>

            {isLoading && featuredProducts.length === 0 ? (
              <MenuGridSkeleton count={4} />
            ) : (
              <motion.div
                variants={STAGGER_CONTAINER_VARIANTS}
                initial="hidden"
                animate="visible"
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 lg:gap-6"
              >
                {featuredProducts.map((product) => (
                  <motion.div key={product.id} variants={STAGGER_ITEM_VARIANTS}>
                    <ProductCard
                      product={product}
                      onSelect={setSelectedProduct}
                      isStoreClosed={!storeSettings.is_open}
                    />
                  </motion.div>
                ))}
              </motion.div>
            )}
          </div>
        </section>

        {/* Value Props Section */}
        <section className="border-t border-[#E5E7EB] bg-[#F9FAF8]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20">
            <div className="max-w-2xl mb-10">
              <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#006041]">
                Pengalaman Pesan Langsung
              </p>
              <h2 className="mt-2 text-2xl sm:text-3xl font-semibold tracking-[-0.025em] text-[#111827]">
                Kenapa Pesan di Web Chescoffe
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8">
              {VALUE_PROPS.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    className="p-6 rounded-2xl bg-white border border-[#E5E7EB] shadow-[0_1px_2px_rgba(17,24,39,0.03)] flex flex-col justify-between"
                  >
                    <div>
                      <div className="w-11 h-11 rounded-xl bg-[#E6F2EE] flex items-center justify-center text-[#006041]">
                        <Icon className="w-5 h-5" strokeWidth={1.5} />
                      </div>
                      <h3 className="mt-5 text-base font-semibold tracking-[-0.02em] text-[#111827]">
                        {item.title}
                      </h3>
                      <p className="mt-2 text-sm leading-relaxed text-[#4B5563]">
                        {item.description}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      <Footer storeSettings={storeSettings} />

      <ProductCustomizeSheet
        product={selectedProduct}
        onClose={() => setSelectedProduct(null)}
        onAddToCart={addItem}
      />
      <CartDrawer />
      <TrackOrderModal />
      <FloatingCartBar />
    </div>
  );
}
