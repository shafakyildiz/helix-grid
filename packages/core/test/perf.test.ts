import { describe, expect, it } from 'vitest';
import { resolveColumns } from '../src/columns';
import { AGGREGATES, filterRows, groupRows, sortRows, type DisplayEntry } from '../src/rowModel';
import type { Column, ColumnDef, GroupRow, SortItem } from '../src/types';

/* ------------------------------------------------------------------ */
/* Deterministic data                                                  */
/* ------------------------------------------------------------------ */

type Row = {
  id: number;
  name: string | null;
  email: string;
  country: string;
  city: string;
  mrr: number | null;
  seats: number;
  joined: Date;
  active: boolean;
};

const FIRST = ['Ada', 'amy', 'Bob', 'Çağla', 'Émile', 'Zoë', 'İlker', 'ılgın', 'Øyvind', 'Mia', 'Noah', 'Lena', 'Yusuf', 'Ömer', 'Şule', 'zack', 'Ángel', 'Björn', 'Chloé', 'Dmitri', 'Eve', 'Farah', 'Günther', 'Hana', 'Iris', 'José', 'Kai', 'Liam', 'Maëlle', 'Nils'];
const LAST = ['Allen', 'Brown', 'Çelik', 'Öztürk', 'Dubois', 'Évora', 'Fischer', 'García', 'Hansen', 'İnce', 'Jensen', 'Kaya', 'Lopez', 'Müller', 'Nakamura', 'O’Neil', 'Petrov', 'Quinn', 'Rossi', 'Şahin', 'Tanaka', 'Uçar', 'Vega', 'Weiß', 'Xu', 'Yılmaz', 'Zhang', 'de la Cruz', 'van Dijk', 'ågren'];
const GEO: [string, string[]][] = [
  ['Türkiye', ['İstanbul', 'Ankara', 'İzmir', 'Bursa', 'Şanlıurfa']],
  ['Germany', ['Berlin', 'München', 'Köln', 'Düsseldorf']],
  ['France', ['Paris', 'Lyon', 'Orléans', 'Besançon']],
  ['Spain', ['Madrid', 'Málaga', 'Córdoba']],
  ['United States', ['New York', 'San Francisco', 'Austin', 'Chicago', 'Seattle', 'Boston']],
  ['Japan', ['Tokyo', 'Ōsaka', 'Kyoto']],
  ['Brazil', ['São Paulo', 'Brasília', 'Rio de Janeiro']],
  ['Norway', ['Oslo', 'Tromsø', 'Bergen']],
  ['Iceland', ['Reykjavík', 'Akureyri']],
  ['Poland', ['Łódź', 'Kraków', 'Warszawa', 'Gdańsk']],
];

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeRows(n: number, seed = 42): Row[] {
  const r = rng(seed);
  const out: Row[] = new Array(n);
  const base = Date.UTC(2015, 0, 1);
  for (let i = 0; i < n; i++) {
    const [country, cities] = GEO[(r() * GEO.length) | 0];
    const first = FIRST[(r() * FIRST.length) | 0];
    const last = LAST[(r() * LAST.length) | 0];
    const nullName = r() < 0.01;
    const nullMrr = r() < 0.02;
    out[i] = {
      id: i,
      name: nullName ? null : `${first} ${last}`,
      email: `${first}.${last}.${i}@example.com`.toLowerCase(),
      country,
      city: cities[(r() * cities.length) | 0],
      mrr: nullMrr ? null : Math.round(r() * 500000) / 100,
      seats: (r() * 200) | 0,
      joined: new Date(base + Math.floor(r() * 3650) * 86400000),
      active: r() < 0.7,
    };
  }
  return out;
}

const defs: ColumnDef<Row>[] = [
  { field: 'id', type: 'number' },
  { field: 'name' },
  { field: 'email' },
  { field: 'country' },
  { field: 'city' },
  { field: 'mrr', type: 'number', aggregate: 'sum' },
  { id: 'mrrAvg', valueGetter: (r) => r.mrr, type: 'number', aggregate: 'avg' },
  { field: 'seats', type: 'number', aggregate: 'sum' },
  { field: 'joined', type: 'date' },
  { field: 'active', type: 'boolean' },
];
const columns = resolveColumns(defs);

const identity = (n: number) => {
  const a = new Int32Array(n);
  for (let i = 0; i < n; i++) a[i] = i;
  return a;
};

/* ------------------------------------------------------------------ */
/* Naive reference implementations (the original algorithms)           */
/* ------------------------------------------------------------------ */

