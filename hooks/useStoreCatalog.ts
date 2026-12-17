'use client';

import { useEffect, useState } from 'react';
import { collection, doc, onSnapshot, orderBy, query } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { DEFAULT_PRODUCTS, DEFAULT_STORE_SETTINGS } from '@/lib/seed-data';
import { DEFAULT_ADDONS } from '@/lib/cart-utils';
import { stripProductHpp } from '@/lib/product-variants';
import type { Product, StoreSettings } from '@/types';

export interface StoreCatalogState {
  products: Product[];
  storeSettings: StoreSettings;
  isLoading: boolean;
}

const FALLBACK_PUBLIC_PRODUCTS: Product[] = DEFAULT_PRODUCTS.map((p) =>
  stripProductHpp(p)
);

export function useStoreCatalog(): StoreCatalogState {
  const [products, setProducts] = useState<Product[]>(FALLBACK_PUBLIC_PRODUCTS);
  const [storeSettings, setStoreSettings] = useState<StoreSettings>(
    DEFAULT_STORE_SETTINGS
  );
  const [isLoading, setIsLoading] = useState<boolean>(Boolean(db));

  useEffect(() => {
    if (!db) {
      let cancelled = false;
      fetch('/api/menus', { cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : null))
        .then((payload: { products?: Product[] } | null) => {
          if (!cancelled && payload?.products && payload.products.length > 0) {
            setProducts(payload.products.map((p) => stripProductHpp(p)));
          }
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setIsLoading(false);
        });
      return () => {
        cancelled = true;
      };
    }

    const settingsRef = doc(db, 'store_settings', 'main');
    const unsubSettings = onSnapshot(
      settingsRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Partial<StoreSettings>;
          setStoreSettings((prev) => ({
            ...prev,
            ...data,
            id: snap.id,
          }));
        }
      },
      () => {
        // Fallback silently to DEFAULT_STORE_SETTINGS when offline/unseeded
      }
    );

    const storeSwitchRef = doc(db, 'settings', 'store');
    const unsubStoreSwitch = onSnapshot(
      storeSwitchRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as { isOpen?: unknown; is_open?: unknown };
          if (typeof data.isOpen === 'boolean') {
            setStoreSettings((prev) => ({ ...prev, is_open: data.isOpen as boolean }));
          } else if (typeof data.is_open === 'boolean') {
            setStoreSettings((prev) => ({ ...prev, is_open: data.is_open as boolean }));
          }
        }
      },
      () => {
        // Fallback silently if settings/store is unseeded
      }
    );

    const productsQuery = query(
      collection(db, 'products'),
      orderBy('sort_order', 'asc')
    );

    const unsubProducts = onSnapshot(
      productsQuery,
      (snapshot) => {
        if (!snapshot.empty) {
          const loaded: Product[] = snapshot.docs.map((docSnap) => {
            const raw = docSnap.data() as Partial<Product>;
            return stripProductHpp({
              ...raw,
              id: docSnap.id,
              addons:
                raw.addons && raw.addons.length > 0
                  ? raw.addons
                  : DEFAULT_ADDONS,
            });
          });
          setProducts(loaded);
        } else {
          setProducts(FALLBACK_PUBLIC_PRODUCTS);
        }
        setIsLoading(false);
      },
      () => {
        setProducts(FALLBACK_PUBLIC_PRODUCTS);
        setIsLoading(false);
      }
    );

    return () => {
      unsubSettings();
      unsubStoreSwitch();
      unsubProducts();
    };
  }, []);

  return {
    products,
    storeSettings,
    isLoading,
  };
}
