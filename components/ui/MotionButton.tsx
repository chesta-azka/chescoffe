'use client';

import React from 'react';
import Link, { type LinkProps } from 'next/link';
import { motion, type HTMLMotionProps } from 'framer-motion';
import { BUTTON_HOVER_TRANSITION, BUTTON_TAP_SPRING } from '@/lib/motion';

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
  return (
    <motion.button
      ref={ref}
      type={type}
      disabled={disabled}
      whileTap={disabled ? undefined : { scale: 0.96, transition: BUTTON_TAP_SPRING }}
      whileHover={
        disabled || disableHoverScale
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
  return (
    <MotionNextLink
      whileTap={{ scale: 0.96, transition: BUTTON_TAP_SPRING }}
      whileHover={
        disableHoverScale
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
