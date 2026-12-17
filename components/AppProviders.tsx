'use client';

import React from 'react';
import { MotionConfig } from 'framer-motion';
import { AuthProvider } from '@/context/AuthContext';
import { CartProvider } from '@/context/CartContext';
import { UIProvider } from '@/context/UIContext';
import { ErrorBoundary } from '@/components/ErrorBoundary';

export function AppProviders({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <ErrorBoundary>
        <AuthProvider>
          <CartProvider>
            <UIProvider>{children}</UIProvider>
          </CartProvider>
        </AuthProvider>
      </ErrorBoundary>
    </MotionConfig>
  );
}
