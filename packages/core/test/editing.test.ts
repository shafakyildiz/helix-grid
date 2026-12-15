import { describe, expect, it, vi } from 'vitest';
import { createGrid, resolveColumns, type CellValueChange } from '@helixgrid/core';
import { INVALID_VALUE, parseCellText, parseDelimited } from '../src/grid';

type P = { id: number; name: string; age: number | null; city: string; active: boolean; joined: Date | null };
const rows = (): P[] => [
  { id: 1, name: 'Ann', age: 30, city: 'Paris', active: true, joined: new Date(Date.UTC(2024, 0, 2, 9, 30)) },
  { id: 2, name: 'Bob', age: 25, city: 'Berlin', active: false, joined: null },
  { id: 3, name: 'Cid', age: null, city: 'Rome', active: false, joined: null },
  { id: 4, name: 'Dee', age: 41, city: 'Oslo', active: true, joined: null },
];
const columns = [
  { field: 'id', type: 'number' as const },
  { field: 'name', editable: true },
  { field: 'age', type: 'number' as const, editable: true },
  { field: 'city', editable: (r: P) => r.id !== 3 },
  { field: 'active', type: 'boolean' as const, editable: true },
  { field: 'joined', type: 'date' as const, editable: true },
];
const make = (data = rows()) => createGrid<P>({ data, columns, getRowId: (r) => r.id });
const col = (g: ReturnType<typeof make>, field: keyof P) => g.state.data.map((r) => r[field]);
const select = (g: ReturnType<typeof make>, r0: number, c0: number, r1 = r0, c1 = c0) => {
  g.setFocusedCell({ row: r0, col: c0 });
  g.setFocusedCell({ row: r1, col: c1 }, true);
};

describe('parseDelimited', () => {
  it('splits rows and tabs, ignoring one trailing newline', () => {
    expect(parseDelimited('a\tb\r\nc\td\r\n')).toEqual([['a', 'b'], ['c', 'd']]);
    expect(parseDelimited('x')).toEqual([['x']]);
    expect(parseDelimited('')).toEqual([]);
  });

  it('keeps empty cells and empty lines', () => {
    expect(parseDelimited('a\t\tc\n\nb\t')).toEqual([['a', '', 'c'], [''], ['b', '']]);
  });

  it('handles quoted cells with tabs, newlines and escaped quotes', () => {
    expect(parseDelimited('"a\tb"\t"line1\nline2"\n"say ""hi"""\tplain')).toEqual([
      ['a\tb', 'line1\nline2'],
      ['say "hi"', 'plain'],
    ]);
  });

  it('treats quotes inside unquoted cells and unterminated quotes literally', () => {
    expect(parseDelimited('5" disk\t"open')).toEqual([['5" disk', '"open']]);
  });

  it('round-trips getSelectionText', () => {
    const data = rows();
    data[0] = { ...data[0], name: 'A\t"quoted"\nname' };
    const g = make(data);
    select(g, 0, 1, 1, 3);
    const text = g.getSelectionText();
    expect(parseDelimited(text)).toEqual([
      ['A\t"quoted"\nname', '30', 'Paris'],
      ['Bob', '25', 'Berlin'],
    ]);
  });
});

describe('parseCellText', () => {
  const [num, bool, date, text] = resolveColumns<P>([
    { field: 'age', type: 'number' },
    { field: 'active', type: 'boolean' },
    { field: 'joined', type: 'date' },
    { field: 'name' },
  ]);
  const r = rows()[0];
  it('parses numbers leniently', () => {
    expect(parseCellText(num, '1,234.5', r, 1)).toBe(1234.5);
    expect(parseCellText(num, '$ 12', r, 1)).toBe(12);
    expect(parseCellText(num, '(7)', r, 1)).toBe(-7);
    expect(parseCellText(num, '  ', r, 1)).toBe(null);
    expect(parseCellText(num, 'abc', r, 1)).toBe(INVALID_VALUE);
  });
  it('parses booleans, dates and text', () => {
    expect(parseCellText(bool, 'TRUE', r, false)).toBe(true);
    expect(parseCellText(bool, 'no', r, true)).toBe(false);
    expect(parseCellText(bool, 'maybe', r, true)).toBe(INVALID_VALUE);
    const d = parseCellText(date, '2025-03-04', r, r.joined) as Date;
    expect(d.toISOString()).toBe('2025-03-04T09:30:00.000Z');
    expect(parseCellText(date, 'nope', r, null)).toBe(INVALID_VALUE);
    expect(parseCellText(text, ' hi ', r, 'x')).toBe(' hi ');
  });
  it('uses valueParser when present', () => {
    const [c] = resolveColumns<P>([{ field: 'name', valueParser: (t) => t.toUpperCase() }]);
    expect(parseCellText(c, 'abc', r, '')).toBe('ABC');
  });
});