function refSort<T>(data: readonly T[], indices: Int32Array, cols: Column<T>[], sort: SortItem[]): number[] {
  const specs = sort.map((s) => ({ col: cols.find((c) => c.id === s.colId)!, dir: s.dir === 'desc' ? -1 : 1 }));
  const isNull = (v: unknown) =>
    v == null || (typeof v === 'number' && Number.isNaN(v)) || (v instanceof Date && Number.isNaN(v.getTime()));
  const norm = (v: unknown) => (typeof v === 'string' ? v.toLowerCase() : v instanceof Date ? v.getTime() : v);
  return Array.from(indices).sort((a, b) => {
    for (const { col, dir } of specs) {
      const x = col.getValue(data[a]);
      const y = col.getValue(data[b]);
      const nx = isNull(x);
      const ny = isNull(y);
      if (nx || ny) {
        if (nx && ny) continue;
        return nx ? 1 : -1;
      }
      let r: number;
      if (col.def.comparator) r = col.def.comparator(x, y, data[a], data[b]);
      else {
        const p = norm(x) as never;
        const q = norm(y) as never;
        r = p < q ? -1 : p > q ? 1 : 0;
      }
      if (r !== 0) return r * dir;
    }
    return a - b;
  });
}

function refGroup<T>(data: readonly T[], indices: Int32Array, cols: Column<T>[], groupBy: string[], collapsed: ReadonlySet<string>): DisplayEntry[] {
  const groupCols = groupBy.map((id) => cols.find((c) => c.id === id)!);
  const aggCols = cols.filter((c) => c.def.aggregate);
  const out: DisplayEntry[] = [];
  const walk = (rows: number[], depth: number, parentId: string) => {
    if (depth === groupCols.length) {
      for (const r of rows) out.push(r);
      return;
    }
    const col = groupCols[depth];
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

function time<R>(label: string, fn: () => R, runs = 3): { ms: number; result: R } {
  let best = Infinity;
  let result!: R;
  for (let i = 0; i < runs; i++) {
    const t0 = performance.now();
    result = fn();
    best = Math.min(best, performance.now() - t0);
  }
  console.log(`[perf] ${label}: ${best.toFixed(1)}ms`);
  return { ms: best, result };
}

/* ------------------------------------------------------------------ */
/* Correctness on a 50K sample                                         */
/* ------------------------------------------------------------------ */

describe('row pipeline correctness (50K sample vs naive reference)', () => {
  const sample = makeRows(50_000, 7);
  // Every third row, so tie-breaking by source index is exercised on a non-contiguous index set.
  const idx = identity(sample.length).filter((i) => i % 3 !== 1);
  const sorts: SortItem[][] = [
    [{ colId: 'name', dir: 'asc' }],
    [{ colId: 'name', dir: 'desc' }],
    [{ colId: 'mrr', dir: 'asc' }],
    [{ colId: 'mrr', dir: 'desc' }],
    [{ colId: 'joined', dir: 'desc' }],
    [{ colId: 'active', dir: 'asc' }],
    [{ colId: 'country', dir: 'asc' }, { colId: 'city', dir: 'desc' }, { colId: 'mrr', dir: 'asc' }],
    [{ colId: 'seats', dir: 'desc' }, { colId: 'name', dir: 'asc' }],
    [{ colId: 'email', dir: 'asc' }],
  ];
  for (const sort of sorts) {
    it(`sorts by ${sort.map((s) => `${s.colId} ${s.dir}`).join(', ')}`, () => {
      expect(Array.from(sortRows(sample, idx, columns, sort))).toEqual(refSort(sample, idx, columns, sort));
    });
  }

  it('sorts with a custom comparator', () => {
    const cols = resolveColumns<Row>([
      ...defs,
      { id: 'byLen', valueGetter: (r) => r.city, comparator: (a, b) => String(a).length - String(b).length },
    ]);
    const sort: SortItem[] = [{ colId: 'byLen', dir: 'desc' }, { colId: 'country', dir: 'asc' }, { colId: 'mrr', dir: 'asc' }];
    expect(Array.from(sortRows(sample, idx, cols, sort))).toEqual(refSort(sample, idx, cols, sort));
  });

  it('sorts high-cardinality strings (no dictionary) case-insensitively and stably', () => {
    const many = makeRows(150_000, 11);
    const cols = resolveColumns<Row>([{ id: 'tag', valueGetter: (r) => (r.name == null ? null : `${r.name} #${r.id % 100_000}`) }]);
    const all = identity(many.length);
    for (const dir of ['asc', 'desc'] as const) {
      const sort: SortItem[] = [{ colId: 'tag', dir }];
      expect(Array.from(sortRows(many, all, cols, sort))).toEqual(refSort(many, all, cols, sort));
    }
  }, 20_000); // the naive reference sort of 150K strings is slow when the suite runs in parallel

  it('sorts unordered input indices with ties broken by source index', () => {
    const shuffled = Int32Array.from(idx).reverse();
    const sort: SortItem[] = [{ colId: 'country', dir: 'desc' }];
    expect(Array.from(sortRows(sample, shuffled, columns, sort))).toEqual(refSort(sample, shuffled, columns, sort));
  });

  it('groups two levels with aggregates, matching the reference', () => {
    const sorted = sortRows(sample, idx, columns, [{ colId: 'mrr', dir: 'desc' }]);
    const groupBy = ['country', 'city'];
    expect(groupRows(sample, sorted, columns, groupBy, new Set())).toEqual(refGroup(sample, sorted, columns, groupBy, new Set()));
    const collapsed = new Set(['country:Türkiye/', 'country:France/city:Paris/']);
    expect(groupRows(sample, sorted, columns, groupBy, collapsed)).toEqual(refGroup(sample, sorted, columns, groupBy, collapsed));
  });

  it('groups with every built-in and a custom aggregate, by dates and booleans', () => {
    const cols = resolveColumns<Row>([
      { field: 'active' },
      { field: 'joined' },
      { field: 'country' },
      { id: 'min', valueGetter: (r) => r.mrr, aggregate: 'min' },
      { id: 'max', valueGetter: (r) => r.mrr, aggregate: 'max' },
      { id: 'count', valueGetter: (r) => r.mrr, aggregate: 'count' },
      { id: 'first', valueGetter: (r) => r.name, aggregate: 'first' },
      { id: 'last', valueGetter: (r) => r.name, aggregate: 'last' },
      { id: 'sumNull', valueGetter: (r) => r.mrr, aggregate: 'sum' },
      { id: 'distinct', valueGetter: (r) => r.city, aggregate: (vs) => new Set(vs).size },
    ]);
    const small = idx.subarray(0, 5000);
    for (const groupBy of [['active', 'country'], ['joined'], ['country', 'active', 'joined']]) {
      expect(groupRows(sample, small, cols, groupBy, new Set())).toEqual(refGroup(sample, small, cols, groupBy, new Set()));
    }
  });

  it('filters text with accents and Turkish casing', () => {
    const f = filterRows(sample, columns, { city: { kind: 'text', op: 'contains', value: 'İSTAN' } }, '', () => '');
    const needle = 'İSTAN'.toLowerCase();
    const ref = Array.from(identity(sample.length)).filter((i) => sample[i].city.toLowerCase().includes(needle));
    expect(Array.from(f)).toEqual(ref);
    expect(ref.length).toBeGreaterThan(0);
  });
});

/* ------------------------------------------------------------------ */
/* 1M-row timings                                                      */
/* ------------------------------------------------------------------ */

describe('row pipeline on 1M rows', { timeout: 60_000 }, () => {
  const N = 1_000_000;
  const rows = makeRows(N);
  const all = identity(N);
  // Generous limits (about 2x the targets) so CI noise does not cause failures.
  const SLACK = 2;

  it('string sort', () => {
    const { ms, result } = time('sort name asc (1M)', () => sortRows(rows, all, columns, [{ colId: 'name', dir: 'asc' }]));
    expect(result.length).toBe(N);
    expect(ms).toBeLessThan(250 * SLACK);
  });

  it('numeric sort', () => {
    const { ms, result } = time('sort mrr desc (1M)', () => sortRows(rows, all, columns, [{ colId: 'mrr', dir: 'desc' }]));
    expect(result.length).toBe(N);
    expect(ms).toBeLessThan(120 * SLACK);
  });

  it('multi-key sort', () => {
    time('sort country, city, mrr (1M)', () =>
      sortRows(rows, all, columns, [
        { colId: 'country', dir: 'asc' },
        { colId: 'city', dir: 'asc' },
        { colId: 'mrr', dir: 'desc' },
      ]),
    );
  });

  it('two-level grouping with 3 aggregates', () => {
    const { ms, result } = time('group country > city, sum/avg/sum (1M)', () => groupRows(rows, all, columns, ['country', 'city'], new Set()));
    expect((result[0] as GroupRow).kind).toBe('group');
    expect(ms).toBeLessThan(250 * SLACK);
  });

  it('text filter', () => {
    const { ms, result } = time('filter name contains "ül" (1M)', () =>
      filterRows(rows, columns, { name: { kind: 'text', op: 'contains', value: 'ül' } }, '', () => ''),
    );
    expect(result.length).toBeGreaterThan(0);
    expect(ms).toBeLessThan(100 * SLACK);
  });
});
