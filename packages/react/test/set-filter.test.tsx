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

it('combines blank entries and counts each row once per tag within other filters', () => {
  const grid = createGrid({
    columns: [{field: 'tags'}, {field: 'region'}],
    data: [null, undefined, '', [], ['red', 'red'], ['red', 'blue'], 'hidden'].map((tags,i) =>
      ({tags, region: i === 6 ? 'UK' : 'TR'})),
  });
  grid.setFilter('region', {kind: 'set', values: ['TR']});
  const {getByLabelText, queryByLabelText} = render(
    <FilterPanel grid={grid} column={grid.getColumn('tags')!} onClose={() => {}} />
  );
  expect(queryByLabelText('hidden')).toBeNull();
  expect(getByLabelText('(Blank)').closest('label')?.querySelector('.hx-set-count')?.textContent).toBe('4');
  expect(getByLabelText('red').closest('label')?.querySelector('.hx-set-count')?.textContent).toBe('2');
  fireEvent.click(getByLabelText('red').closest('label')!.querySelector('button')!);
  expect(grid.getRowModel().count).toBe(2);
  expect(getByLabelText('blue')).toBeTruthy();
  fireEvent.click(getByLabelText('(Blank)').closest('label')!.querySelector('button')!);
  expect(grid.getRowModel().count).toBe(4);
});

it('matches cloned object entries and dates after JSON restoration', () => {
  const data = [1,1,2].map(id => ({product: {id}, day: new Date(id)}));
  const grid = createGrid({data, columns: [
    {field:'product', setFilterKey: v => String((v as {id:number}).id)},
    {field:'day', type:'date'},
  ]});
  grid.setFilter('product',{kind:'set', values: [{id:1}]});
  expect(grid.getRowModel().count).toBe(2);
  grid.setFilter('day',{kind:'set', values:[new Date(1)]});
  grid.setFilterState(JSON.parse(JSON.stringify(grid.getFilterState())));
  expect(grid.getRowModel().count).toBe(2);
  const {container} = render(<FilterPanel grid={grid} column={grid.getColumn('day')!} onClose={() => {}} />);
  expect(container.querySelectorAll('.hx-set-count')).toHaveLength(1);
  expect(container.querySelector('.hx-set-count')?.textContent).toBe('2');
});
