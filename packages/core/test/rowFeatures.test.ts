import { describe, expect, it, vi } from 'vitest';
import { Grid, HeightIndex, MAX_SCROLL_HEIGHT, TREE_COL_ID, rowRange, scrollScale, type GridOptions, type TreeDataOptions } from '../src';

describe('HeightIndex', () => {
  it('matches rowRange when uniform', () => {
    const h = new HeightIndex(1000, 36);
    expect(h.uniform).toBe(true);
    expect(h.total).toBe(36000);
    for (const top of [0, 1, 35, 36, 5000, 35600]) expect(h.range(top, 400, 4)).toEqual(rowRange(top, 400, 36, 1000, 4));
  });

  it('agrees with a naive layout in sparse and dense mode', () => {
    const n = 200;
    const extras = new Map([[3, 100], [4, 50], [150, 70], [199, 10], [500, 999]]);
    for (const base of [null, (i: number) => 20 + (i % 7) * 5]) {
      const h = new HeightIndex(n, 30, base, extras);
      expect(h.uniform).toBe(false);
      let y = 0;
      for (let i = 0; i < n; i++) {
        const b = base ? base(i) : 30;
        const full = b + (extras.get(i) ?? 0);
        expect(h.offset(i)).toBe(y);
        expect(h.height(i)).toBe(full);
        expect(h.baseHeight(i)).toBe(b);
        expect(h.extra(i)).toBe(extras.get(i) ?? 0);
        expect(h.indexAt(y)).toBe(i);
        expect(h.indexAt(y + full - 1)).toBe(i);
        y += full;
      }
      expect(h.total).toBe(y);
      expect(h.offset(n)).toBe(y);
      expect(h.indexAt(y + 1000)).toBe(n - 1);
    }
  });

  it('handles empty grids and invalid heights', () => {
    const e = new HeightIndex(0, 30);
    expect(e.indexAt(10)).toBe(-1);
    expect(e.range(0, 400)).toEqual({ start: 0, end: 0 });
    expect(new HeightIndex(3, 30, (i) => [NaN, -5, 10][i]).total).toBe(70);
  });

  it('reaches the last row through the scaled scroll space', () => {
    const n = 1_000_000;
    const h = new HeightIndex(n, 36, (i) => (i % 2 ? 60 : 30));
    const scale = scrollScale(h.total, 400);
    expect(scale).toBeGreaterThan(1);
    expect(h.range((MAX_SCROLL_HEIGHT - 400) * scale, 400, 0).end).toBe(n);
  });
});

interface F { path: string[]; size: number }
const f = (path: string, size: number): F => ({ path: path.split('/'), size });
const files = [f('docs', 0), f('docs/b.md', 5), f('docs/a.md', 3), f('src/core/grid.ts', 40), f('src/index.ts', 2), f('readme', 1)];

function fileGrid(tree: Partial<TreeDataOptions<F>> = {}, extra: Partial<GridOptions<F>> = {}) {
  return new Grid<F>({
    data: files,
    columns: [{ field: 'size', type: 'number', aggregate: 'sum' }],
    getRowId: (r) => r.path.join('/'),
    treeData: { getDataPath: (r) => r.path, defaultExpanded: Infinity, ...tree },
    ...extra,
  });
}
const shape = (g: Grid<any>) => {
  const m = g.getRowModel();
  return Array.from({ length: m.count }, (_, i) => {
    const r = m.get(i)!;
    return '  '.repeat(r.depth) + r.tree!.key;
  });
};

