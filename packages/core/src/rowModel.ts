import { setFilterKey, setFilterItems } from './setFilter';
import { datePredicate } from './dateFilter';
import type {
  AdvancedFilter,
  BuiltInAggregate,
  AggregateFn,
  Column,
  ColumnFilter,
  DataRow,
  DisplayRow,
  FilterModel,
  GroupRow,
  RowId,
  SortItem,
} from './types';

/* ------------------------------------------------------------------ */
/* Filtering                                                           */
/* ------------------------------------------------------------------ */

const isEmpty = (v: unknown) => v == null || v === '' || (typeof v === 'number' && Number.isNaN(v));

function combine<T>(join: 'and' | 'or', tests: ((value: T) => boolean)[]) {
  return (value: T) => join === 'and' ? tests.every(f => f(value)) : tests.some(f => f(value));
}

function advanced<T>(filter: AdvancedFilter, columns: Map<string,Column<T>>) {
  return combine<T>(filter.join, filter.groups.map(group => combine<T>(group.join,
    group.rules.map(({colId, op, value}) => {
      const column = columns.get(colId);
      if (!column) return () => false;
      const test = compileFilter(op === 'empty' || op === 'notEmpty'
        ? {kind:'empty', not:op === 'notEmpty'}
        : op === 'contains' || op === 'equals' || op === 'startsWith'
          ? {kind:'text',op,value}
          : {kind:'number',op,value:value.trim() ? Number(value) : NaN});
      return row => test(column.getValue(row));
    }))));
}

export function compileFilter(filter: ColumnFilter, objectKey?: (value: object) => string): (value: unknown) => boolean {
  switch (filter.kind) {
    case 'date': return datePredicate(filter);
    case 'multi':
      return combine(filter.join, filter.filters.map(f => compileFilter(f, objectKey)));
    case 'advanced':
      throw new Error('Advanced filters operate on rows');
    case 'text': {
      const needle = filter.value.toLowerCase();
      if (!needle) return () => true;
      const str = (v: unknown) => (v == null ? '' : String(v).toLowerCase());
      switch (filter.op) {
        case 'contains':
          return (v) => str(v).includes(needle);
        case 'notContains':
          return (v) => !str(v).includes(needle);
        case 'equals':
          return (v) => str(v) === needle;
        case 'startsWith':
          return (v) => str(v).startsWith(needle);
        case 'endsWith':
          return (v) => str(v).endsWith(needle);
      }
      break;
    }
    case 'number': {
      const { value: a, value2: b } = filter;
      const num = (v: unknown) => (typeof v === 'number' ? v : v == null || v === '' ? NaN : Number(v));
      switch (filter.op) {
        case 'eq':
          return (v) => num(v) === a;
        case 'neq':
          return (v) => num(v) !== a;
        case 'lt':
          return (v) => num(v) < a;
        case 'lte':
          return (v) => num(v) <= a;
        case 'gt':
          return (v) => num(v) > a;
        case 'gte':
          return (v) => num(v) >= a;
        case 'between': {
          const hi = b ?? Infinity;
          return (v) => {
            const n = num(v);
            return n >= a && n <= hi;
          };
        }
      }
      break;
    }
    case 'set': {
      const set = new Set(filter.values.map(v => setFilterKey(v, objectKey)));
      const matches = (v: unknown) => set.has(setFilterKey(v, objectKey));
      return (v) => Array.isArray(v) ? setFilterItems(v).some(matches) : matches(v);
    }
    case 'empty':
      return filter.not ? (v) => !isEmpty(v) : isEmpty;
    case 'custom':
      return filter.test;
  }
  return () => true;
}

