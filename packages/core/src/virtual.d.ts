import type { ColumnSlot } from './types';
export interface Range {
    start: number;
    /** Exclusive. */
    end: number;
}
/** Visible row range for fixed-height rows, with overscan. */
export declare function rowRange(scrollTop: number, viewportHeight: number, rowHeight: number, count: number, overscan?: number): Range;
/**
 * Visible center column range. `scrollLeft` is the scroll position of the
 * whole viewport; the center region starts after the left pinned region and
 * its visible width shrinks by both pinned regions.
 */
export declare function columnRange(slots: ColumnSlot[], scrollLeft: number, visibleWidth: number, overscan?: number): Range;
export declare const sameRange: (a: Range, b: Range) => boolean;
/**
 * Browsers cap element height (~33.5M px in Chrome, less in Firefox).
 * For very tall grids we scale the scroll space and map back.
 */
export declare const MAX_SCROLL_HEIGHT = 15000000;
export declare function scrollScale(totalHeight: number, viewportHeight: number): number;
//# sourceMappingURL=virtual.d.ts.map