describe('tree data', () => {
  it('builds the hierarchy from paths, with fillers for missing levels', () => {
    const g = fileGrid();
    expect(shape(g)).toEqual(['docs', '  b.md', '  a.md', 'src', '  core', '    grid.ts', '  index.ts', 'readme']);
    const src = g.getRowModel().get(3)!;
    expect(src.kind).toBe('group');
    expect(src.tree).toMatchObject({ filler: true, childCount: 2, expanded: true, parentId: null });
    expect(g.state.columns[0]).toMatchObject({ id: TREE_COL_ID, header: 'Group' });
    expect(g.getRowModel().dataIds()).toHaveLength(files.length);
  });

  it('builds the hierarchy from nested children', () => {
    interface N { id: string; kids?: N[] }
    const g = new Grid<N>({
      data: [{ id: 'a', kids: [{ id: 'b', kids: [{ id: 'c' }] }, { id: 'd' }] }, { id: 'e' }],
      columns: [{ field: 'id' }],
      getRowId: (r) => r.id,
      treeData: { getChildren: (r) => r.kids, defaultExpanded: 1 },
    });
    expect(g.getRowModel().dataIds()).toEqual(['a', 'b', 'd', 'e']);
    g.expandAll();
    expect(g.getRowModel().dataIds()).toEqual(['a', 'b', 'c', 'd', 'e']);
    g.selectRow('c');
    expect(g.getSelectedRows().map((r) => r.id)).toEqual(['c']);
  });

  it('expands, collapses and goes to a depth', () => {
    const g = fileGrid({ defaultExpanded: 0 });
    expect(shape(g)).toEqual(['docs', 'src', 'readme']);
    g.toggleTreeRow('docs');
    expect(g.isTreeRowExpanded('docs')).toBe(true);
    expect(g.getRowCount()).toBe(5);
    g.expandToDepth(1);
    expect(shape(g)).toContain('  core');
    expect(shape(g)).not.toContain('    grid.ts');
    g.expandAll();
    expect(g.getRowCount()).toBe(8);
    g.setTreeRowExpanded('docs', false);
    expect(g.getRowCount()).toBe(6);
    g.collapseAll();
    expect(g.getRowCount()).toBe(3);
  });

  it('sorts within each level', () => {
    const g = fileGrid();
    g.setSort([{ colId: TREE_COL_ID, dir: 'asc' }]);
    expect(shape(g).slice(0, 3)).toEqual(['docs', '  a.md', '  b.md']);
    g.setSort([{ colId: 'size', dir: 'desc' }]);
    expect(shape(g).filter((k) => k.endsWith('.md'))).toEqual(['  b.md', '  a.md']);
  });

  it('filters, keeping ancestors and optionally children of matches', () => {
    const g = fileGrid();
    g.setQuickFilter('grid.ts');
    expect(shape(g)).toEqual(['src', '  core', '    grid.ts']);
    g.setQuickFilter('docs');
    expect(shape(g)).toEqual(['docs']);
    const g2 = fileGrid({ includeChildrenOfMatches: true });
    g2.setQuickFilter('docs');
    expect(shape(g2)).toEqual(['docs', '  b.md', '  a.md']);
    // Filler levels match by name.
    g2.setQuickFilter('SRC');
    expect(shape(g2)).toEqual(['src', '  core', '    grid.ts', '  index.ts']);
    g2.setQuickFilter('');
    g2.setFilter(TREE_COL_ID, { kind: 'text', op: 'equals', value: 'core' });
    expect(shape(g2)).toEqual(['src', '  core', '    grid.ts']);
  });

  it('rolls aggregates up over the filtered leaves', () => {
    const g = fileGrid({ defaultExpanded: 0 });
    const agg = (id: string) => {
      const m = g.getRowModel();
      return m.get(m.indexOfId(id))!.tree!.aggregates;
    };
    expect(agg('docs')).toEqual({ size: 8 });
    expect(agg('__hx_path:src')).toEqual({ size: 42 });
    expect(agg('readme')).toBeUndefined();
    g.setValueColumns([{ colId: 'size', aggFunc: 'max' }]);
    expect(agg('__hx_path:src')).toEqual({ size: 40 });
    g.setValueColumns([{ colId: 'size', aggFunc: 'sum' }]);
    g.setFilter('size', { kind: 'number', op: 'gt', value: 4 });
    expect(agg('docs')).toEqual({ size: 5 });
  });

  it('supports every aggregate, including custom functions', () => {
    const aggs = ['avg', 'min', 'max', 'count', 'first', 'last'] as const;
    const g = fileGrid({}, {
      columns: [
        ...aggs.map((a) => ({ id: a, field: 'size', aggregate: a })),
        { id: 'fn', field: 'size', aggregate: (v: unknown[]) => v.join('+') },
      ],
    });
    expect(g.getRowModel().get(0)!.tree!.aggregates).toEqual({ avg: 4, min: 3, max: 5, count: 2, first: 5, last: 3, fn: '5+3' });
  });

  it('expands, collapses and finds the parent with the arrow keys', () => {
    const g = fileGrid({ defaultExpanded: 0 });
    g.setFocusedCell({ row: 0, col: 0 });
    expect(g.treeArrow(0, 'left')).toBe(false);
    expect(g.treeArrow(0, 'right')).toBe(true);
    expect(g.treeArrow(0, 'right')).toBe(false);
    expect(g.treeArrow(2, 'left')).toBe(true);
    expect(g.state.focusedCell?.row).toBe(0);
    expect(g.treeArrow(0, 'left')).toBe(true);
    expect(g.getRowCount()).toBe(3);
  });

  it('round-trips expansion through JSON state', () => {
    const g = fileGrid();
    g.masterDetail = true;
    g.toggleTreeRow('docs');
    g.toggleDetail('readme');
    const g2 = fileGrid({ defaultExpanded: 0 });
    g2.setState(JSON.parse(JSON.stringify(g.getState())));
    expect(shape(g2)).toEqual(shape(g));
    expect(g2.isDetailExpanded('readme')).toBe(true);
  });

  it('switches on and off at runtime, keeping expansion when only options change', () => {
    const g = fileGrid({ defaultExpanded: 0 });
    g.toggleTreeRow('docs');
    g.setTreeData({ getDataPath: (r) => r.path });
    expect(g.isTreeRowExpanded('docs')).toBe(true);
    g.setTreeData(null);
    expect(g.getRowCount()).toBe(files.length);
    expect(g.getColumn(TREE_COL_ID)).toBeUndefined();
  });
});

