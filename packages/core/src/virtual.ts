import type { ColumnSlot } from './types';

export interface Range {
  start: number;
  /** Exclusive. */
  end: number;
}

/** Visible row range for fixed-height rows, with overscan. */
export function rowRange(scrollTop: number, viewportHeight: number, rowHeight: number, count: number, overscan = 6): Range {
  if (count === 0 || rowHeight <= 0) return { start: 0, end: 0 };
  const first = Math.floor(Math.max(0, scrollTop) / rowHeight);
  const last = Math.ceil((Math.max(0, scrollTop) + viewportHeight) / rowHeight);
  return { start: Math.max(0, first - overscan), end: Math.min(count, last + overscan) };
}

/** Binary search: first slot whose right edge is past `x`. */
function firstSlotEnding(slots: ColumnSlot[], x: number): number {
  let lo = 0;
  let hi = slots.length - 1;
  let ans = slots.length;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (slots[mid].left + slots[mid].width > x) {
      ans = mid;
      hi = mid - 1;
    } else lo = mid + 1;
  }
  return ans;
}

/**
 * Visible center column range. `scrollLeft` is the scroll position of the
 * whole viewport; the center region starts after the left pinned region and
 * its visible width shrinks by both pinned regions.
 */
export function columnRange(slots: ColumnSlot[], scrollLeft: number, visibleWidth: number, overscan = 2): Range {
  if (!slots.length) return { start: 0, end: 0 };
  const x0 = Math.max(0, scrollLeft);
  const x1 = x0 + Math.max(0, visibleWidth);
  const start = firstSlotEnding(slots, x0);
  let end = start;
  while (end < slots.length && slots[end].left < x1) end++;
  return { start: Math.max(0, start - overscan), end: Math.min(slots.length, end + overscan) };
}

export const sameRange = (a: Range, b: Range) => a.start === b.start && a.end === b.end;

/**
 * Browsers cap element height (~33.5M px in Chrome, less in Firefox).
 * For very tall grids we scale the scroll space and map back.
 */
export const MAX_SCROLL_HEIGHT = 15_000_000;

export function scrollScale(totalHeight: number, viewportHeight: number): number {
  if (totalHeight <= MAX_SCROLL_HEIGHT) return 1;
  return (totalHeight - viewportHeight) / (MAX_SCROLL_HEIGHT - viewportHeight);
}
