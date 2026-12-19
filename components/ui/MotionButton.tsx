'use client';

import React from 'react';
import Link, { type LinkProps } from 'next/link';
import { motion, type HTMLMotionProps } from 'framer-motion';
import { useSafeReducedMotion } from '@/hooks/useSafeReducedMotion';
import { BUTTON_HOVER_TRANSITION, RESPONSIVE_SPRING } from '@/lib/motion';

export interface MotionButtonProps
  extends Omit<HTMLMotionProps<'button'>, 'whileTap' | 'whileHover'> {
  disableHoverScale?: boolean;
}

export const MotionButton = React.forwardRef<
  HTMLButtonElement,
  MotionButtonProps
>(function MotionButton(
  {
    type = 'button',
    disabled,
    disableHoverScale = false,
    className = '',
    children,
    ...props
  },
  ref
) {
  const prefersReducedMotion = useSafeReducedMotion();

  return (
    <motion.button
      ref={ref}
      type={type}
      disabled={disabled}
      whileTap={
        disabled || prefersReducedMotion
          ? undefined
          : { scale: 0.97, transition: RESPONSIVE_SPRING }
      }
      whileHover={
        disabled || disableHoverScale || prefersReducedMotion
          ? undefined
          : { scale: 1.015, transition: BUTTON_HOVER_TRANSITION }
      }
      className={className}
      {...props}
    >
      {children}
    </motion.button>
  );
});

const MotionNextLink = motion.create(Link);

export interface MotionLinkProps
  extends Omit<
    React.ComponentPropsWithoutRef<typeof MotionNextLink>,
    'whileTap' | 'whileHover'
  > {
  disableHoverScale?: boolean;
  href: LinkProps['href'];
}

export function MotionLink({
  disableHoverScale = false,
  className = '',
  children,
  ...props
}: MotionLinkProps) {
  const prefersReducedMotion = useSafeReducedMotion();

  return (
    <MotionNextLink
      whileTap={
        prefersReducedMotion
          ? undefined
          : { scale: 0.97, transition: RESPONSIVE_SPRING }
      }
      whileHover={
        disableHoverScale || prefersReducedMotion
          ? undefined
          : { scale: 1.015, transition: BUTTON_HOVER_TRANSITION }
      }
      className={className}
      {...props}
    >
      {children}
    </MotionNextLink>
  );
}
