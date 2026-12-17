'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { Clock, Coffee, MapPin, Percent, Upload } from 'lucide-react';
import { db } from '@/lib/firebase/client';
import { handleFirestoreError, OperationType } from '@/lib/firebase/errors';
import { DEFAULT_PRODUCTS, DEFAULT_STORE_SETTINGS } from '@/lib/seed-data';
import { DEFAULT_ADDONS } from '@/lib/cart-utils';
import { useAuth } from '@/context/AuthContext';
import { useCart } from '@/context/CartContext';
import { StoreHeader } from '@/components/StoreHeader';
import { GuestDiscountBanner } from '@/components/GuestDiscountBanner';
import { CategoryBar, type CategoryFilter } from '@/components/CategoryBar';
import { ProductCard } from '@/components/ProductCard';
import { ProductSkeletonList } from '@/components/ProductSkeleton';
import { ProductCustomizeSheet } from '@/components/ProductCustomizeSheet';
import { FloatingCartBar } from '@/components/FloatingCartBar';
import { isClientAdminEmail } from '@/lib/auth/admin-config';
import type { Product, ProductCategory, StoreSettings } from '@/types';

function normalizeProductDoc(id: string, raw: Record<string, unknown>): Product {
  const category =
    raw.category === 'Coffee' ||
    raw.category === 'Non-Coffee' ||
    raw.category === 'Literan'
      ? (raw.category as ProductCategory)
      : 'Coffee';

  return {
    id,
    name: typeof raw.name === 'string' ? raw.name : 'Menu Chescoffe',
    slug: typeof raw.slug === 'string' ? raw.slug : id,
    description:
      typeof raw.description === 'string'
        ? raw.description
        : 'Racikan kopi lokal specialty harian Chescoffe.',
    category,
    base_price: typeof raw.base_price === 'number' ? raw.base_price : 28000,
    image_url:
      typeof raw.image_url === 'string' && raw.image_url.length > 0
        ? raw.image_url
        : '/images/coffee-aren-latte.jpg',
    is_available:
      typeof raw.is_available === 'boolean' ? raw.is_available : true,
    is_featured: Boolean(raw.is_featured),
    sort_order: typeof raw.sort_order === 'number' ? raw.sort_order : 99,
    allowed_temperatures: Array.isArray(raw.allowed_temperatures)
      ? (raw.allowed_temperatures as Product['allowed_temperatures'])
      : ['Ice', 'Hot'],
    allowed_sugar_levels: Array.isArray(raw.allowed_sugar_levels)
      ? (raw.allowed_sugar_levels as Product['allowed_sugar_levels'])
      : ['Normal', 'Less Sugar', 'No Sugar'],
    addons:
      Array.isArray(raw.addons) && raw.addons.length > 0
        ? (raw.addons as Product['addons'])
        : DEFAULT_ADDONS,
  };
}

