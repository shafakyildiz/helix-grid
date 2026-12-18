/**
 * Framework-free data shaping for scatter, bubble, histogram and heatmap
 * charts. Renderers only map the results to shapes.
 */

export interface HistogramBin {
  /** Inclusive lower bound; the last bin also includes `to`. */
  from: number;
  to: number;
  count: number;
}

/** Sturges' rule, clamped to 5–30 bins. */
export function defaultBinCount(n: number): number {
  return Math.max(5, Math.min(30, Math.ceil(Math.log2(Math.max(1, n)) + 1)));
}

/** Rounds a raw bin width up to 1, 2 or 5 × a power of ten, so edges read well. */
function niceStep(raw: number): number {
  if (!(raw > 0) || !Number.isFinite(raw)) return 1;
  const power = 10 ** Math.floor(Math.log10(raw));
  const unit = raw / power;
  return (unit <= 1 ? 1 : unit <= 2 ? 2 : unit <= 5 ? 5 : 10) * power;
}

/** Equal-width bins over finite values, with edges on round numbers. */
export function histogram(values: Iterable<unknown>, binCount?: number): HistogramBin[] {
  const nums: number[] = [];
  for (const v of values) if (typeof v === 'number' && Number.isFinite(v)) nums.push(v);
  if (!nums.length) return [];
  let min = Infinity, max = -Infinity;
  for (const n of nums) { if (n < min) min = n; if (n > max) max = n; }
  if (min === max) return [{ from: min, to: max, count: nums.length }];
  const step = niceStep((max - min) / (binCount ?? defaultBinCount(nums.length)));
  const start = Math.floor(min / step) * step;
  const count = Math.floor((max - start) / step) + 1;
  const bins = Array.from({ length: count }, (_, i) => ({ from: start + i * step, to: start + (i + 1) * step, count: 0 }));
  for (const n of nums) bins[Math.min(count - 1, Math.floor((n - start) / step))].count++;
  return bins;
}

export type HeatmapAggregate = 'sum' | 'avg' | 'min' | 'max' | 'count';

export interface Heatmap {
  /** Distinct row and column labels, in first-seen order. */
  rows: string[];
  cols: string[];
  /** `values[r][c]`, or null where no record falls in the cell. */
  values: (number | null)[][];
  min: number;
  max: number;
}

/** Aggregates `value` over every distinct (row label, column label) pair. */
export function heatmap(records: Iterable<{ row: unknown; col: unknown; value: unknown }>, aggregate: HeatmapAggregate = 'sum', maxLabels = 50): Heatmap {
  const rowIndex = new Map<string, number>(), colIndex = new Map<string, number>();
  const cells = new Map<number, { sum: number; count: number; min: number; max: number }>();
  const label = (v: unknown) => (v == null || v === '' ? '(Blanks)' : v instanceof Date ? v.toISOString().slice(0, 10) : String(v));
  for (const { row, col, value } of records) {
    const isNumber = typeof value === 'number' && Number.isFinite(value);
    if (!isNumber && aggregate !== 'count') continue;
    const r = label(row), c = label(col);
    if (!rowIndex.has(r)) { if (rowIndex.size >= maxLabels) continue; rowIndex.set(r, rowIndex.size); }
    if (!colIndex.has(c)) { if (colIndex.size >= maxLabels) continue; colIndex.set(c, colIndex.size); }
    const key = rowIndex.get(r)! * maxLabels + colIndex.get(c)!;
    const n = isNumber ? value : 0;
    const cell = cells.get(key);
    if (!cell) cells.set(key, { sum: n, count: 1, min: n, max: n });
    else { cell.sum += n; cell.count++; cell.min = Math.min(cell.min, n); cell.max = Math.max(cell.max, n); }
  }
  const rows = [...rowIndex.keys()], cols = [...colIndex.keys()];
  let min = Infinity, max = -Infinity;
  const values = rows.map((_, r) => cols.map((_, c) => {
    const cell = cells.get(r * maxLabels + c);
    if (!cell) return null;
    const v = aggregate === 'count' ? cell.count : aggregate === 'avg' ? cell.sum / cell.count : aggregate === 'min' ? cell.min : aggregate === 'max' ? cell.max : cell.sum;
    min = Math.min(min, v);
    max = Math.max(max, v);
    return v;
  }));
  return { rows, cols, values, min: Number.isFinite(min) ? min : 0, max: Number.isFinite(max) ? max : 0 };
}