describe('pasteText', () => {
  it('pastes a block at the selection, parsing per column and skipping read-only cells', () => {
    const g = make();
    select(g, 1, 1);
    const changes = g.pasteText('Zoe\t1,000\tNice\r\nYan\tx\tMilan\r\n');
    expect(col(g, 'name')).toEqual(['Ann', 'Zoe', 'Yan', 'Dee']);
    expect(col(g, 'age')).toEqual([30, 1000, null, 41]); // 'x' is not a number: skipped
    expect(col(g, 'city')).toEqual(['Paris', 'Nice', 'Rome', 'Oslo']); // row 3 city is read-only
    expect(changes).toHaveLength(4);
    expect(g.state.selection).toEqual({ start: { row: 1, col: 1 }, end: { row: 2, col: 3 } });
  });

  it('clips at the grid edge and never writes non-editable columns', () => {
    const g = make();
    select(g, 3, 0);
    g.pasteText('99\tZed\t5\tX\ttrue\t2020-01-01\textra\nmore');
    expect(g.state.data[3]).toMatchObject({ id: 4, name: 'Zed', age: 5, city: 'X', active: true });
    expect((g.state.data[3].joined as Date).toISOString()).toBe('2020-01-01T00:00:00.000Z');
  });

  it('fills the selected range with a single value', () => {
    const g = make();
    select(g, 0, 1, 3, 2);
    g.pasteText('7\n');
    expect(col(g, 'name')).toEqual(['7', '7', '7', '7']);
    expect(col(g, 'age')).toEqual([7, 7, 7, 7]);
  });

  it('tiles a block that divides the selection', () => {
    const g = make();
    select(g, 0, 1, 3, 1);
    g.pasteText('a\nb');
    expect(col(g, 'name')).toEqual(['a', 'b', 'a', 'b']);
  });

  it('maps through sorted display order and emits one batch with chained rows', () => {
    const g = make();
    g.setSort([{ colId: 'name', dir: 'desc' }]); // Dee, Cid, Bob, Ann
    const batch = vi.fn<(c: CellValueChange<P>[]) => void>();
    const single = vi.fn();
    g.callbacks.onCellValuesChange = batch;
    g.callbacks.onCellValueChange = single;
    select(g, 0, 1);
    g.pasteText('N1\t1\nN2\t2');
    expect(single).not.toHaveBeenCalled();
    expect(batch).toHaveBeenCalledTimes(1);
    const changes = batch.mock.calls[0][0];
    expect(changes.map((c) => [c.rowId, c.column.id, c.newValue])).toEqual([
      [4, 'name', 'N1'],
      [4, 'age', 1],
      [3, 'name', 'N2'],
      [3, 'age', 2],
    ]);
    // the second change of a row builds on the first
    expect(changes[1].newRow).toMatchObject({ name: 'N1', age: 1 });
    expect(g.state.data[3].name).toBe('Dee'); // handler owns the data
  });

  it('falls back to one onCellValueChange per change', () => {
    const g = make();
    const data = g.state.data.slice();
    g.callbacks.onCellValueChange = (c) => {
      data[c.sourceIndex] = c.newRow;
    };
    select(g, 0, 1);
    g.pasteText('Q\t9');
    expect(data[0]).toMatchObject({ name: 'Q', age: 9 });
  });

  it('skips group rows (positionally)', () => {
    const g = make();
    g.setGroupBy(['city']);
    const m = g.getRowModel();
    const kinds = [0, 1, 2].map((i) => m.get(i)!);
    expect(kinds.map((r) => r.kind)).toEqual(['group', 'data', 'group']);
    select(g, 0, 1);
    g.pasteText('x\ny\nz');
    const target = kinds[1];
    expect(g.state.data.filter((r) => ['x', 'y', 'z'].includes(r.name))).toEqual([
      { ...(target.kind === 'data' ? target.data : null), name: 'y' },
    ]);
  });
});

