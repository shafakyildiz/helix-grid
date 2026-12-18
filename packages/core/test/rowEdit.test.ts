import { expect, it } from 'vitest';
import { createGrid } from '../src';

type Row = { id: number; name: string; age: number; note: string };
const make = () => createGrid<Row>({
  data: [{ id: 1, name: 'Ada', age: 36, note: 'x' }], getRowId: (r) => r.id, editType: 'fullRow',
  columns: [{ field: 'id' }, { field: 'name', editable: true, validate: (v) => (v ? null : 'Required') },
    { field: 'age', type: 'number', editable: true }, { field: 'note', editable: true }],
});

it('starts a row edit from a read-only cell on the first editable cell', () => {
  const grid = make();
  expect(grid.startEditing({ row: 0, col: 0 })).toBe(true);
  expect(grid.state.editing).toEqual({ row: 0, col: 1 });
});

it('writes every changed cell as one undo step', () => {
  const grid = make();
  grid.startEditing({ row: 0, col: 1 });
  const result = grid.finishRowEdit(0, { name: 'Grace', age: '40', note: 'x' });
  expect(result.errors).toEqual({});
  expect(result.changes.map((c) => c.column.id)).toEqual(['name', 'age']);
  expect(grid.state.data[0]).toMatchObject({ name: 'Grace', age: 40 });
  expect(grid.state.editing).toBeNull();
  grid.undo();
  expect(grid.state.data[0]).toMatchObject({ name: 'Ada', age: 36 });
});

it('keeps editing and writes nothing while any cell is invalid', () => {
  const grid = make();
  grid.startEditing({ row: 0, col: 1 });
  const result = grid.finishRowEdit(0, { name: '', age: 'abc' });
  expect(result.errors).toEqual({ name: 'Required', age: 'Invalid value' });
  expect(grid.state.editing).not.toBeNull();
  expect(grid.state.data[0].name).toBe('Ada');
});

it('waits for asynchronous validators across the row', async () => {
  let resolve!: (v: string | null) => void;
  const grid = createGrid<Row>({ data: [{ id: 1, name: 'Ada', age: 36, note: '' }], getRowId: (r) => r.id, editType: 'fullRow',
    columns: [{ field: 'name', editable: true, validate: () => new Promise((r) => { resolve = r; }) }, { field: 'age', type: 'number', editable: true }] });
  grid.startEditing({ row: 0, col: 0 });
  const result = grid.finishRowEdit(0, { name: 'Grace', age: '1' });
  expect(grid.isCellPending(1, 'name')).toBe(true);
  resolve(null);
  expect(await result.pending).toBeNull();
  expect(grid.state.data[0]).toMatchObject({ name: 'Grace', age: 1 });
});