describe('moving rows', () => {
  const flat = () => new Grid({ data: [1, 2, 3, 4].map((id) => ({ id })), columns: [{ field: 'id' }], getRowId: (r) => r.id });

  it('reorders flat rows, and emits ids when controlled', () => {
    const g = flat();
    expect(g.moveRow(1, 3, 'after')).toBe(true);
    expect(g.state.data.map((r) => r.id)).toEqual([2, 3, 1, 4]);
    g.callbacks.onRowOrderChange = vi.fn();
    g.moveRow(4, 2, 'before');
    expect(g.callbacks.onRowOrderChange).toHaveBeenCalledWith([4, 2, 3, 1]);
    expect(g.moveRow(2, 3, 'before')).toBe(false); // no change
    expect(g.moveRow(2, 3, 'inside')).toBe(false);
  });

  it('refuses to reorder sorted or grouped rows', () => {
    const g = flat();
    g.setSort([{ colId: 'id', dir: 'desc' }]);
    expect(g.canReorderRows()).toBe(false);
    expect(g.moveRow(1, 3, 'after')).toBe(false);
  });

  it('emits tree moves and rejects cycles', () => {
    const g = fileGrid();
    const onRowMove = (g.callbacks.onRowMove = vi.fn());
    expect(g.moveRow('readme', 'docs', 'inside')).toBe(true);
    expect(onRowMove).toHaveBeenLastCalledWith({ id: 'readme', newParentId: 'docs', index: 2, newParentPath: ['docs'] });
    g.moveRow('src/index.ts', 'docs/a.md', 'before');
    expect(onRowMove).toHaveBeenLastCalledWith({ id: 'src/index.ts', newParentId: 'docs', index: 1, newParentPath: ['docs'] });
    g.moveRow('docs/a.md', 'readme', 'after');
    expect(onRowMove).toHaveBeenLastCalledWith({ id: 'docs/a.md', newParentId: null, index: 3, newParentPath: [] });
    expect(g.moveRow('docs', 'docs/a.md', 'inside')).toBe(false);
    expect(g.moveRow('docs', 'docs', 'inside')).toBe(false);
    expect(g.moveRow('docs/a.md', 'docs/b.md', 'after')).toBe(false); // already there
  });
});

describe('row heights and details', () => {
  const make = (o: Partial<GridOptions<{ id: number }>> = {}) =>
    new Grid({ data: Array.from({ length: 10 }, (_, id) => ({ id })), columns: [{ field: 'id' }], getRowId: (r) => 'r' + r.id, rowHeight: 30, ...o });

  it('uses getRowHeight, following the display order', () => {
    const g = make({ getRowHeight: (r) => (r.kind === 'data' && r.data.id === 9 ? 100 : 30) });
    expect(g.getHeightIndex().total).toBe(370);
    expect(g.getHeightIndex().height(9)).toBe(100);
    g.setSort([{ colId: 'id', dir: 'desc' }]);
    expect(g.getHeightIndex().height(0)).toBe(100);
  });

  it('adds detail panels of expanded master rows only', () => {
    const g = make();
    expect(g.getHeightIndex().uniform).toBe(true);
    g.masterDetail = true;
    g.isRowMaster = (r) => r.id !== 1;
    g.detailHeight = 120;
    g.setDetailExpanded('r0', true);
    g.setDetailExpanded('r1', true);
    expect(g.getHeightIndex().offset(1)).toBe(150);
    expect(g.getHeightIndex().extra(1)).toBe(0);
    g.detailHeight = undefined;
    expect(g.getHeightIndex().extra(0)).toBe(g.detailHeightEstimate);
    g.setDetailHeight('r0', 79.2);
    expect(g.getHeightIndex().extra(0)).toBe(80);
    expect(g.getGridState()).not.toHaveProperty('detailHeights');
    g.toggleDetail('r0');
    expect(g.getHeightIndex().uniform).toBe(true);
  });
});
