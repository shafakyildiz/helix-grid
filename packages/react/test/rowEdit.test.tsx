// @vitest-environment jsdom
import { act, fireEvent, waitFor } from '@testing-library/react';
import { expect, it } from 'vitest';
import type { Grid } from '../src';
import { installDomStubs, renderGrid } from './helpers';

installDomStubs();

type Row = { id: number; name: string; age: number; plan: string };
const columns = [
  { field: 'id' as const },
  { field: 'name' as const, editable: true, validate: (v: unknown) => (v ? null : 'Required') },
  { field: 'age' as const, type: 'number' as const, editable: true },
  { field: 'plan' as const, editable: true, meta: { options: ['Free', 'Pro'] } },
];

function setup() {
  let grid!: Grid<Row>;
  const utils = renderGrid<Row>({ data: [{ id: 1, name: 'Ada', age: 36, plan: 'Free' }, { id: 2, name: 'Bo', age: 20, plan: 'Pro' }],
    getRowId: (r) => r.id, columns, editType: 'fullRow', gridRef: (g) => { if (g) grid = g; } });
  return { ...utils, grid: () => grid };
}

it('edits every editable cell of the row and saves them together with Enter', () => {
  const { container, viewport, grid } = setup();
  fireEvent.doubleClick(container.querySelector('[data-row="0"] [data-col="0"]')!);
  const fields = container.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-row="0"] .hx-row-field');
  expect([...fields].map((f) => f.getAttribute('aria-label'))).toEqual(['Name', 'Age', 'Plan']);
  expect(document.activeElement).toBe(fields[0]);
  expect(container.querySelector('[data-row="0"]')!.classList.contains('hx-row-editing')).toBe(true);
  fireEvent.change(fields[0], { target: { value: 'Grace' } });
  fireEvent.change(fields[1], { target: { value: '41' } });
  fireEvent.change(fields[2], { target: { value: 'Pro' } });
  act(() => { fireEvent.keyDown(fields[1], { key: 'Enter' }); });
  expect(grid().state.data[0]).toMatchObject({ name: 'Grace', age: 41, plan: 'Pro' });
  expect(container.querySelector('.hx-row-field')).toBeNull();
  act(() => { fireEvent.keyDown(viewport, { key: 'z', ctrlKey: true }); });
  expect(grid().state.data[0]).toMatchObject({ name: 'Ada', age: 36, plan: 'Free' });
});

it('keeps the row open with errors, and Escape discards it', () => {
  const { container, grid } = setup();
  act(() => { grid().startEditing({ row: 1, col: 1 }); });
  const fields = () => container.querySelectorAll<HTMLInputElement>('[data-row="1"] .hx-row-field');
  fireEvent.change(fields()[0], { target: { value: '' } });
  fireEvent.change(fields()[1], { target: { value: 'old' } });
  act(() => { fireEvent.keyDown(fields()[0], { key: 'Enter' }); });
  expect(fields()[0].getAttribute('aria-invalid')).toBe('true');
  expect(fields()[1].getAttribute('aria-invalid')).toBe('true');
  expect(container.querySelector('[role=alert]')!.textContent).toBe('Name: Required · Age: Invalid value');
  expect(fields()[0].value).toBe('');
  act(() => { fireEvent.keyDown(fields()[0], { key: 'Escape' }); });
  expect(fields()).toHaveLength(0);
  expect(grid().state.data[1]).toMatchObject({ name: 'Bo', age: 20 });
});

it('saves when focus leaves the row but not when moving between its fields', async () => {
  const { container, grid } = setup();
  act(() => { grid().startEditing({ row: 0, col: 1 }); });
  const [name, age] = container.querySelectorAll<HTMLInputElement>('[data-row="0"] .hx-row-field');
  fireEvent.change(name, { target: { value: 'Lin' } });
  act(() => { fireEvent.blur(name, { relatedTarget: age }); });
  expect(grid().state.editing).not.toBeNull();
  act(() => { fireEvent.blur(age, { relatedTarget: document.body }); });
  await waitFor(() => expect(grid().state.data[0].name).toBe('Lin'));
  expect(grid().state.editing).toBeNull();
});
