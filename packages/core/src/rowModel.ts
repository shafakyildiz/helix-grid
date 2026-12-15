import type {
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

export function compileFilter(filter: ColumnFilter): (value: unknown) => boolean {
  switch (filter.kind) {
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
      const set = new Set(filter.values);
      return (v) => set.has(v);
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
    const col = colById.get(id);
    if (col) tests.push({ get: col.getValue, test: compileFilter(filters[id]) });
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
 * Sorts row indices. Values are extracted once per row into flat arrays
 * (numbers into Float64Array) so the comparator never calls getters.
 * Nulls always sort last regardless of direction. The sort is stable.
 */
export function sortRows<T>(data: readonly T[], indices: Int32Array, columns: Column<T>[], sort: SortItem[]): Int32Array {
  const colById = new Map(columns.map((c) => [c.id, c]));
  const specs = sort
    .map((s) => ({ col: colById.get(s.colId), dir: s.dir === 'desc' ? -1 : 1 }))
    .filter((s): s is { col: Column<T>; dir: 1 | -1 } => !!s.col);
  if (!specs.length || indices.length < 2) return indices;

  const n = indices.length;
  const maxIndex = data.length;
  type Key = { num: Float64Array | null; any: unknown[] | null; nulls: Uint8Array; dir: number; cmp?: Column<T>['def']['comparator'] };
  const keys: Key[] = specs.map(({ col, dir }) => {
    const nulls = new Uint8Array(maxIndex);
    const custom = col.def.comparator;
    // Probe value type to choose a fast path.
    let allNumeric = !custom;
    const raw: unknown[] = new Array(n);
    for (let i = 0; i < n; i++) {
      const v = col.getValue(data[indices[i]]);
      raw[i] = v;
      if (v == null || (typeof v === 'number' && Number.isNaN(v))) nulls[indices[i]] = 1;
      else if (allNumeric && typeof v !== 'number' && !(v instanceof Date)) allNumeric = false;
    }
    if (allNumeric) {
      const num = new Float64Array(maxIndex);
      for (let i = 0; i < n; i++) {
        const v = raw[i];
        num[indices[i]] = v instanceof Date ? v.getTime() : (v as number) ?? 0;
      }
      return { num, any: null, nulls, dir };
    }
    const any: unknown[] = new Array(maxIndex);
    for (let i = 0; i < n; i++) {
      const v = raw[i];
      any[indices[i]] = custom ? v : typeof v === 'string' ? v.toLowerCase() : v instanceof Date ? v.getTime() : v;
    }
    return { num: null, any, nulls, dir, cmp: custom };
  });

  const out = Int32Array.from(indices);
  const cmp = (a: number, b: number): number => {
    for (let k = 0; k < keys.length; k++) {
      const key = keys[k];
      const na = key.nulls[a];
      const nb = key.nulls[b];
      if (na || nb) {
        if (na && nb) continue;
        return na ? 1 : -1;
      }
      let r: number;
      if (key.num) {
        const x = key.num[a];
        const y = key.num[b];
        r = x < y ? -1 : x > y ? 1 : 0;
      } else if (key.cmp) {
        r = key.cmp(key.any![a], key.any![b], data[a], data[b]);
      } else {
        const x = key.any![a] as never;
        const y = key.any![b] as never;
        r = x < y ? -1 : x > y ? 1 : 0;
      }
      if (r !== 0) return r * key.dir;
    }
    return a - b; // stable
  };
  out.sort(cmp);
  return out;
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

export function groupRows<T>(
  data: readonly T[],
  indices: Int32Array,
  columns: Column<T>[],
  groupBy: string[],
  collapsed: ReadonlySet<string>,
): DisplayEntry[] {
  const colById = new Map(columns.map((c) => [c.id, c]));
  const groupCols = groupBy.map((id) => colById.get(id)).filter((c): c is Column<T> => !!c);
  const aggCols = columns.filter((c) => c.def.aggregate);
  const out: DisplayEntry[] = [];

  const walk = (rows: number[], depth: number, parentId: string) => {
    if (depth === groupCols.length) {
      for (const r of rows) out.push(r);
      return;
    }
    const col = groupCols[depth];
    // Map preserves first-seen order, which follows the current sort.
    const buckets = new Map<unknown, number[]>();
    for (const r of rows) {
      const v = col.getValue(data[r]);
      const key = v instanceof Date ? v.getTime() : v;
      let b = buckets.get(key);
      if (!b) buckets.set(key, (b = []));
      b.push(r);
    }
    for (const [value, members] of buckets) {
      const id = `${parentId}${col.id}:${String(value)}/`;
      const aggregates: Record<string, unknown> = {};
      for (const ac of aggCols) {
        const fn = typeof ac.def.aggregate === 'function' ? ac.def.aggregate : AGGREGATES[ac.def.aggregate!];
        aggregates[ac.id] = fn(members.map((m) => ac.getValue(data[m])));
      }
      const expanded = !collapsed.has(id);
      out.push({ kind: 'group', id, colId: col.id, value, depth, count: members.length, expanded, aggregates });
      if (expanded) walk(members, depth + 1, id);
    }
  };
  walk(Array.from(indices), 0, '');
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
