'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type {
  CartItem,
  IceLevelOption,
  Product,
  ProductOption,
  ProductVariant,
  ProductVariantId,
  SugarLevelOption,
  TemperatureOption,
} from '@/types';
import {
  buildCartItem,
  calculateCartPricing,
  mergeCartItem,
  updateCartItemQuantity,
  type CartPricingSummary,
} from '@/lib/cart-utils';
import { useAuth } from '@/context/AuthContext';

const CART_STORAGE_KEY = 'chescoffe_cart_v1';

export interface AddToCartPayload {
  product: Product;
  variant?: ProductVariant;
  variantId?: ProductVariantId;
  temperature: TemperatureOption;
  sugarLevel: SugarLevelOption;
  iceLevel?: IceLevelOption;
  selectedAddons: ProductOption[];
  note: string;
  quantity?: number;
}

interface CartContextValue extends CartPricingSummary {
  items: CartItem[];
  isHydrated: boolean;
  isMemberDiscountActive: boolean;
  addItem: (payload: AddToCartPayload) => void;
  updateQuantity: (cartItemId: string, nextQuantity: number) => void;
  removeItem: (cartItemId: string) => void;
  clearCart: () => void;
}

const CartContext = createContext<CartContextValue | undefined>(undefined);

function isValidStoredCartItem(candidate: unknown): candidate is CartItem {
  if (typeof candidate !== 'object' || candidate === null) return false;
  const item = candidate as Record<string, unknown>;
  return (
    typeof item.cart_item_id === 'string' &&
    typeof item.product_id === 'string' &&
    typeof item.product_name === 'string' &&
    typeof item.unit_price === 'number' &&
    typeof item.quantity === 'number' &&
    item.quantity > 0 &&
    Array.isArray(item.selected_addons)
  );
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { isMember } = useAuth();
  const [items, setItems] = useState<CartItem[]>([]);
  const [isHydrated, setIsHydrated] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      try {
        const raw = window.localStorage.getItem(CART_STORAGE_KEY);
        if (raw) {
          const parsed: unknown = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            setItems(parsed.filter(isValidStoredCartItem));
          }
        }
      } catch {
        // Ignore corrupted localStorage entries
      } finally {
        if (active) {
          setIsHydrated(true);
        }
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!isHydrated) return;
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
    } catch {
      // Ignore storage quota issues
    }
  }, [items, isHydrated]);

  const addItem = useCallback((payload: AddToCartPayload) => {
    const built = buildCartItem(payload);
    setItems((prev) => mergeCartItem(prev, built));
  }, []);

  const updateQuantity = useCallback(
    (cartItemId: string, nextQuantity: number) => {
      setItems((prev) =>
        updateCartItemQuantity(prev, cartItemId, nextQuantity)
      );
    },
    []
  );

  const removeItem = useCallback((cartItemId: string) => {
    setItems((prev) => prev.filter((item) => item.cart_item_id !== cartItemId));
  }, []);

  const clearCart = useCallback(() => {
    setItems([]);
  }, []);

  const pricing = useMemo(
    () => calculateCartPricing(items, isMember),
    [items, isMember]
  );

  const value = useMemo<CartContextValue>(
    () => ({
      items,
      isHydrated,
      isMemberDiscountActive: isMember,
      ...pricing,
      addItem,
      updateQuantity,
      removeItem,
      clearCart,
    }),
    [
      items,
      isHydrated,
      isMember,
      pricing,
      addItem,
      updateQuantity,
      removeItem,
      clearCart,
    ]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error('useCart must be used inside CartProvider');
  }
  return ctx;
}