export function filterRows<T>(
  data: readonly T[],
  columns: Column<T>[],
  filters: FilterModel,
  quickFilter: string,
  quickText: (row: T) => string,
): Int32Array {
  const colById = new Map(columns.map((c) => [c.id, c]));
  const tests: { get: (row: T) => unknown; test: (v: unknown) => boolean }[] = [];
  for (const id in filters) {
    const filter = filters[id];
    if (filter.kind === 'advanced') {
      const predicate = advanced(filter, colById);
      tests.push({ get: row => row, test: row => predicate(row as T) });
      continue;
    }
    const col = colById.get(id);
    if (col) tests.push({ get: col.getValue, test: compileFilter(filters[id], col.def.setFilterKey) });
  }
  const terms = quickFilter.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const n = data.length;
  if (!tests.length && !terms.length) {
    const all = new Int32Array(n);
    for (let i = 0; i < n; i++) all[i] = i;
    return all;
  }
  const out = new Int32Array(n);
  let k = 0;
  outer: for (let i = 0; i < n; i++) {
    const row = data[i];
    for (let t = 0; t < tests.length; t++) {
      if (!tests[t].test(tests[t].get(row))) continue outer;
    }
    if (terms.length) {
      const text = quickText(row);
      for (let t = 0; t < terms.length; t++) if (text.indexOf(terms[t]) === -1) continue outer;
    }
    out[k++] = i;
  }
  return out.slice(0, k);
}

/* ------------------------------------------------------------------ */
/* Sorting                                                             */
/* ------------------------------------------------------------------ */

/**
 * A sort key, extracted once per input position (getters are never called
 * from a comparator):
 *  - `rank`: strings, dictionary-encoded. The distinct values are ordered once
 *    by their lowercase form and every row gets an integer rank.
 *  - `num`:  numbers, Dates (epoch ms) and booleans.
 *  - `any`:  custom comparators and mixed-type columns (comparator fallback).
 */
type SortKey<T> =
  | { kind: 'rank'; rank: Uint32Array; size: number; nulls: Uint8Array | null; dir: 1 | -1 }
  | { kind: 'num'; num: Float64Array; nulls: Uint8Array | null; dir: 1 | -1 }
  | { kind: 'any'; any: unknown[]; nulls: Uint8Array | null; dir: 1 | -1; cmp: Column<T>['def']['comparator'] };

/** Below this many rows a plain comparator sort beats radix setup costs. */
const RADIX_MIN = 1024;
const LITTLE_ENDIAN = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;

const isNullish = (v: unknown): boolean =>
  v == null || (typeof v === 'number' && v !== v) || (v instanceof Date && v.getTime() !== v.getTime());

/**
 * Sorts row indices. Each key is extracted once into a typed array; strings
 * are ranked through a dictionary so every key becomes a fixed-width
 * integer, then the rows are ordered with a stable LSD radix sort (one or
 * two 16-bit passes per string key, at most four per numeric key). Custom
 * comparators and mixed-type columns fall back to a comparator sort.
 * Nulls always sort last regardless of direction. Strings compare
 * case-insensitively (code-unit order of the lowercase form). Ties keep
 * ascending source-index order, so the sort is stable.
 */
export function sortRows<T>(data: readonly T[], indices: Int32Array, columns: Column<T>[], sort: SortItem[]): Int32Array {
  const colById = new Map(columns.map((c) => [c.id, c]));
  const specs = sort
    .map((s) => ({ col: colById.get(s.colId), dir: s.dir === 'desc' ? -1 : 1 }))
    .filter((s): s is { col: Column<T>; dir: 1 | -1 } => !!s.col);
  if (!specs.length || indices.length < 2) return indices;

  const n = indices.length;
  // Ties are broken by source index; working on ascending indices lets a
  // stable sort of positions provide that for free.
  let idx = indices;
  for (let i = 1; i < n; i++) {
    if (idx[i] < idx[i - 1]) {
      idx = Int32Array.from(indices).sort();
      break;
    }
  }

  const keys = specs.map(({ col, dir }) => extractKey(data, idx, col, dir));
  const perm = n < RADIX_MIN || keys.some((k) => k.kind === 'any') ? comparatorSort(data, idx, keys) : radixSort(keys, n);
  const out = new Int32Array(n);
  for (let i = 0; i < n; i++) out[i] = idx[perm[i]];
  return out;
}

