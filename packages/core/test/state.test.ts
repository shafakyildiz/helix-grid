import { describe, expect, it } from 'vitest';
import {
  buildColumnTree,
  createGrid,
  dropInZone,
  moveColumns,
  removeFromZone,
  setValueAggFunc,
  treeLeaves,
  zoneColumnIds,
  type ColumnDef,
} from '@helixgrid/core';

type P = { id: number; name: string; age: number; city: string; team: string };
const data: P[] = [
  { id: 1, name: 'Zed', age: 30, city: 'Paris', team: 'a' },
  { id: 2, name: 'Amy', age: 25, city: 'Berlin', team: 'b' },
  { id: 3, name: 'Bob', age: 40, city: 'Paris', team: 'a' },
];
const columns: ColumnDef<P>[] = [
  { field: 'name' },
  { field: 'age', type: 'number', aggregate: 'sum' },
  { field: 'city' },
  { field: 'team', enablePivot: false },
];
const make = () => createGrid({ data, columns, getRowId: (r) => r.id });

describe('column state', () => {
  it('reports order, width, visibility, pin, sort, grouping and values', () => {
    const g = make();
    g.moveColumn('city', 'name');
    g.setColumnWidth('age', 99);
    g.setColumnHidden('team', true);
    g.pinColumn('name', 'left');
    g.setSort([{ colId: 'age', dir: 'desc' }, { colId: 'name', dir: 'asc' }]);
    g.setGroupBy(['city']);
    const st = g.getColumnState();
    expect(st.map((c) => c.colId)).toEqual(['city', 'name', 'age', 'team']);
    expect(st[2]).toEqual({ colId: 'age', width: 99, hide: false, pinned: null, sort: 'desc', sortIndex: 0, rowGroupIndex: null, pivotIndex: null, aggFunc: 'sum' });
    expect(st[1]).toMatchObject({ pinned: 'left', sort: 'asc', sortIndex: 1 });
    expect(st[0].rowGroupIndex).toBe(0);
    expect(st[3].hide).toBe(true);
  });

  it('round-trips through JSON into a fresh grid', () => {
    const a = make();
    a.moveColumn('team', null);
    a.moveColumn('age', 'name');
    a.setColumnWidth('city', 210);
    a.pinColumn('city', 'right');
    a.setSort([{ colId: 'name', dir: 'desc' }]);
    a.setGroupBy(['team', 'city']);
    a.setPivotMode(true);
    a.setPivotColumns(['name']);
    a.setValueColumns([{ colId: 'age', aggFunc: 'avg' }]);
    a.setFilter('age', { kind: 'number', op: 'gt', value: 20 });
    a.setQuickFilter('a');
    a.toggleGroup(a.getRowModel().get(0)!.id as string);
    a.selectRow(2);
    const json = JSON.parse(JSON.stringify(a.getState()));

    const b = make();
    b.setState(json);
    expect(b.getState()).toEqual(a.getState());
    expect(b.state.groupBy).toEqual(['team', 'city']);
    expect(b.state.valueColumns).toEqual([{ colId: 'age', aggFunc: 'avg' }]);
    expect(b.state.collapsedGroups.size).toBe(1);
    expect(b.getRowCount()).toBe(a.getRowCount());
  });

  it('applies partial items without touching other fields', () => {
    const g = make();
    g.setSort([{ colId: 'name', dir: 'asc' }]);
    g.setColumnWidth('age', 120);
    g.applyColumnState([{ colId: 'age', hide: true }], { applyOrder: false });
    expect(g.state.columnHidden.age).toBe(true);
    expect(g.state.columnWidths.age).toBe(120);
    expect(g.state.sort).toEqual([{ colId: 'name', dir: 'asc' }]);
    g.applyColumnState([{ colId: 'age', sort: 'desc' }, { colId: 'name', sort: null }, { colId: 'nope', hide: true }], { applyOrder: false });
    expect(g.state.sort).toEqual([{ colId: 'age', dir: 'desc' }]);
    g.applyColumnState([{ colId: 'age', width: null, aggFunc: null }], { applyOrder: false });
    expect(g.state.columnWidths.age).toBeUndefined();
    expect(g.state.valueColumns).toEqual([]);
  });
});

