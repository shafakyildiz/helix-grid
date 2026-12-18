// @vitest-environment jsdom
import { fireEvent, render } from '@testing-library/react';
import { expect, it } from 'vitest';
import { createGrid } from '@helixgrid/core';
import { FilterPanel } from '../src/FilterPanel';
import { installDomStubs } from './helpers';

installDomStubs();

it('virtualizes, searches and filters 100,000 distinct values without truncation', () => {
  const grid = createGrid({
    columns: [{field: 'name'}],
    data: Array.from({length: 100_000}, (_, i) => ({name: 'Item ' + i})),
  });
  const { container, getByLabelText, getByText } = render(
    <FilterPanel grid={grid} column={grid.getColumn('name')!} onClose={() => {}} />
  );
  fireEvent.click(getByText('Values'));
  expect(container.querySelectorAll('.hx-set-item').length).toBeLessThan(25);
  expect(grid.getRowModel().count).toBe(100_000);
  const list = container.querySelector('.hx-set-list')!;
  fireEvent.scroll(list, {target: {scrollTop: 2_799_780}});
  expect(getByLabelText('Item 99999')).toBeTruthy();
  fireEvent.change(getByLabelText('Search values'), {target: {value: 'item 80001'}});
  fireEvent.click(getByText('Only'));
  expect(grid.getRowModel().count).toBe(1);
  expect(grid.state.filters.name).toEqual({kind: 'set', values: ['Item 80001']});
  fireEvent.click(getByText('Clear'));
  expect(grid.getRowModel().count).toBe(100_000);
});
