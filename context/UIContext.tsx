'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

export type DynamicToastVariant = 'success' | 'error' | 'info';

export interface DynamicToastPayload {
  id: number;
  message: string;
  variant: DynamicToastVariant;
}

interface UIContextValue {
  isCartOpen: boolean;
  openCart: () => void;
  closeCart: () => void;
  isTrackModalOpen: boolean;
  openTrackModal: () => void;
  closeTrackModal: () => void;
  isCustomizeSheetOpen: boolean;
  setCustomizeSheetOpen: (open: boolean) => void;
  toast: DynamicToastPayload | null;
  showToast: (
    message: string,
    variant?: DynamicToastVariant,
    durationMs?: number
  ) => void;
  dismissToast: () => void;
}

const UIContext = createContext<UIContextValue | null>(null);

export function UIProvider({ children }: { children: React.ReactNode }) {
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isTrackModalOpen, setIsTrackModalOpen] = useState(false);
  const [isCustomizeSheetOpen, setCustomizeSheetOpen] = useState(false);
  const [toast, setToast] = useState<DynamicToastPayload | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastSeqRef = useRef(0);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(null);
  }, []);

  const showToast = useCallback(
    (
      message: string,
      variant: DynamicToastVariant = 'success',
      durationMs = 2800
    ) => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
      toastSeqRef.current += 1;
      setToast({
        id: toastSeqRef.current,
        message,
        variant,
      });
      toastTimerRef.current = setTimeout(() => {
        setToast(null);
        toastTimerRef.current = null;
      }, durationMs);
    },
    []
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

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
      isCustomizeSheetOpen,
      setCustomizeSheetOpen,
      toast,
      showToast,
      dismissToast,
    }),
    [
      isCartOpen,
      openCart,
      closeCart,
      isTrackModalOpen,
      openTrackModal,
      closeTrackModal,
      isCustomizeSheetOpen,
      toast,
      showToast,
      dismissToast,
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
