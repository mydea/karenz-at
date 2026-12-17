import type { ParentKey } from '@/types';

/** Colors used for the parents across planner and calculator. */
export const PARENT_COLORS: Record<ParentKey, { solid: string; tint: string; swatch: string }> = {
  parent1: { solid: '#2563eb', tint: '#bfdbfe', swatch: 'bg-blue-600' },
  parent2: { solid: '#c2410c', tint: '#fed7aa', swatch: 'bg-orange-700' },
};

export const MUTTERSCHUTZ_COLORS = {
  beforeBirth: '#c4b5fd',
  afterBirth: '#8b5cf6',
};

/** Diagonal hatching for Karenz time without KBG. */
export function unpaidPattern(parent: ParentKey): string {
  return `repeating-linear-gradient(135deg, ${PARENT_COLORS[parent].tint} 0 6px, #ffffff 6px 12px)`;
}