function extractKey<T>(data: readonly T[], idx: Int32Array, col: Column<T>, dir: 1 | -1): SortKey<T> {
  if (col.def.comparator) return extractAny(data, idx, col, dir);
  const n = idx.length;
  const get = col.getValue;
  let mode = 0; // 0: only nulls so far, 1: numeric, 2: string
  let nulls: Uint8Array | null = null;
  let num: Float64Array | null = null;
  let ids: Int32Array | null = null;
  let dict: Map<string, number> | null = null;
  let distinct: string[] | null = null;
  for (let i = 0; i < n; i++) {
    const v = get(data[idx[i]]);
    if (typeof v === 'string') {
      if (mode !== 2) {
        if (mode !== 0) return extractAny(data, idx, col, dir);
        mode = 2;
        ids = new Int32Array(n);
        dict = new Map();
        distinct = [];
      }
      let id = dict!.get(v);
      if (id === undefined) {
        // Mostly-unique columns (ids, emails): a dictionary costs more than it saves.
        if (distinct!.length >= 65536 && distinct!.length * 2 > i) return extractStringsDirect(data, idx, col, dir);
        id = distinct!.length;
        dict!.set(v, id);
        distinct!.push(v);
      }
      ids![i] = id;
      continue;
    }
    let x: number;
    if (typeof v === 'number') x = v;
    else if (v == null) x = NaN;
    else if (v instanceof Date) x = v.getTime();
    else if (typeof v === 'boolean') x = v ? 1 : 0;
    else return extractAny(data, idx, col, dir);
    if (x !== x) {
      (nulls ??= new Uint8Array(n))[i] = 1;
      continue;
    }
    if (mode !== 1) {
      if (mode !== 0) return extractAny(data, idx, col, dir);
      mode = 1;
      num = new Float64Array(n);
    }
    num![i] = x + 0; // folds -0 into 0
  }
  if (mode !== 2) return { kind: 'num', num: num ?? new Float64Array(n), nulls, dir };

  const d = distinct!.length;
  const lower = distinct!.map((s) => s.toLowerCase());
  const order = new Int32Array(d);
  for (let i = 0; i < d; i++) order[i] = i;
  const rankOf = new Uint32Array(d);
  const size = rankStrings(lower, order, rankOf);
  const rank = new Uint32Array(n);
  for (let i = 0; i < n; i++) rank[i] = rankOf[ids![i]];
  return { kind: 'rank', rank, size, nulls, dir };
}

/**
 * Orders `items` (indices into `strs`) by code units and writes dense ranks
 * (equal strings share a rank) into `rank`. Returns the number of ranks.
 */
function rankStrings(strs: string[], items: Int32Array, rank: Uint32Array): number {
  const m = items.length;
  if (!m) return 0;
  multikeySort(strs, items, 0, m, 0);
  let r = 0;
  rank[items[0]] = 0;
  for (let k = 1; k < m; k++) {
    if (strs[items[k]] !== strs[items[k - 1]]) r++;
    rank[items[k]] = r;
  }
  return r + 1;
}

const charAt = (s: string, d: number) => (d < s.length ? s.charCodeAt(d) : -1);

/**
 * Multikey quicksort (Bentley & Sedgewick): three-way partitions on the
 * character at depth `d`, so shared prefixes are scanned once instead of in
 * every comparison. Sorts `a[lo..hi)`; not stable (callers only need ranks).
 */
function multikeySort(s: string[], a: Int32Array, lo: number, hi: number, d: number): void {
  while (hi - lo > 12) {
    const m = lo + ((hi - lo) >>> 1);
    // Median of three pivot characters.
    const x = charAt(s[a[lo]], d);
    const y = charAt(s[a[m]], d);
    const z = charAt(s[a[hi - 1]], d);
    const v = x < y ? (y < z ? y : x < z ? z : x) : x < z ? x : y < z ? z : y;
    let lt = lo;
    let gt = hi - 1;
    let i = lo;
    while (i <= gt) {
      const c = charAt(s[a[i]], d);
      if (c < v) {
        const t = a[lt];
        a[lt++] = a[i];
        a[i++] = t;
      } else if (c > v) {
        const t = a[gt];
        a[gt--] = a[i];
        a[i] = t;
      } else i++;
    }
    multikeySort(s, a, lo, lt, d);
    multikeySort(s, a, gt + 1, hi, d);
    if (v < 0) return; // all strings in the middle part ended: equal
    lo = lt;
    hi = gt + 1;
    d++;
  }
  // Insertion sort for short ranges; all items share the first `d` characters.
  for (let i = lo + 1; i < hi; i++) {
    const p = a[i];
    const ps = s[p];
    let j = i - 1;
    while (j >= lo && s[a[j]] > ps) {
      a[j + 1] = a[j];
      j--;
    }
    a[j + 1] = p;
  }
}

