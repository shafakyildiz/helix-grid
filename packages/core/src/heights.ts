import type { Range } from './virtual';

/**
 * Vertical layout of display rows: where each row starts and how tall it is.
 *
 * Three representations, picked by what varies:
 *  - uniform: every row has the same height; `offset(i) = i * h`, no memory.
 *  - sparse:  uniform rows plus a few extra heights (expanded detail panels).
 *             Extras are kept sorted by row index with prefix sums, so lookups
 *             are a binary search over the extras only.
 *  - dense:   a per-row height function. Offsets live in a Float64Array prefix
 *             sum (n + 1 entries) built once; lookups are a binary search.
 *
 * Each row's height is its base height plus its extra height. Renderers draw
 * the row in the base height and use the extra space below it (for example
 * for a master/detail panel).
 */
export class HeightIndex {
  readonly count: number;
  readonly total: number;
  /** True when every row has the same height and no row has extra space. */
  readonly uniform: boolean;
  private readonly h: number;
  private readonly offsets: Float64Array | null = null;
  private readonly bases: Float64Array | null = null;
  private readonly extraAt: Int32Array | null = null;
  private readonly extraSize: Float64Array | null = null;
  /** Prefix sums of `extraSize` (length k + 1). */
  private readonly extraSum: Float64Array | null = null;

  /**
   * @param count       number of rows
   * @param rowHeight   default (base) height
   * @param baseHeight  optional per-row base height; makes the index dense
   * @param extras      optional extra heights by row index (e.g. detail panels)
   */
  constructor(count: number, rowHeight: number, baseHeight?: ((i: number) => number) | null, extras?: ReadonlyMap<number, number> | null) {
    this.count = count;
    this.h = rowHeight;
    const ex = extras && extras.size ? extras : null;
    if (baseHeight) {
      const offsets = new Float64Array(count + 1);
      const bases = new Float64Array(count);
      let y = 0;
      for (let i = 0; i < count; i++) {
        const b = sanitize(baseHeight(i), rowHeight);
        bases[i] = b;
        offsets[i] = y;
        y += b + (ex ? (ex.get(i) ?? 0) : 0);
      }
      offsets[count] = y;
      this.offsets = offsets;
      this.bases = bases;
      this.total = y;
      this.uniform = false;
    } else if (ex) {
      const keys = [...ex.keys()].filter((i) => i >= 0 && i < count).sort((a, b) => a - b);
      const k = keys.length;
      this.extraAt = Int32Array.from(keys);
      this.extraSize = new Float64Array(k);
      this.extraSum = new Float64Array(k + 1);
      for (let j = 0; j < k; j++) {
        const e = Math.max(0, ex.get(keys[j]) ?? 0);
        this.extraSize[j] = e;
        this.extraSum[j + 1] = this.extraSum[j] + e;
      }
      this.total = count * rowHeight + this.extraSum[k];
      this.uniform = k === 0;
    } else {
      this.total = count * rowHeight;
      this.uniform = true;
    }
    if (ex && this.offsets) {
      // Dense mode keeps extras in a parallel lookup for `extra(i)`.
      const keys = [...ex.keys()].filter((i) => i >= 0 && i < count).sort((a, b) => a - b);
      this.extraAt = Int32Array.from(keys);
      this.extraSize = Float64Array.from(keys, (i) => Math.max(0, ex.get(i) ?? 0));
    }
  }

  /** Top of row `i` (clamped to [0, count]). */
  offset(i: number): number {
    if (i <= 0) return 0;
    if (i >= this.count) return this.total;
    if (this.offsets) return this.offsets[i];
    if (this.extraSum) return i * this.h + this.extraSum[this.extrasBefore(i)];
    return i * this.h;
  }

  /** Full height of row `i`: base plus extra. */
  height(i: number): number {
    if (i < 0 || i >= this.count) return 0;
    if (this.offsets) return this.offsets[i + 1] - this.offsets[i];
    return this.h + this.extra(i);
  }

  /** Base height of row `i` (without extra space). */
  baseHeight(i: number): number {
    if (i < 0 || i >= this.count) return 0;
    return this.bases ? this.bases[i] : this.h;
  }

  /** Extra space below row `i` (e.g. its detail panel), or 0. */
  extra(i: number): number {
    const at = this.extraAt;
    if (!at) return 0;
    const j = this.extrasBefore(i);
    return j < at.length && at[j] === i ? this.extraSize![j] : 0;
  }

  /** Index of the row containing `y` (clamped to a valid row; -1 when empty). */
  indexAt(y: number): number {
    const n = this.count;
    if (n === 0) return -1;
    if (y <= 0) return 0;
    if (y >= this.total) return n - 1;
    if (!this.offsets && !this.extraSum) return Math.min(n - 1, Math.floor(y / this.h));
    // Last i with offset(i) <= y.
    let lo = 0;
    let hi = n - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.offset(mid) <= y) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  /** Visible rows for a scroll position, with overscan (same contract as `rowRange`). */
  range(scrollTop: number, viewportHeight: number, overscan = 6): Range {
    if (this.count === 0) return { start: 0, end: 0 };
    const top = Math.max(0, scrollTop);
    const first = this.indexAt(top);
    let last = this.indexAt(top + Math.max(0, viewportHeight));
    if (this.offset(last) < top + viewportHeight) last++;
    return { start: Math.max(0, first - overscan), end: Math.min(this.count, last + overscan) };
  }

  /** Number of extras with row index < i. */
  private extrasBefore(i: number): number {
    const at = this.extraAt!;
    let lo = 0;
    let hi = at.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (at[mid] < i) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }
}

function sanitize(h: number, fallback: number): number {
  return Number.isFinite(h) && h >= 0 ? h : fallback;
}
