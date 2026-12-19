'use client';

import React from 'react';
import { LayoutGroup, motion } from 'framer-motion';
import { useSafeReducedMotion } from '@/hooks/useSafeReducedMotion';
import { RESPONSIVE_SPRING } from '@/lib/motion';
import type { ProductCategory } from '@/types';

export type CategoryFilter = 'Semua' | ProductCategory;

const CATEGORIES: CategoryFilter[] = ['Semua', 'Coffee', 'Non-Coffee', 'Literan'];

interface CategoryBarProps {
  activeCategory: CategoryFilter;
  onSelectCategory: (category: CategoryFilter) => void;
  counts: Record<CategoryFilter, number>;
}

export function CategoryBar({
  activeCategory,
  onSelectCategory,
  counts,
}: CategoryBarProps) {
  const prefersReducedMotion = useSafeReducedMotion();

  return (
    <LayoutGroup id="category-bar">
      <nav
        aria-label="Kategori menu"
        className="sticky top-14 z-20 bg-white/80 backdrop-blur-md backdrop-saturate-150 border-b border-black/5"
      >
        <div className="flex items-center gap-1.5 px-4 py-2.5 overflow-x-auto no-scrollbar">
          {CATEGORIES.map((category) => {
            const isActive = activeCategory === category;
            return (
              <button
                key={category}
                type="button"
                onClick={() => onSelectCategory(category)}
                aria-pressed={isActive}
                className={`relative h-9 px-3.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors flex items-center gap-1.5 cursor-pointer ${
                  isActive
                    ? 'text-white'
                    : 'bg-white text-[#4B5563] border border-[#E5E7EB] hover:text-[#003D29] hover:border-[#003D29]/40'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="activePill"
                    transition={
                      prefersReducedMotion
                        ? { duration: 0.12 }
                        : RESPONSIVE_SPRING
                    }
                    className="absolute inset-0 rounded-full bg-[#003D29]"
                  />
                )}
                <span className="relative z-10">{category}</span>
                <span
                  className={`relative z-10 font-mono tabular-nums text-[11px] ${
                    isActive ? 'text-[#E6F2EE]' : 'text-[#9CA3AF]'
                  }`}
                >
                  {counts[category]}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </LayoutGroup>
  );
}