/** High-cardinality strings: rank positions directly instead of via a dictionary. */
function extractStringsDirect<T>(data: readonly T[], idx: Int32Array, col: Column<T>, dir: 1 | -1): SortKey<T> {
  const n = idx.length;
  const get = col.getValue;
  const lower: string[] = new Array(n);
  let nulls: Uint8Array | null = null;
  const order = new Int32Array(n);
  let m = 0;
  for (let i = 0; i < n; i++) {
    const v = get(data[idx[i]]);
    if (typeof v === 'string') {
      lower[i] = v.toLowerCase();
      order[m++] = i;
    } else if (v == null) {
      (nulls ??= new Uint8Array(n))[i] = 1;
    } else return extractAny(data, idx, col, dir);
  }
  const rank = new Uint32Array(n);
  const size = rankStrings(lower, order.subarray(0, m), rank);
  return { kind: 'rank', rank, size, nulls, dir };
}

function extractAny<T>(data: readonly T[], idx: Int32Array, col: Column<T>, dir: 1 | -1): SortKey<T> {
  const n = idx.length;
  const get = col.getValue;
  const custom = col.def.comparator;
  const any: unknown[] = new Array(n);
  let nulls: Uint8Array | null = null;
  for (let i = 0; i < n; i++) {
    const v = get(data[idx[i]]);
    if (isNullish(v)) (nulls ??= new Uint8Array(n))[i] = 1;
    any[i] = custom ? v : typeof v === 'string' ? v.toLowerCase() : v instanceof Date ? v.getTime() : v;
  }
  return { kind: 'any', any, nulls, dir, cmp: custom };
}

/** Sorts positions 0..n-1 with a comparator over the extracted keys. */
function comparatorSort<T>(data: readonly T[], idx: Int32Array, keys: SortKey<T>[]): Int32Array {
  const n = idx.length;
  const perm = new Int32Array(n);
  for (let i = 0; i < n; i++) perm[i] = i;
  const K = keys.length;
  return perm.sort((a, b) => {
    for (let k = 0; k < K; k++) {
      const key = keys[k];
      const nulls = key.nulls;
      if (nulls !== null) {
        const na = nulls[a];
        const nb = nulls[b];
        if (na || nb) {
          if (na && nb) continue;
          return na ? 1 : -1;
        }
      }
      let r: number;
      if (key.kind === 'rank') r = key.rank[a] - key.rank[b];
      else if (key.kind === 'num') {
        const x = key.num[a];
        const y = key.num[b];
        r = x < y ? -1 : x > y ? 1 : 0;
      } else if (key.cmp) r = key.cmp(key.any[a], key.any[b], data[idx[a]], data[idx[b]]);
      else {
        const x = key.any[a] as never;
        const y = key.any[b] as never;
        r = x < y ? -1 : x > y ? 1 : 0;
      }
      if (r !== 0) return r * key.dir;
    }
    return a - b; // stable: positions follow ascending source index
  });
}

/**
 * Stable LSD radix sort of positions 0..n-1 by all keys, last key first.
 * Each key pass moves nulls to the end (stable partition) and radix-sorts
 * the rest by the key's 32-bit words in 16-bit digits, skipping digits that
 * are the same for every row.
 */
function radixSort<T>(keys: SortKey<T>[], n: number): Int32Array {
  let cur: Int32Array = new Int32Array(n);
  for (let i = 0; i < n; i++) cur[i] = i;
  let tmp: Int32Array = new Int32Array(n);
  for (let k = keys.length - 1; k >= 0; k--) {
    const key = keys[k];
    const words = key.kind === 'rank' ? rankWords(key, n) : key.kind === 'num' ? numWords(key, n) : [];
    const nulls = key.nulls;
    let src = cur;
    let dst = tmp;
    let len = n;
    if (nulls) {
      let j = 0;
      for (let i = 0; i < n; i++) if (!nulls[cur[i]]) tmp[j++] = cur[i];
      len = j;
      for (let i = 0; i < n; i++) if (nulls[cur[i]]) tmp[j++] = cur[i];
      src = tmp;
      dst = cur;
    }
    const sorted = radixPasses(src, dst, len, n, nulls, words);
    const other = sorted === src ? dst : src;
    if (sorted !== src && len < n) sorted.set(src.subarray(len, n), len);
    cur = sorted;
    tmp = other;
  }
  return cur;
}