export function StorefrontClient() {
  const { user, isMember, authError, clearAuthError } = useAuth();
  const { addItem, itemCount } = useCart();

  const [products, setProducts] = useState<Product[]>([]);
  const [storeSettings, setStoreSettings] = useState<StoreSettings>(
    DEFAULT_STORE_SETTINGS
  );
  const [isLoading, setIsLoading] = useState(true);
  const [isUsingFallbackCatalog, setIsUsingFallbackCatalog] = useState(false);
  const [isSeedingCatalog, setIsSeedingCatalog] = useState(false);
  const [activeCategory, setActiveCategory] = useState<CategoryFilter>('Semua');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);

  const fetchStorefrontSnapshot = useCallback(async () => {
    if (!db) {
      return {
        nextSettings: DEFAULT_STORE_SETTINGS,
        nextProducts: DEFAULT_PRODUCTS,
        usedFallback: true,
      };
    }

    const settingsRef = doc(db, 'store_settings', 'main');
    const productsQuery = query(
      collection(db, 'products'),
      orderBy('sort_order', 'asc'),
      limit(50)
    );

    const [settingsSnap, productsSnap] = await Promise.all([
      getDoc(settingsRef).catch((err) => {
        console.warn('Store settings read fallback:', err);
        return null;
      }),
      getDocs(productsQuery).catch((err) => {
        console.warn('Products read fallback:', err);
        return null;
      }),
    ]);

    const nextSettings: StoreSettings =
      settingsSnap && settingsSnap.exists()
        ? {
            ...DEFAULT_STORE_SETTINGS,
            ...(settingsSnap.data() as Partial<StoreSettings>),
            id: settingsSnap.id,
          }
        : DEFAULT_STORE_SETTINGS;

    const hasCloudProducts = Boolean(productsSnap && !productsSnap.empty);
    const nextProducts = hasCloudProducts
      ? productsSnap!.docs.map((docSnap) =>
          normalizeProductDoc(
            docSnap.id,
            docSnap.data() as Record<string, unknown>
          )
        )
      : DEFAULT_PRODUCTS;

    return {
      nextSettings,
      nextProducts,
      usedFallback: !hasCloudProducts,
    };
  }, []);

  useEffect(() => {
    let active = true;
    fetchStorefrontSnapshot()
      .then(({ nextSettings, nextProducts, usedFallback }) => {
        if (!active) return;
        setStoreSettings(nextSettings);
        setProducts(nextProducts);
        setIsUsingFallbackCatalog(usedFallback);
        setIsLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setStoreSettings(DEFAULT_STORE_SETTINGS);
        setProducts(DEFAULT_PRODUCTS);
        setIsUsingFallbackCatalog(true);
        setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchStorefrontSnapshot]);

  const handleSeedFirestoreCatalog = async () => {
    if (!db || !user || !isClientAdminEmail(user.email) || isSeedingCatalog)
      return;
    setIsSeedingCatalog(true);
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'store_settings', 'main'), {
        store_name: DEFAULT_STORE_SETTINGS.store_name,
        tagline: DEFAULT_STORE_SETTINGS.tagline,
        is_open: DEFAULT_STORE_SETTINGS.is_open,
        open_hour: DEFAULT_STORE_SETTINGS.open_hour,
        close_hour: DEFAULT_STORE_SETTINGS.close_hour,
        address: DEFAULT_STORE_SETTINGS.address,
        member_discount_rate: DEFAULT_STORE_SETTINGS.member_discount_rate,
        min_order_delivery: DEFAULT_STORE_SETTINGS.min_order_delivery,
        delivery_base_fee: DEFAULT_STORE_SETTINGS.delivery_base_fee,
        delivery_per_km_fee: DEFAULT_STORE_SETTINGS.delivery_per_km_fee,
        max_delivery_km: DEFAULT_STORE_SETTINGS.max_delivery_km,
        store_lat: DEFAULT_STORE_SETTINGS.store_lat,
        store_lng: DEFAULT_STORE_SETTINGS.store_lng,
        updated_at: serverTimestamp(),
      });

      for (const product of DEFAULT_PRODUCTS) {
        batch.set(doc(db, 'products', product.id), {
          name: product.name,
          slug: product.slug,
          description: product.description,
          category: product.category,
          base_price: product.base_price,
          image_url: product.image_url,
          is_available: product.is_available,
          is_featured: Boolean(product.is_featured),
          sort_order: product.sort_order,
          allowed_temperatures: product.allowed_temperatures,
          allowed_sugar_levels: product.allowed_sugar_levels,
          addons: product.addons,
          created_at: serverTimestamp(),
          updated_at: serverTimestamp(),
        });
      }

      await batch.commit();
      const refreshed = await fetchStorefrontSnapshot();
      setStoreSettings(refreshed.nextSettings);
      setProducts(refreshed.nextProducts);
      setIsUsingFallbackCatalog(refreshed.usedFallback);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'products');
    } finally {
      setIsSeedingCatalog(false);
    }
  };

  const categoryCounts = useMemo<Record<CategoryFilter, number>>(() => {
    const counts: Record<CategoryFilter, number> = {
      Semua: products.length,
      Coffee: 0,
      'Non-Coffee': 0,
      Literan: 0,
    };
    for (const product of products) {
      if (product.category in counts) {
        counts[product.category] += 1;
      }
    }
    return counts;
  }, [products]);

  const filteredProducts = useMemo(() => {
    if (activeCategory === 'Semua') return products;
    return products.filter((product) => product.category === activeCategory);
  }, [products, activeCategory]);

  const isAdmin = Boolean(
    user?.email && user.emailVerified && isClientAdminEmail(user.email)
  );

  return (
    <div className="max-w-[480px] mx-auto min-h-screen bg-[#FAF9F6] border-x border-[#E5E5E0] flex flex-col">
      <StoreHeader
        storeSettings={storeSettings}
        isLoadingSettings={isLoading}
      />

      <GuestDiscountBanner />

      {authError && (
        <div
          role="alert"
          className="px-4 py-2.5 bg-white border-b border-[#E5E5E0] flex items-center justify-between gap-2 text-xs text-[#B91C1C]"
        >
          <span>{authError}</span>
          <button
            type="button"
            onClick={clearAuthError}
            className="font-medium underline shrink-0"
          >
            Tutup
          </button>
        </div>
      )}

      <section className="px-4 pt-5 pb-4 border-b border-[#E5E5E0]">
        <h1 className="text-[22px] font-semibold tracking-[-0.025em] text-[#18181B] leading-tight">
          Seduhan Specialty Harian
        </h1>
        <p className="mt-1 text-[13px] leading-relaxed text-[#71717A]">
          {storeSettings.tagline}
        </p>

        <div className="mt-3 flex flex-col sm:flex-row sm:items-center gap-y-1.5 sm:gap-x-3 text-xs text-[#71717A]">
          <span className="inline-flex items-center gap-1.5 shrink-0">
            <Clock className="w-3.5 h-3.5 text-[#18181B]" strokeWidth={1.5} />
            <span className="font-mono tabular-nums text-[#18181B]">
              {storeSettings.open_hour}–{storeSettings.close_hour}
            </span>
          </span>
          <span aria-hidden="true" className="hidden sm:inline">
            ·
          </span>
          <span className="inline-flex items-center gap-1.5 min-w-0">
            <MapPin
              className="w-3.5 h-3.5 text-[#18181B] shrink-0"
              strokeWidth={1.5}
            />
            <span className="truncate">{storeSettings.address}</span>
          </span>
        </div>

        {isMember && (
          <div className="mt-3 pt-3 border-t border-[#E5E5E0]/80 flex items-center gap-2 text-xs text-[#B45309]">
            <Percent className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} />
            <span className="font-medium">
              Keanggotaan aktif — diskon otomatis 10% di keranjang Anda.
            </span>
          </div>
        )}

        {isAdmin && isUsingFallbackCatalog && !isLoading && (
          <div className="mt-3 pt-3 border-t border-[#E5E5E0]/80 flex items-center justify-between gap-2">
            <span className="text-xs text-[#71717A]">
              Firestore katalog belum terisi.
            </span>
            <button
              type="button"
              onClick={handleSeedFirestoreCatalog}
              disabled={isSeedingCatalog}
              className="h-8 px-3 rounded-lg bg-white border border-[#E5E5E0] text-xs font-medium text-[#18181B] hover:border-[#18181B]/40 inline-flex items-center gap-1.5 shrink-0"
            >
              <Upload className="w-3.5 h-3.5" strokeWidth={1.5} />
              {isSeedingCatalog ? 'Menyimpan...' : 'Simpan ke Firestore'}
            </button>
          </div>
        )}
      </section>

      <CategoryBar
        activeCategory={activeCategory}
        onSelectCategory={setActiveCategory}
        counts={categoryCounts}
      />

      <main
        className={`flex-1 px-4 pt-4 ${itemCount > 0 ? 'pb-28' : 'pb-10'}`}
      >
        {!storeSettings.is_open && !isLoading && (
          <div className="mb-4 bg-white border border-[#E5E5E0] rounded-2xl p-3.5 text-xs text-[#B91C1C]">
            Toko sedang tutup saat ini. Anda tetap dapat melihat katalog menu
            kami.
          </div>
        )}

        <div className="flex items-baseline justify-between mb-3">
          <h2 className="text-sm font-semibold tracking-[-0.02em] text-[#18181B]">
            {activeCategory === 'Semua' ? 'Semua Menu' : activeCategory}
          </h2>
          {!isLoading && (
            <span className="font-mono tabular-nums text-xs text-[#71717A]">
              {filteredProducts.length} menu
            </span>
          )}
        </div>

        {isLoading ? (
          <ProductSkeletonList count={4} />
        ) : filteredProducts.length === 0 ? (
          <div className="bg-white border border-[#E5E5E0] rounded-2xl p-8 text-center">
            <div className="w-11 h-11 rounded-2xl bg-[#FAF9F6] border border-[#E5E5E0] flex items-center justify-center mx-auto text-[#71717A]">
              <Coffee className="w-5 h-5" strokeWidth={1.5} />
            </div>
            <p className="mt-3 text-sm font-semibold tracking-[-0.02em] text-[#18181B]">
              Belum ada menu di kategori ini
            </p>
            <p className="mt-1 text-xs text-[#71717A]">
              Pilihan seduhan lain masih tersedia untuk dipesan hari ini.
            </p>
            {activeCategory !== 'Semua' && (
              <button
                type="button"
                onClick={() => setActiveCategory('Semua')}
                className="mt-4 h-10 px-4 rounded-xl bg-[#18181B] text-white text-xs font-medium hover:bg-[#27272A] transition-colors"
              >
                Lihat Semua Menu
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-3" data-testid="product-list">
            {filteredProducts.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                onSelect={setSelectedProduct}
                showCategoryLabel={activeCategory === 'Semua'}
                isStoreClosed={!storeSettings.is_open}
              />
            ))}
          </div>
        )}
      </main>

      <footer className="px-4 py-6 border-t border-[#E5E5E0] text-center">
        <p className="text-[11px] text-[#71717A]">
          © {new Date().getFullYear()} {storeSettings.store_name}. Roasted fresh
          locally.
        </p>
      </footer>

      <ProductCustomizeSheet
        product={selectedProduct}
        onClose={() => setSelectedProduct(null)}
        onAddToCart={addItem}
      />

      <FloatingCartBar />
    </div>
  );
}
