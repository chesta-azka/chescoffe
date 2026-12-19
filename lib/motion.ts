import type { Transition, Variants } from 'framer-motion';

/**
 * Chescoffe Apple Liquid Glass Motion System
 * - Unified spring physics: stiffness 380, damping 30, mass 0.8
 * - Subtle interactive tap scale: 0.97
 * - Crisp stagger timing: 45ms per item with 50ms initial delay
 */
export const CHESCOFFE_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const MOTION_DURATION_FAST = 0.2;
export const MOTION_DURATION_BASE = 0.24;
export const MOTION_DURATION_ITEM = 0.24;
export const MOTION_STAGGER_DELAY = 0.045;
export const MOTION_STAGGER_INITIAL_DELAY = 0.05;

export const RESPONSIVE_SPRING: Transition = {
  type: 'spring',
  stiffness: 380,
  damping: 30,
  mass: 0.8,
};

export const BUTTON_TAP_SPRING: Transition = RESPONSIVE_SPRING;

export const BUTTON_HOVER_TRANSITION: Transition = {
  duration: MOTION_DURATION_FAST,
  ease: CHESCOFFE_EASE,
};

export const POPOVER_TRANSITION: Transition = RESPONSIVE_SPRING;

export const BACKDROP_TRANSITION: Transition = {
  duration: MOTION_DURATION_FAST,
  ease: CHESCOFFE_EASE,
};

export const STAGGER_CONTAINER_VARIANTS: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: MOTION_STAGGER_DELAY,
      delayChildren: MOTION_STAGGER_INITIAL_DELAY,
    },
  },
};

export const STAGGER_ITEM_VARIANTS: Variants = {
  hidden: { opacity: 0, y: 12 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: MOTION_DURATION_ITEM,
      ease: CHESCOFFE_EASE,
    },
  },
  exit: {
    opacity: 0,
    scale: 0.95,
    y: -8,
    transition: {
      duration: 0.16,
      ease: CHESCOFFE_EASE,
    },
  },
};

export const REDUCED_STAGGER_CONTAINER_VARIANTS: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { duration: 0.12 },
  },
};

export const REDUCED_STAGGER_ITEM_VARIANTS: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { duration: 0.12 },
  },
  exit: {
    opacity: 0,
    transition: { duration: 0.1 },
  },
};

export const POP_LAYOUT_EXIT = {
  opacity: 0,
  scale: 0.95,
  y: -8,
} as const;

export const REDUCED_EXIT = {
  opacity: 0,
} as const;

export const CONTEXTUAL_POPOVER_VARIANTS: Variants = {
  hidden: { opacity: 0, scale: 0.94 },
  visible: {
    opacity: 1,
    scale: 1,
    transition: RESPONSIVE_SPRING,
  },
  exit: {
    opacity: 0,
    scale: 0.95,
    y: -8,
    transition: {
      duration: 0.18,
      ease: CHESCOFFE_EASE,
    },
  },
};

export const MOBILE_SHEET_VARIANTS: Variants = {
  hidden: { opacity: 0, y: 28, scale: 0.97 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: RESPONSIVE_SPRING,
  },
  exit: {
    opacity: 0,
    y: 20,
    scale: 0.97,
    transition: {
      duration: 0.18,
      ease: CHESCOFFE_EASE,
    },
  },
};

export const REDUCED_SHEET_VARIANTS: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: 0.14 } },
  exit: { opacity: 0, transition: { duration: 0.12 } },
};

export const CART_BADGE_POP_TRANSITION: Transition = RESPONSIVE_SPRING;