function rankWords(key: { rank: Uint32Array; size: number; dir: number }, n: number): Uint32Array[] {
  if (key.dir === 1) return [key.rank];
  const top = key.size - 1;
  const w = new Uint32Array(n);
  for (let i = 0; i < n; i++) w[i] = top - key.rank[i];
  return [w];
}

/** Maps doubles to two unsigned words (low, high) whose order matches numeric order. */
function numWords(key: { num: Float64Array; dir: number }, n: number): Uint32Array[] {
  const bits = new Uint32Array(key.num.buffer, key.num.byteOffset, n * 2);
  const LO = LITTLE_ENDIAN ? 0 : 1;
  const HI = 1 - LO;
  const lo = new Uint32Array(n);
  const hi = new Uint32Array(n);
  const flip = key.dir === 1 ? 0 : 0xffffffff;
  for (let i = 0; i < n; i++) {
    let h = bits[2 * i + HI];
    let l = bits[2 * i + LO];
    if (h & 0x80000000) {
      h = ~h;
      l = ~l;
    } else h |= 0x80000000;
    hi[i] = h ^ flip;
    lo[i] = l ^ flip;
  }
  return [lo, hi];
}

/** Sorts `src[0..len)`; returns the buffer (src or dst) that holds the result. */
function radixPasses(src: Int32Array, dst: Int32Array, len: number, n: number, nulls: Uint8Array | null, words: Uint32Array[]): Int32Array {
  if (len < 2) return src;
  const digits: { w: Uint32Array; shift: number; h: Int32Array }[] = [];
  for (const w of words) {
    const h0 = new Int32Array(65536);
    const h1 = new Int32Array(65536);
    for (let p = 0; p < n; p++) {
      if (nulls !== null && nulls[p]) continue;
      const x = w[p];
      h0[x & 0xffff]++;
      h1[x >>> 16]++;
    }
    const x0 = w[src[0]];
    if (h0[x0 & 0xffff] !== len) digits.push({ w, shift: 0, h: h0 });
    if (h1[x0 >>> 16] !== len) digits.push({ w, shift: 16, h: h1 });
  }
  for (const { w, shift, h } of digits) {
    let sum = 0;
    for (let b = 0; b < 65536; b++) {
      const c = h[b];
      h[b] = sum;
      sum += c;
    }
    if (shift === 0) {
      for (let i = 0; i < len; i++) {
        const p = src[i];
        dst[h[w[p] & 0xffff]++] = p;
      }
    } else {
      for (let i = 0; i < len; i++) {
        const p = src[i];
        dst[h[w[p] >>> 16]++] = p;
      }
    }
    const t = src;
    src = dst;
    dst = t;
  }
  return src;
}

/* ------------------------------------------------------------------ */
/* Grouping & aggregation                                              */
/* ------------------------------------------------------------------ */

export const AGGREGATES: Record<BuiltInAggregate, AggregateFn> = {
  sum: (vs) => vs.reduce<number>((a, v) => a + (typeof v === 'number' ? v : 0), 0),
  avg: (vs) => {
    let s = 0;
    let c = 0;
    for (const v of vs) if (typeof v === 'number' && !Number.isNaN(v)) (s += v), c++;
    return c ? s / c : null;
  },
  min: (vs) => vs.reduce<unknown>((a, v) => (v != null && (a == null || (v as number) < (a as number)) ? v : a), null),
  max: (vs) => vs.reduce<unknown>((a, v) => (v != null && (a == null || (v as number) > (a as number)) ? v : a), null),
  count: (vs) => vs.length,
  first: (vs) => vs[0],
  last: (vs) => vs[vs.length - 1],
};

/** Flat display list. Numbers are source indices of data rows. */
export type DisplayEntry = number | GroupRow;

