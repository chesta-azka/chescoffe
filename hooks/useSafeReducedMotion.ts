'use client';

import { useSyncExternalStore } from 'react';
import { useReducedMotion } from 'framer-motion';

const emptySubscribe = () => () => {};

/**
 * Hydration-safe wrapper around framer-motion's `useReducedMotion()`.
 * Uses `useSyncExternalStore` so SSR and the initial client hydration pass
 * consistently receive `false` (matching server HTML attributes),
 * then immediately reflects the OS `prefers-reduced-motion` setting after hydration.
 */
export function useSafeReducedMotion(): boolean {
  const prefersReduced = useReducedMotion();
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  return isClient ? Boolean(prefersReduced) : false;
}
