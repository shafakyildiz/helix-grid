// @vitest-environment jsdom
import { act, waitFor } from '@testing-library/react';
import { expect, it } from 'vitest';
import { createGrid, type Grid } from '../src';
import { installDomStubs, renderGrid } from './helpers';

installDomStubs();

type Row = { id: number; email: string };
const deferred = () => {
  let resolve!: (v: string | null) => void;
  const promise = new Promise<string | null>((r) => { resolve = r; });
  return { promise, resolve };
};

it('writes the value only after the validator resolves without a message', async () => {
  let check = deferred();
  const grid = createGrid<Row>({ data: [{ id: 1, email: 'a@x.io' }], getRowId: (r) => r.id,
    columns: [{ field: 'email', editable: true, validate: () => check.promise }] });
  grid.startEditing({ row: 0, col: 0 });
  const result = grid.finishEdit({ row: 0, col: 0 }, 'taken@x.io');
  expect(grid.state.editing).toBeNull();
  expect(grid.isCellPending(1, 'email')).toBe(true);
  expect(grid.state.data[0].email).toBe('a@x.io');
  check.resolve('Already in use');
  expect(await result.pending).toBe('Already in use');
  expect(grid.isCellPending(1, 'email')).toBe(false);
  expect(grid.state.data[0].email).toBe('a@x.io');

  check = deferred();
  grid.startEditing({ row: 0, col: 0 });
  const ok = grid.finishEdit({ row: 0, col: 0 }, 'free@x.io');
  check.resolve(null);
  expect(await ok.pending).toBeNull();
  expect(grid.state.data[0].email).toBe('free@x.io');
});

it('does not write over a row that changed while validating', async () => {
  const check = deferred();
  const grid = createGrid<Row>({ data: [{ id: 1, email: 'a@x.io' }], getRowId: (r) => r.id,
    columns: [{ field: 'email', editable: true, validate: () => check.promise }] });
  grid.startEditing({ row: 0, col: 0 });
  const result = grid.finishEdit({ row: 0, col: 0 }, 'b@x.io');
  grid.setData([{ id: 1, email: 'server@x.io' }]);
  check.resolve(null);
  expect(await result.pending).toMatch(/changed/);
  expect(grid.state.data[0].email).toBe('server@x.io');
});

it('marks the cell busy and shows the error in React', async () => {
  const check = deferred();
  let grid!: Grid<Row>;
  const { container } = renderGrid<Row>({ data: [{ id: 1, email: 'a@x.io' }], getRowId: (r) => r.id,
    columns: [{ field: 'email', editable: true, validate: () => check.promise }], gridRef: (g) => { if (g) grid = g; } });
  act(() => { grid.startEditing({ row: 0, col: 0 }); });
  const input = container.querySelector<HTMLInputElement>('.hx-editor input, input.hx-editor')!;
  act(() => {
    input.value = 'x@x.io';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  });
  await waitFor(() => expect(container.querySelector('.hx-cell.hx-pending')?.getAttribute('aria-busy')).toBe('true'));
  await act(async () => check.resolve('Already in use'));
  await waitFor(() => expect(container.querySelector('[role=alert]')?.textContent).toBe('Already in use'));
  expect(container.querySelector('.hx-pending')).toBeNull();
});