/** Groups of one grouping level, numbered in first-seen order of the input. */
interface GroupLevel {
  /** Group of every input position. */
  gid: Int32Array;
  size: number;
  /** Distinct key values of the level's column. */
  values: unknown[];
  /** Index into `values` per group (null: group number == value index). */
  val: Int32Array | null;
  /** Parent group (previous level) per group. */
  parent: Int32Array | null;
  count: Int32Array;
  first: Int32Array;
  last: Int32Array;
}

/**
 * Groups rows (in the given, already sorted order) by one or more columns.
 * Every level is computed in a single pass with dictionary-encoded keys;
 * groups keep the first-seen order of the input. Built-in aggregates are
 * folded in one pass per aggregate column with typed accumulators; only
 * custom aggregate functions receive materialized value arrays.
 */
export function groupRows<T>(
  data: readonly T[],
  indices: Int32Array,
  columns: Column<T>[],
  groupBy: string[],
  collapsed: ReadonlySet<string>,
  opened?: ReadonlySet<string>,
  depth = -1,
  isOpen?: (group: Omit<GroupRow, 'expanded'>) => boolean,
  groupTotalRow?: 'top' | 'bottom',
  grandTotalRow?: 'top' | 'bottom',
): DisplayEntry[] {
  const colById = new Map(columns.map((c) => [c.id, c]));
  const groupCols = groupBy.map((id) => colById.get(id)).filter((c): c is Column<T> => !!c);
  const aggCols = columns.filter((c) => c.def.aggregate);
  const out: DisplayEntry[] = [];
  const n = indices.length;
  const L = groupCols.length;
  if (L === 0) {
    for (let i = 0; i < n; i++) out.push(indices[i]);
    return out;
  }
  if (n === 0) return out;

  // 1. Assign every position to a group at each level.
  const levels: GroupLevel[] = [];
  let prev: GroupLevel | null = null;
  for (let l = 0; l < L; l++) {
    const get = groupCols[l].getValue;
    const dict = new Map<unknown, number>();
    const values: unknown[] = [];
    const vid = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      const v = get(data[indices[i]]);
      const key = v instanceof Date ? v.getTime() : v;
      let id = dict.get(key);
      if (id === undefined) {
        id = values.length;
        dict.set(key, id);
        values.push(key);
      }
      vid[i] = id;
    }
    let gid = vid;
    let size = values.length;
    let val: Int32Array | null = null;
    let parent: Int32Array | null = null;
    if (prev) {
      // A group is a (parent group, value) pair; numbering them in first-seen
      // order keeps each parent's children in first-seen order too.
      const D = values.length;
      const pg = prev.gid;
      gid = new Int32Array(n);
      const par: number[] = [];
      const vals: number[] = [];
      if (prev.size * D <= 1 << 20) {
        const table = new Int32Array(prev.size * D).fill(-1);
        for (let i = 0; i < n; i++) {
          const k = pg[i] * D + vid[i];
          let g = table[k];
          if (g < 0) {
            g = table[k] = par.length;
            par.push(pg[i]);
            vals.push(vid[i]);
          }
          gid[i] = g;
        }
      } else {
        const table = new Map<number, number>();
        for (let i = 0; i < n; i++) {
          const k = pg[i] * D + vid[i];
          let g = table.get(k);
          if (g === undefined) {
            g = par.length;
            table.set(k, g);
            par.push(pg[i]);
            vals.push(vid[i]);
          }
          gid[i] = g;
        }
      }
      size = par.length;
      parent = Int32Array.from(par);
      val = Int32Array.from(vals);
    }
    const count = new Int32Array(size);
    const first = new Int32Array(size);
    const last = new Int32Array(size);
    for (let i = 0; i < n; i++) {
      const g = gid[i];
      if (count[g]++ === 0) first[g] = i;
      last[g] = i;
    }
    prev = { gid, size, values, val, parent, count, first, last };
    levels.push(prev);
  }

  // 2. Aggregates: one getValue call per row per aggregate column.
  // A single extra aggregate bucket keeps averages weighted and custom functions
  // in input order, without a second pass through getters or visible group rows.
  if (grandTotalRow && aggCols.length) {
    levels.push({ size: 1, gid: new Int32Array(n), values: [], val: null, parent: null,
      count: Int32Array.of(n), first: Int32Array.of(0), last: Int32Array.of(n - 1) });
  }
  const aggregateLevels = levels.length;
  const gids = levels.map((lv) => lv.gid);
  const results = aggCols.map((ac): ((l: number, g: number) => unknown) => {
    const agg = ac.def.aggregate!;
    const get = ac.getValue;
    switch (agg) {
      case 'count':
        return (l, g) => levels[l].count[g];
      case 'first':
        return (l, g) => get(data[indices[levels[l].first[g]]]);
      case 'last':
        return (l, g) => get(data[indices[levels[l].last[g]]]);
      case 'sum': {
        const sums = levels.map((lv) => new Float64Array(lv.size));
        for (let i = 0; i < n; i++) {
          const v = get(data[indices[i]]);
          const x = typeof v === 'number' ? v : 0;
          for (let l = 0; l < aggregateLevels; l++) sums[l][gids[l][i]] += x;
        }
        return (l, g) => sums[l][g];
      }
      case 'avg': {
        const sums = levels.map((lv) => new Float64Array(lv.size));
        const counts = levels.map((lv) => new Int32Array(lv.size));
        for (let i = 0; i < n; i++) {
          const v = get(data[indices[i]]);
          if (typeof v !== 'number' || v !== v) continue;
          for (let l = 0; l < aggregateLevels; l++) {
            const g = gids[l][i];
            sums[l][g] += v;
            counts[l][g]++;
          }
        }
        return (l, g) => (counts[l][g] ? sums[l][g] / counts[l][g] : null);
      }
      case 'min':
      case 'max': {
        const isMin = agg === 'min';
        const accs = levels.map((lv) => new Array<unknown>(lv.size).fill(null));
        for (let i = 0; i < n; i++) {
          const v = get(data[indices[i]]) as number;
          if (v == null) continue;
          for (let l = 0; l < aggregateLevels; l++) {
            const acc = accs[l];
            const g = gids[l][i];
            const a = acc[g] as number;
            if (a == null || (isMin ? v < a : v > a)) acc[g] = v;
          }
        }
        return (l, g) => accs[l][g];
      }
      default: {
        const fn = typeof agg === 'function' ? agg : AGGREGATES[agg];
        const lists = levels.map((lv) => Array.from({ length: lv.size }, (): unknown[] => []));
        for (let i = 0; i < n; i++) {
          const v = get(data[indices[i]]);
          for (let l = 0; l < aggregateLevels; l++) lists[l][gids[l][i]].push(v);
        }
        return (l, g) => fn(lists[l][g]);
      }
    }
  });

  // 3. Children of each group (CSR, first-seen order) and leaf members.
  const childStart: Int32Array[] = [];
  const children: Int32Array[] = [];
  for (let l = 0; l < L - 1; l++) {
    const parent = levels[l + 1].parent!;
    const start = new Int32Array(levels[l].size + 1);
    for (let g = 0; g < parent.length; g++) start[parent[g] + 1]++;
    for (let g = 0; g < levels[l].size; g++) start[g + 1] += start[g];
    const cursor = start.slice(0, -1);
    const list = new Int32Array(parent.length);
    for (let g = 0; g < parent.length; g++) list[cursor[parent[g]]++] = g;
    childStart.push(start);
    children.push(list);
  }
  const leaf = levels[L - 1];
  const memberStart = new Int32Array(leaf.size + 1);
  for (let g = 0; g < leaf.size; g++) memberStart[g + 1] = memberStart[g] + leaf.count[g];
  const cursor = memberStart.slice(0, -1);
  const members = new Int32Array(n);
  for (let i = 0; i < n; i++) members[cursor[leaf.gid[i]]++] = indices[i];

  // 4. Emit the flat display list.
  const grand = (): void => {
    const aggregates: Record<string, unknown> = {};
    for (let a = 0; a < aggCols.length; a++) aggregates[aggCols[a].id] = results[a](L, 0);
    out.push({ kind: 'group', total: 'grand', id: '__hx_total:grand', colId: groupCols[0].id,
      value: 'Grand total', count: n, depth: 0, expanded: false, aggregates });
  };
  const emit = (l: number, g: number, parentId: string): void => {
    const lv = levels[l];
    const col = groupCols[l];
    const value = lv.values[lv.val ? lv.val[g] : g];
    const id = `${parentId}${col.id}:${String(value)}/`;
    const aggregates: Record<string, unknown> = {};
    for (let a = 0; a < aggCols.length; a++) aggregates[aggCols[a].id] = results[a](l, g);
    const group: GroupRow = { kind: 'group', id, colId: col.id, value, depth: l, count: lv.count[g], expanded: false, aggregates };
    const expanded = !collapsed.has(id) && (opened?.has(id) || (isOpen ? isOpen(group) : depth < 0 || l < depth));
    group.expanded = expanded;
    out.push(group);
    if (!expanded) return;
    const summary: GroupRow | undefined = groupTotalRow ? {
      ...group, total: 'group', id: '__hx_total:group:' + id,
      value: 'Total ' + String(value ?? ''), expanded: false,
    } : undefined;
    if (summary && groupTotalRow === 'top') out.push(summary);
    if (l === L - 1) {
      for (let k = memberStart[g], end = memberStart[g + 1]; k < end; k++) out.push(members[k]);
    } else {
      const start = childStart[l];
      const list = children[l];
      for (let k = start[g], end = start[g + 1]; k < end; k++) emit(l + 1, list[k], id);
    }
    if (summary && groupTotalRow === 'bottom') out.push(summary);
  };
  if (grandTotalRow === 'top') grand();
  for (let g = 0; g < levels[0].size; g++) emit(0, g, '');
  if (grandTotalRow === 'bottom') grand();
  return out;
}

