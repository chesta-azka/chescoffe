'use client';

import React from 'react';
import { MotionConfig } from 'framer-motion';
import { AuthProvider } from '@/context/AuthContext';
import { UserProvider } from '@/context/UserContext';
import { CartProvider } from '@/context/CartContext';
import { UIProvider } from '@/context/UIContext';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { MobileBottomBar } from '@/components/MobileBottomBar';
import { OfflineIndicator } from '@/components/PWAInstallButton';
import { DynamicToast } from '@/components/DynamicToast';

export function AppProviders({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <ErrorBoundary>
        <AuthProvider>
          <UserProvider>
            <CartProvider>
              <UIProvider>
                <OfflineIndicator />
                <DynamicToast />
                {children}
                <MobileBottomBar />
              </UIProvider>
            </CartProvider>
          </UserProvider>
        </AuthProvider>
      </ErrorBoundary>
    </MotionConfig>
  );
}