describe('clearSelectedCells', () => {
  it('clears editable cells in the range by type', () => {
    const g = make();
    select(g, 0, 0, 2, 4);
    const changes = g.clearSelectedCells();
    expect(col(g, 'id')).toEqual([1, 2, 3, 4]);
    expect(col(g, 'name')).toEqual(['', '', '', 'Dee']);
    expect(col(g, 'age')).toEqual([null, null, null, 41]);
    expect(col(g, 'city')).toEqual(['', '', 'Rome', 'Oslo']);
    expect(col(g, 'active')).toEqual([false, false, false, true]);
    expect(changes).toHaveLength(8);
  });
});

describe('fillDown', () => {
  it('copies the top row of the range down', () => {
    const g = make();
    select(g, 0, 1, 2, 2);
    g.fillDown();
    expect(col(g, 'name')).toEqual(['Ann', 'Ann', 'Ann', 'Dee']);
    expect(col(g, 'age')).toEqual([30, 30, 30, 41]);
  });

  it('copies the row above into a single-row selection', () => {
    const g = make();
    select(g, 3, 1);
    g.fillDown();
    expect(col(g, 'name')).toEqual(['Ann', 'Bob', 'Cid', 'Cid']);
    select(g, 0, 1);
    expect(g.fillDown()).toEqual([]);
  });
});

describe('undo / redo', () => {
  it('undoes and redoes edits, pastes and clears as batches', () => {
    const g = make();
    g.commitEdit({ row: 0, col: 1 }, 'Amy');
    select(g, 1, 1, 2, 2);
    g.pasteText('X\t1\nY\t2');
    select(g, 0, 2, 3, 2);
    g.clearSelectedCells();
    expect(col(g, 'age')).toEqual([null, null, null, null]);

    g.undo();
    expect(col(g, 'age')).toEqual([30, 1, 2, 41]);
    expect(g.state.selection).toEqual({ start: { row: 0, col: 2 }, end: { row: 3, col: 2 } });
    g.undo();
    expect(col(g, 'name')).toEqual(['Amy', 'Bob', 'Cid', 'Dee']);
    expect(col(g, 'age')).toEqual([30, 25, null, 41]);
    g.undo();
    expect(col(g, 'name')).toEqual(['Ann', 'Bob', 'Cid', 'Dee']);
    expect(g.canUndo()).toBe(false);
    expect(g.undo()).toEqual([]);

    g.redo();
    g.redo();
    expect(col(g, 'name')).toEqual(['Amy', 'X', 'Y', 'Dee']);
    expect(g.canRedo()).toBe(true);
    g.commitEdit({ row: 3, col: 1 }, 'New');
    expect(g.canRedo()).toBe(false);
  });

  it('works with controlled data by row id after re-sorting', () => {
    let data = rows();
    const g = make(data);
    g.callbacks.onCellValuesChange = (cs) => {
      data = data.slice();
      for (const c of cs) data[c.sourceIndex] = c.newRow;
      g.setData(data);
    };
    g.callbacks.onCellValueChange = (c) => g.callbacks.onCellValuesChange!([c]);
    select(g, 0, 2, 1, 2);
    g.pasteText('100');
    expect(data.map((r) => r.age)).toEqual([100, 100, null, 41]);
    g.setSort([{ colId: 'age', dir: 'asc' }]);
    g.undo();
    expect(data.map((r) => r.age)).toEqual([30, 25, null, 41]);
    // selection follows the undone cells in the current (sorted) order: 41, 100, 100, null → rows 1..2
    expect(g.state.selection).toEqual({ start: { row: 1, col: 2 }, end: { row: 2, col: 2 } });
  });

  it('caps history', () => {
    const g = make();
    g.historyLimit = 3;
    for (let i = 0; i < 5; i++) g.commitEdit({ row: 0, col: 1 }, 'v' + i);
    let n = 0;
    while (g.canUndo()) {
      g.undo();
      n++;
    }
    expect(n).toBe(3);
    expect(g.state.data[0].name).toBe('v1');
  });

  it('does not record no-op edits', () => {
    const g = make();
    g.commitEdit({ row: 0, col: 1 }, 'Ann');
    g.commitEdit({ row: 0, col: 2 }, 'not a number');
    expect(g.canUndo()).toBe(false);
  });
});