/* ------------------------------------------------------------------ */
/* Row model                                                           */
/* ------------------------------------------------------------------ */

/**
 * Read-only view of the rows to display. Data rows are materialized
 * lazily so a million-row grid does not allocate a million objects.
 */
export class RowModel<T> {
  readonly count: number;
  private idToIndex: Map<RowId, number> | null = null;

  constructor(
    private readonly data: readonly T[],
    private readonly getId: (row: T, index: number) => RowId,
    private readonly flat: Int32Array | null,
    private readonly entries: DisplayEntry[] | null,
    private readonly leafDepth: number,
    /** Filtered leaf count before local grouping, expansion and summaries. */
    readonly filteredLeafCount?: number,
  ) {
    this.count = entries ? entries.length : flat!.length;
  }

  get(i: number): DisplayRow<T> | undefined {
    if (i < 0 || i >= this.count) return undefined;
    if (this.entries) {
      const e = this.entries[i];
      return typeof e === 'number' ? this.dataRow(e, this.leafDepth) : e;
    }
    return this.dataRow(this.flat![i], 0);
  }

  /** Source data index for a display index, or -1 for group rows. */
  sourceIndex(i: number): number {
    if (this.entries) {
      const e = this.entries[i];
      return typeof e === 'number' ? e : -1;
    }
    return this.flat![i] ?? -1;
  }

