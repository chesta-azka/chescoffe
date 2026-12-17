import type { Transition, Variants } from 'framer-motion';

/**
 * Chescoffe Premium Motion System
 * Snappy, solid Forest Green micro-interactions:
 * - Fast exponential ease-out [0.22, 1, 0.36, 1]
 * - Short durations (200ms - 300ms max)
 * - 50ms stagger across grids and steppers
 */
export const CHESCOFFE_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const MOTION_DURATION_FAST = 0.2;
export const MOTION_DURATION_BASE = 0.24;
export const MOTION_DURATION_ITEM = 0.25;
export const MOTION_STAGGER_DELAY = 0.05;

export const BUTTON_TAP_SPRING: Transition = {
  type: 'spring',
  stiffness: 500,
  damping: 25,
  mass: 0.8,
};

export const BUTTON_HOVER_TRANSITION: Transition = {
  duration: MOTION_DURATION_FAST,
  ease: CHESCOFFE_EASE,
};

export const POPOVER_TRANSITION: Transition = {
  duration: MOTION_DURATION_BASE,
  ease: CHESCOFFE_EASE,
};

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
};

export const CONTEXTUAL_POPOVER_VARIANTS: Variants = {
  hidden: { opacity: 0, scale: 0.94 },
  visible: {
    opacity: 1,
    scale: 1,
    transition: POPOVER_TRANSITION,
  },
  exit: {
    opacity: 0,
    scale: 0.96,
    transition: {
      duration: 0.18,
      ease: CHESCOFFE_EASE,
    },
  },
};

export const MOBILE_SHEET_VARIANTS: Variants = {
  hidden: { opacity: 0, y: 28, scale: 0.96 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: POPOVER_TRANSITION,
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

export const CART_BADGE_POP_TRANSITION: Transition = {
  type: 'spring',
  stiffness: 520,
  damping: 22,
  mass: 0.7,
};
