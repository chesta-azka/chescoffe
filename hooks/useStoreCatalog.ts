'use client';

import { useEffect, useState } from 'react';
import { collection, doc, onSnapshot, orderBy, query } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { DEFAULT_PRODUCTS, DEFAULT_STORE_SETTINGS } from '@/lib/seed-data';
import { DEFAULT_ADDONS } from '@/lib/cart-utils';
import type { Product, StoreSettings } from '@/types';

export interface StoreCatalogState {
  products: Product[];
  storeSettings: StoreSettings;
  isLoading: boolean;
}

export function useStoreCatalog(): StoreCatalogState {
  const [products, setProducts] = useState<Product[]>(DEFAULT_PRODUCTS);
  const [storeSettings, setStoreSettings] = useState<StoreSettings>(
    DEFAULT_STORE_SETTINGS
  );
  const [isLoading, setIsLoading] = useState<boolean>(Boolean(db));

  useEffect(() => {
    if (!db) {
      return;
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
            return {
              id: docSnap.id,
              name: raw.name ?? 'Menu Chescoffe',
              slug: raw.slug ?? docSnap.id,
              description: raw.description ?? '',
              category: raw.category ?? 'Coffee',
              base_price: Number(raw.base_price ?? 0),
              image_url: raw.image_url ?? '/images/coffee-aren-latte.jpg',
              is_available: raw.is_available !== false,
              is_featured: Boolean(raw.is_featured),
              sort_order: Number(raw.sort_order ?? 99),
              allowed_temperatures:
                raw.allowed_temperatures && raw.allowed_temperatures.length > 0
                  ? raw.allowed_temperatures
                  : ['Ice', 'Hot'],
              allowed_sugar_levels:
                raw.allowed_sugar_levels && raw.allowed_sugar_levels.length > 0
                  ? raw.allowed_sugar_levels
                  : ['Normal', 'Less Sugar', 'No Sugar'],
              addons:
                raw.addons && raw.addons.length > 0
                  ? raw.addons
                  : DEFAULT_ADDONS,
            };
          });
          setProducts(loaded);
        } else {
          setProducts(DEFAULT_PRODUCTS);
        }
        setIsLoading(false);
      },
      () => {
        setProducts(DEFAULT_PRODUCTS);
        setIsLoading(false);
      }
    );

    return () => {
      unsubSettings();
      unsubProducts();
    };
  }, []);

  return {
    products,
    storeSettings,
    isLoading,
  };
}