  indexOfId(id: RowId): number {
    if (!this.idToIndex) {
      const m = new Map<RowId, number>();
      for (let i = 0; i < this.count; i++) {
        const row = this.get(i)!;
        m.set(row.id, i);
      }
      this.idToIndex = m;
    }
    return this.idToIndex.get(id) ?? -1;
  }

  /** Display rows `start` to `end` (exclusive) as a new model. Shares the index buffer. */
  slice(start: number, end: number): RowModel<T> {
    const a = Math.max(0, Math.min(start, this.count)), b = Math.max(a, Math.min(end, this.count));
    return new RowModel(this.data, this.getId, this.flat ? this.flat.subarray(a, b) : null,
      this.entries ? this.entries.slice(a, b) : null, this.leafDepth, this.filteredLeafCount ?? this.count);
  }

  /** Ids of all data rows (excluding groups) in display order. */
  dataIds(): RowId[] {
    const ids: RowId[] = [];
    for (let i = 0; i < this.count; i++) {
      const s = this.sourceIndex(i);
      if (s >= 0) ids.push(this.getId(this.data[s], s));
    }
    return ids;
  }

  private dataRow(sourceIndex: number, depth: number): DataRow<T> {
    const data = this.data[sourceIndex];
    return { kind: 'data', id: this.getId(data, sourceIndex), sourceIndex, data, depth };
  }
}
