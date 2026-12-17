'use client';

import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';

interface UIContextValue {
  isCartOpen: boolean;
  openCart: () => void;
  closeCart: () => void;
  isTrackModalOpen: boolean;
  openTrackModal: () => void;
  closeTrackModal: () => void;
}

const UIContext = createContext<UIContextValue | null>(null);

export function UIProvider({ children }: { children: React.ReactNode }) {
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isTrackModalOpen, setIsTrackModalOpen] = useState(false);

  const openCart = useCallback(() => {
    setIsTrackModalOpen(false);
    setIsCartOpen(true);
  }, []);

  const closeCart = useCallback(() => {
    setIsCartOpen(false);
  }, []);

  const openTrackModal = useCallback(() => {
    setIsCartOpen(false);
    setIsTrackModalOpen(true);
  }, []);

  const closeTrackModal = useCallback(() => {
    setIsTrackModalOpen(false);
  }, []);

  const value = useMemo<UIContextValue>(
    () => ({
      isCartOpen,
      openCart,
      closeCart,
      isTrackModalOpen,
      openTrackModal,
      closeTrackModal,
    }),
    [
      isCartOpen,
      openCart,
      closeCart,
      isTrackModalOpen,
      openTrackModal,
      closeTrackModal,
    ]
  );

  return <UIContext.Provider value={value}>{children}</UIContext.Provider>;
}

export function useUI(): UIContextValue {
  const ctx = useContext(UIContext);
  if (!ctx) {
    throw new Error('useUI must be used inside UIProvider');
  }
  return ctx;
}