describe('filter state', () => {
  it('omits custom predicates and replaces the model', () => {
    const g = make();
    g.setFilter('name', { kind: 'text', op: 'contains', value: 'b' });
    g.setFilter('age', { kind: 'custom', test: () => true });
    expect(g.getFilterState()).toEqual({ name: { kind: 'text', op: 'contains', value: 'b' } });
    g.setFilterState({ city: { kind: 'set', values: ['Paris'] }, ghost: { kind: 'empty' } });
    expect(Object.keys(g.state.filters)).toEqual(['city']);
    expect(g.getRowCount()).toBe(2);
  });
});

describe('zones', () => {
  it('seeds value columns from aggregate and uses them for group aggregates', () => {
    const g = make();
    expect(g.state.valueColumns).toEqual([{ colId: 'age', aggFunc: 'sum' }]);
    g.setGroupBy(['city']);
    const first = () => g.getRowModel().get(0)!;
    expect(first()).toMatchObject({ kind: 'group', value: 'Paris', aggregates: { age: 70 } });
    setValueAggFunc(g, 'age', 'max');
    expect(first()).toMatchObject({ aggregates: { age: 40 } });
    removeFromZone(g, 'values', 'age');
    expect((first() as { aggregates: object }).aggregates).toEqual({});
    dropInZone(g, 'values', 'name');
    expect(g.state.valueColumns).toEqual([{ colId: 'name', aggFunc: 'count' }]);
    expect(first()).toMatchObject({ aggregates: { name: 2 } });
  });

  it('adds, reorders and keeps row groups and pivots exclusive', () => {
    const g = make();
    dropInZone(g, 'rowGroup', 'city');
    dropInZone(g, 'rowGroup', 'team', 0);
    expect(g.state.groupBy).toEqual(['team', 'city']);
    dropInZone(g, 'rowGroup', 'team', 2); // move to end
    expect(g.state.groupBy).toEqual(['city', 'team']);
    expect(dropInZone(g, 'pivot', 'team')).toBe(false); // enablePivot: false
    dropInZone(g, 'pivot', 'city');
    expect(g.state.pivotColumns).toEqual(['city']);
    expect(g.state.groupBy).toEqual(['team']);
    expect(zoneColumnIds(g.state, 'pivot')).toEqual(['city']);
  });
});

describe('column tree', () => {
  it('builds groups from children and follows column order', () => {
    const g = make();
    const defs = [
      { header: 'Person', groupId: 'person', children: [{ field: 'name' }, { field: 'age' }] },
      { field: 'city' },
      { field: 'team' },
    ] as unknown as ColumnDef<P>[];
    g.moveColumn('city', null);
    const tree = buildColumnTree(defs, g.state.columns, g.state.columnOrder);
    expect(tree.map((n) => n.id)).toEqual(['person', 'team', 'city']);
    expect(treeLeaves(tree[0]).map((c) => c.id)).toEqual(['name', 'age']);
  });

  it('moves several columns at once', () => {
    const g = make();
    moveColumns(g, ['name', 'age'], null);
    expect(g.getColumnState().map((c) => c.colId)).toEqual(['city', 'team', 'name', 'age']);
  });
});

it('restores directional cell ranges, focus and pivot totals from JSON', () => {
  const g = make();
  g.setPivotTotals(true);
  g.setCellRanges([{start:{row:0,col:0},end:{row:0,col:0}},{start:{row:2,col:2},end:{row:2,col:2}}]);
  g.moveFocus(-1,0,true);
  const copy = make();
  copy.setState(JSON.parse(JSON.stringify(g.getState())));
  expect(copy.state.selection).toEqual(g.state.selection);
  expect(copy.state.focusedCell).toEqual(g.state.focusedCell);
  expect(copy.getCellRanges()).toEqual(g.getCellRanges());
  expect(copy.getPivotTotals()).toBe(true);
  copy.setState({focusedCell:{row:100,col:100}});
  expect(copy.state.focusedCell).toEqual({row:2,col:3});
});

it('ignores invalid positions and clears ranges on empty data', () => {
  const g = make();
  g.setData([]);
  g.setState({cellRanges:[{start:{row:1,col:1},end:{row:2,col:1}}],focusedCell:{row:0,col:NaN}});
  expect(g.getCellRanges()).toEqual([]);
  expect(g.state.focusedCell).toBeNull();
});
