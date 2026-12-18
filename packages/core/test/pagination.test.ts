import { describe, expect, it } from 'vitest';
import { createGrid, exportCsv } from '@helixgrid/core';

type R = { id: number; team: string; score: number };
const data: R[] = Array.from({ length: 23 }, (_, i) => ({ id: i + 1, team: i % 2 ? 'odd' : 'even', score: i }));
const columns = [{ field: 'id', type: 'number' as const }, { field: 'team' }, { field: 'score', type: 'number' as const }];
const ids = (g: ReturnType<typeof createGrid<R>>) => {
  const m = g.getRowModel();
  return Array.from({ length: m.count }, (_, i) => m.get(i)!).map((r) => (r.kind === 'data' ? r.data.id : 'group'));
};

describe('client-side pagination', () => {
  it('is off by default', () => {
    const g = createGrid({ data, columns, getRowId: (r) => r.id });
    expect(g.getPageSize()).toBe(0);
    expect(g.getPageCount()).toBe(1);
    expect(g.getRowModel().count).toBe(23);
  });

  it('shows one page at a time and clamps the page index', () => {
    const g = createGrid({ data, columns, getRowId: (r) => r.id, initialState: { pageSize: 10 } });
    expect(g.getPageCount()).toBe(3);
    expect(ids(g)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    g.setPage(2);
    expect(ids(g)).toEqual([21, 22, 23]);
    expect(g.getPageOffset()).toBe(20);
    g.setPage(99);
    expect(g.getPage()).toBe(2);
    g.setPage(-4);
    expect(g.getPage()).toBe(0);
  });

  it('pages the sorted and filtered rows, and filtering returns to the first page', () => {
    const g = createGrid({ data, columns, getRowId: (r) => r.id, initialState: { pageSize: 5 } });
    g.toggleSort('score');
    g.toggleSort('score'); // desc
    g.setPage(1);
    expect(ids(g)).toEqual([18, 17, 16, 15, 14]);
    g.setFilter('team', { kind: 'text', op: 'equals', value: 'odd' });
    expect(g.getPage()).toBe(0);
    expect(g.getPageCount()).toBe(3); // 11 odd-team rows
    expect(ids(g)).toEqual([22, 20, 18, 16, 14]);
    expect(g.getRowModel().filteredLeafCount).toBe(11);
  });

  it('clamps when rows disappear under the current page', () => {
    const g = createGrid({ data, columns, getRowId: (r) => r.id, initialState: { pageSize: 10, page: 2 } });
    g.setData(data.slice(0, 12));
    expect(g.getPage()).toBe(1);
    expect(ids(g)).toEqual([11, 12]);
  });

  it('keeps the first visible row when the page size changes', () => {
    const g = createGrid({ data, columns, getRowId: (r) => r.id, initialState: { pageSize: 5, page: 3 } });
    expect(ids(g)[0]).toBe(16);
    g.setPageSize(10);
    expect(g.getPage()).toBe(1);
    expect(ids(g)[0]).toBe(11);
    g.setPageSize(0);
    expect(g.getRowModel().count).toBe(23);
  });

  it('selects, exports and counts across every page', () => {
    const g = createGrid({ data, columns, getRowId: (r) => r.id, initialState: { pageSize: 10 } });
    g.selectAll();
    expect(g.state.selectedRows.size).toBe(23);
    expect(g.getSelectAllState()).toBe('all');
    expect(exportCsv(g).trim().split('\n')).toHaveLength(24);
  });

  it('round-trips the page through saved state', () => {
    const g = createGrid({ data, columns, getRowId: (r) => r.id, initialState: { pageSize: 10 } });
    g.setPage(1);
    const saved = JSON.parse(JSON.stringify(g.getState()));
    expect(saved.pagination).toEqual({ page: 1, pageSize: 10 });
    const h = createGrid({ data, columns, getRowId: (r) => r.id });
    h.setState(saved);
    expect(ids(h)[0]).toBe(11);
  });

  it('does not page remote data', () => {
    const g = createGrid({ data, columns, getRowId: (r) => r.id, initialState: { pageSize: 10 } });
    g.remoteData = true;
    expect(g.getPageSize()).toBe(0);
  });
});

describe('hideGroupedColumns', () => {
  it('hides a column while grouped by it and restores it after', () => {
    const g = createGrid({ data, columns, getRowId: (r) => r.id, hideGroupedColumns: true });
    const visible = () => g.getLayout(800).ordered.map((c) => c.id);
    expect(visible()).toContain('team');
    g.setGroupBy(['team']);
    expect(visible()).not.toContain('team');
    expect(g.state.columnHidden.team).toBeUndefined();
    g.setGroupBy([]);
    expect(visible()).toContain('team');
  });

  it('keeps grouped columns visible by default', () => {
    const g = createGrid({ data, columns, getRowId: (r) => r.id });
    g.setGroupBy(['team']);
    expect(g.getLayout(800).ordered.map((c) => c.id)).toContain('team');
  });
});