/** Linear scale from a domain to a range; a flat domain maps to the middle. */
export function linearScale(d0: number, d1: number, r0: number, r1: number) {
  return (v: number) => (d1 === d0 ? (r0 + r1) / 2 : r0 + ((v - d0) / (d1 - d0)) * (r1 - r0));
}

/** Least-squares line through points, or null with fewer than two distinct x values. */
export function trendLine(points: readonly { x: number; y: number }[]): { slope: number; intercept: number } | null {
  const n = points.length;
  if (n < 2) return null;
  let sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (const { x, y } of points) { sx += x; sy += y; sxx += x * x; sxy += x * y; }
  const d = n * sxx - sx * sx;
  if (Math.abs(d) < 1e-12) return null;
  const slope = (n * sxy - sx * sy) / d;
  return { slope, intercept: (sy - slope * sx) / n };
}

export interface TreemapTile<K = unknown> {
  key: K;
  label: string;
  value: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Squarified treemap (Bruls, Huizing and van Wijk): tiles with areas
 * proportional to value, kept as close to square as possible. Items with
 * zero, negative or non-finite values are left out. Larger values come first.
 */
export function squarify<K>(items: readonly { key: K; label: string; value: number }[], width: number, height: number): TreemapTile<K>[] {
  const list = items.filter((i) => Number.isFinite(i.value) && i.value > 0).sort((a, b) => b.value - a.value);
  const total = list.reduce((n, i) => n + i.value, 0);
  if (!list.length || width <= 0 || height <= 0) return [];
  const scale = (width * height) / total;
  const out: TreemapTile<K>[] = [];
  let x = 0, y = 0, w = width, h = height;
  let row: typeof list = [];
  const worst = (r: typeof list, side: number) => {
    const areas = r.map((i) => i.value * scale);
    const sum = areas.reduce((a, b) => a + b, 0);
    const max = Math.max(...areas), min = Math.min(...areas);
    return Math.max((side * side * max) / (sum * sum), (sum * sum) / (side * side * min));
  };
  const place = (r: typeof list) => {
    const sum = r.reduce((n, i) => n + i.value * scale, 0);
    if (w >= h) {
      // Lay the row as a column on the left.
      const cw = sum / h;
      let cy = y;
      for (const i of r) { const ih = (i.value * scale) / cw; out.push({ ...i, x, y: cy, w: cw, h: ih }); cy += ih; }
      x += cw; w -= cw;
    } else {
      const rh = sum / w;
      let cx = x;
      for (const i of r) { const iw = (i.value * scale) / rh; out.push({ ...i, x: cx, y, w: iw, h: rh }); cx += iw; }
      y += rh; h -= rh;
    }
  };
  for (const item of list) {
    const side = Math.min(w, h);
    if (!row.length || worst([...row, item], side) <= worst(row, side)) row.push(item);
    else { place(row); row = [item]; }
  }
  if (row.length) place(row);
  return out;
}

export interface WaterfallStep<K = unknown> {
  key: K | null;
  label: string;
  value: number;
  /** Running total before and after this step; a total bar starts at 0. */
  start: number;
  end: number;
  kind: 'up' | 'down' | 'total';
}

/** Running-total steps for a waterfall chart, with an optional closing total bar. */
export function waterfall<K>(items: readonly { key: K; label: string; value: number }[], total: string | false = 'Total'): WaterfallStep<K>[] {
  const out: WaterfallStep<K>[] = [];
  let run = 0;
  for (const i of items) {
    if (!Number.isFinite(i.value)) continue;
    out.push({ key: i.key, label: i.label, value: i.value, start: run, end: run + i.value, kind: i.value < 0 ? 'down' : 'up' });
    run += i.value;
  }
  if (total !== false && out.length) out.push({ key: null, label: total, value: run, start: 0, end: run, kind: 'total' });
  return out;
}

/** Sums finite values by key, keeping first-seen order. */
export function sumBy<K>(records: Iterable<{ key: K; value: unknown }>, label: (key: K) => string = (k) => (k == null || (k as unknown) === '' ? '(Blanks)' : String(k))) {
  const map = new Map<K, { key: K; label: string; value: number; count: number }>();
  for (const { key, value } of records) {
    if (typeof value !== 'number' || !Number.isFinite(value)) continue;
    const entry = map.get(key);
    if (entry) { entry.value += value; entry.count++; } else map.set(key, { key, label: label(key), value, count: 1 });
  }
  return [...map.values()];
}
