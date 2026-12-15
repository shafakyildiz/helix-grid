import { describe, expect, it } from 'vitest';
import { createGrid, columnRange, rowRange, computeLayout, resolveColumns } from '@helixgrid/core';

type P = { id: number; name: string; age: number | null; city: string };
const data: P[] = [
  { id: 1, name: 'Zed', age: 30, city: 'Paris' },
  { id: 2, name: 'amy', age: 25, city: 'Berlin' },
  { id: 3, name: 'Bob', age: null, city: 'Paris' },
  { id: 4, name: 'Cara', age: 25, city: 'Rome' },
];
const columns = [
  { field: 'name' },
  { field: 'age', type: 'number' as const, aggregate: 'sum' as const },
  { field: 'city' },
];
const ids = (g: ReturnType<typeof createGrid<P>>) => {
  const m = g.getRowModel();
  return Array.from({ length: m.count }, (_, i) => m.get(i)!).map((r) => (r.kind === 'data' ? r.data.id : `g:${String(r.value)}`));
};

describe('sorting', () => {
  it('sorts strings case-insensitively and cycles direction', () => {
    const g = createGrid({ data, columns, getRowId: (r) => r.id });
    g.toggleSort('name');
    expect(ids(g)).toEqual([2, 3, 4, 1]);
    g.toggleSort('name');
    expect(ids(g)).toEqual([1, 4, 3, 2]);
    g.toggleSort('name');
    expect(ids(g)).toEqual([1, 2, 3, 4]);
  });

  it('keeps nulls last in both directions and is stable for multi-sort', () => {
    const g = createGrid({ data, columns });
    g.setSort([{ colId: 'age', dir: 'asc' }, { colId: 'name', dir: 'desc' }]);
    expect(ids(g)).toEqual([4, 2, 1, 3]);
    g.setSort([{ colId: 'age', dir: 'desc' }]);
    expect(ids(g)).toEqual([1, 2, 4, 3]);
  });

  it('multi toggle appends a secondary sort', () => {
    const g = createGrid({ data, columns });
    g.toggleSort('city');
    g.toggleSort('name', true);
    expect(g.state.sort).toEqual([
      { colId: 'city', dir: 'asc' },
      { colId: 'name', dir: 'asc' },
    ]);
    expect(ids(g)).toEqual([2, 3, 1, 4]);
  });
});

describe('filtering', () => {
  it('applies column filters and quick filter together', () => {
    const g = createGrid({ data, columns });
    g.setFilter('city', { kind: 'text', op: 'equals', value: 'paris' });
    expect(ids(g)).toEqual([1, 3]);
    g.setQuickFilter('bo');
    expect(ids(g)).toEqual([3]);
    g.setFilter('city', null);
    g.setQuickFilter('');
    g.setFilter('age', { kind: 'number', op: 'between', value: 20, value2: 26 });
    expect(ids(g)).toEqual([2, 4]);
  });
});

describe('grouping', () => {
  it('groups with aggregates and collapses', () => {
    const g = createGrid({ data, columns });
    g.setGroupBy(['city']);
    expect(ids(g)).toEqual(['g:Paris', 1, 3, 'g:Berlin', 2, 'g:Rome', 4]);
    const first = g.getRowModel().get(0)!;
    expect(first.kind === 'group' && first.aggregates.age).toBe(30);
    g.toggleGroup(String(first.id));
    expect(ids(g)).toEqual(['g:Paris', 'g:Berlin', 2, 'g:Rome', 4]);
  });
});

describe('selection & editing', () => {
  it('selects ranges of rows and reports select-all state', () => {
    const g = createGrid({ data, columns, getRowId: (r) => r.id });
    g.selectRow(1);
    g.selectRow(3, 'range');
    expect([...g.state.selectedRows].sort()).toEqual([1, 2, 3]);
    expect(g.getSelectAllState()).toBe('some');
    g.selectAll();
    expect(g.getSelectAllState()).toBe('all');
  });

  it('commits edits immutably and parses numbers', () => {
    const g = createGrid({ data, columns: columns.map((c) => ({ ...c, editable: true })) });
    g.commitEdit({ row: 0, col: 1 }, '41');
    expect(g.state.data[0].age).toBe(41);
    expect(data[0].age).toBe(30);
  });

  it('copies a range as TSV', () => {
    const g = createGrid({ data, columns });
    g.setFocusedCell({ row: 0, col: 0 });
    g.setFocusedCell({ row: 1, col: 1 }, true);
    expect(g.getSelectionText()).toBe('Zed\t30\namy\t25');
  });
});

describe('layout & virtualization', () => {
  it('splits pinned regions and distributes flex', () => {
    const cols = resolveColumns([
      { id: 'a', width: 100, pinned: 'left' },
      { id: 'b', flex: 1 },
      { id: 'c', flex: 3 },
      { id: 'd', width: 50, pinned: 'right' },
    ]);
    const l = computeLayout(cols, { columnOrder: [], columnWidths: {}, columnPinned: {}, columnHidden: {} }, 550);
    expect(l.leftWidth).toBe(100);
    expect(l.rightWidth).toBe(50);
    expect(l.center.map((s) => s.width)).toEqual([100, 300]);
    expect(l.ordered.map((c) => c.id)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('computes visible ranges', () => {
    expect(rowRange(360, 200, 36, 1000, 0)).toEqual({ start: 10, end: 16 });
    const slots = [0, 100, 200, 300, 400].map((left) => ({ column: {} as never, left, width: 100 }));
    expect(columnRange(slots, 150, 120, 0)).toEqual({ start: 1, end: 3 });
  });

  it('sorts and filters a million rows quickly', () => {
    const big = Array.from({ length: 1_000_000 }, (_, i) => ({ id: i, v: (i * 7919) % 100003, s: `n${i % 977}` }));
    const g = createGrid({ data: big, columns: [{ field: 'v' }, { field: 's' }] });
    const t0 = performance.now();
    g.toggleSort('v');
    expect(g.getRowModel().count).toBe(1_000_000);
    const t1 = performance.now();
    g.setFilter('s', { kind: 'text', op: 'equals', value: 'n5' });
    const n = g.getRowModel().count;
    const t2 = performance.now();
    expect(n).toBeGreaterThan(1000);
    console.log(`1M sort: ${(t1 - t0).toFixed(0)}ms, filter+resort: ${(t2 - t1).toFixed(0)}ms`);
  });
});
