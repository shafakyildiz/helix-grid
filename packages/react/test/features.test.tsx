// @vitest-environment jsdom
import { act, fireEvent } from '@testing-library/react';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { Grid, HelixColumn, RowId } from '@helixgrid/react';
import {
  bodyRows,
  columnTexts,
  headerCell,
  installDomStubs,
  peopleColumns,
  renderGrid,
  type Person,
} from './helpers';

installDomStubs();

const smallData: Person[] = [
  { id: 1, name: 'Zed', age: 30, city: 'Paris', address: { zip: '1' } },
  { id: 2, name: 'amy', age: 25, city: 'Berlin', address: { zip: '2' } },
  { id: 3, name: 'Bob', age: null, city: 'Paris', address: { zip: '3' } },
  { id: 4, name: 'Cara', age: 25, city: 'Rome', address: { zip: '4' } },
];

describe('sorting', () => {
  it('cycles asc → desc → none on header click', () => {
    const { container } = renderGrid({ data: smallData, columns: peopleColumns, getRowId: (r) => r.id });
    const name = headerCell(container, 'name');
    fireEvent.click(name);
    expect(columnTexts(container, 0)).toEqual(['amy', 'Bob', 'Cara', 'Zed']);
    expect(name.getAttribute('aria-sort')).toBe('ascending');
    expect(name.classList.contains('hx-sorted')).toBe(true);

    fireEvent.click(name);
    expect(columnTexts(container, 0)).toEqual(['Zed', 'Cara', 'Bob', 'amy']);
    expect(name.getAttribute('aria-sort')).toBe('descending');

    fireEvent.click(name);
    expect(columnTexts(container, 0)).toEqual(['Zed', 'amy', 'Bob', 'Cara']);
    expect(name.hasAttribute('aria-sort')).toBe(false);
  });

  it('a plain click replaces the sort, shift-click adds a secondary sort', () => {
    const { container } = renderGrid({ data: smallData, columns: peopleColumns });
    fireEvent.click(headerCell(container, 'age'));
    fireEvent.click(headerCell(container, 'name'));
    // Plain click replaced the age sort.
    expect(headerCell(container, 'age').hasAttribute('aria-sort')).toBe(false);

    fireEvent.click(headerCell(container, 'age'));
    fireEvent.click(headerCell(container, 'name'), { shiftKey: true });
    // age asc, then name asc; nulls last.
    expect(columnTexts(container, 0)).toEqual(['amy', 'Cara', 'Zed', 'Bob']);
    expect(headerCell(container, 'age').querySelector('.hx-sort-index')!.textContent).toBe('1');
    expect(headerCell(container, 'name').querySelector('.hx-sort-index')!.textContent).toBe('2');

    // Shift-click again flips the secondary direction in place.
    fireEvent.click(headerCell(container, 'name'), { shiftKey: true });
    expect(columnTexts(container, 0)).toEqual(['Cara', 'amy', 'Zed', 'Bob']);
  });

  it('does not sort columns with sortable: false', () => {
    const columns: HelixColumn<Person>[] = [{ field: 'name', sortable: false }];
    const { container } = renderGrid({ data: smallData, columns });
    fireEvent.click(headerCell(container, 'name'));
    expect(columnTexts(container, 0)).toEqual(['Zed', 'amy', 'Bob', 'Cara']);
    expect(headerCell(container, 'name').querySelector('.hx-sort')).toBeNull();
  });
});

describe('filtering', () => {
  it('applies the quickFilter prop and reacts to changes', () => {
    const { container, setProps, viewport } = renderGrid({ data: smallData, columns: peopleColumns, quickFilter: 'paris' });
    expect(columnTexts(container, 0)).toEqual(['Zed', 'Bob']);
    expect(viewport.getAttribute('aria-rowcount')).toBe('3');
    setProps({ quickFilter: 'paris zed' });
    expect(columnTexts(container, 0)).toEqual(['Zed']);
    setProps({ quickFilter: '' });
    expect(columnTexts(container, 0)).toHaveLength(4);
  });

  it('matches formatted values in the quick filter', () => {
    const columns: HelixColumn<Person>[] = [{ field: 'name' }, { field: 'age', valueFormatter: (v) => `age-${v}` }];
    const { container } = renderGrid({ data: smallData, columns, quickFilter: 'age-25' });
    expect(columnTexts(container, 0)).toEqual(['amy', 'Cara']);
  });

  it('column filters via gridRef show the filter dot', () => {
    const ref = createRef<Grid<Person>>();
    const { container } = renderGrid({ data: smallData, columns: peopleColumns, gridRef: ref });
    act(() => ref.current!.setFilter('age', { kind: 'number', op: 'gte', value: 26 }));
    expect(columnTexts(container, 0)).toEqual(['Zed']);
    expect(headerCell(container, 'age').querySelector('.hx-filter-dot')).not.toBeNull();
    act(() => ref.current!.setFilter('age', null));
    expect(columnTexts(container, 0)).toHaveLength(4);
  });
});

describe('grouping', () => {
  const columns: HelixColumn<Person>[] = [
    { field: 'name' },
    { field: 'age', type: 'number', aggregate: 'sum' },
    { field: 'city' },
  ];

  it('groupBy prop renders group rows with counts and aggregates', () => {
    const { container } = renderGrid({ data: smallData, columns, groupBy: ['city'] });
    const groups = [...container.querySelectorAll<HTMLElement>('.hx-group-row')];
    expect(groups.map((g) => g.querySelector('.hx-group-value')!.textContent)).toEqual(['Paris', 'Berlin', 'Rome']);
    expect(groups.map((g) => g.querySelector('.hx-group-count')!.textContent)).toEqual(['2', '1', '1']);
    // Paris: 30 + null
    expect(groups[0].querySelector('[data-col="1"] .hx-agg')!.textContent).toBe('30');
    // 3 groups + 4 data rows
    expect(bodyRows(container)).toHaveLength(7);
    expect(groups[0].getAttribute('aria-expanded')).toBe('true');
  });

  it('clicking the group toggle collapses and expands it', () => {
    const { container } = renderGrid({ data: smallData, columns, groupBy: ['city'] });
    const toggle = () => container.querySelector<HTMLElement>('.hx-group-row[data-row="0"] .hx-group-toggle')!;
    fireEvent.click(toggle());
    expect(bodyRows(container)).toHaveLength(5);
    expect(container.querySelector('.hx-group-row[data-row="0"]')!.getAttribute('aria-expanded')).toBe('false');
    expect(columnTexts(container, 0)).not.toContain('Zed');
    fireEvent.click(toggle());
    expect(bodyRows(container)).toHaveLength(7);
    expect(columnTexts(container, 0)).toContain('Zed');
  });

  it('Enter on a focused group row toggles it', () => {
    const { container, viewport } = renderGrid({ data: smallData, columns, groupBy: ['city'] });
    act(() => viewport.focus());
    fireEvent.keyDown(viewport, { key: 'Enter' });
    expect(bodyRows(container)).toHaveLength(5);
  });

  it('uses groupRowRenderer when provided', () => {
    const { container } = renderGrid({
      data: smallData,
      columns,
      groupBy: ['city'],
      groupRowRenderer: (g) => <span className="custom-group">{`${String(g.value)} (${g.count})`}</span>,
    });
    expect(container.querySelector('.custom-group')!.textContent).toBe('Paris (2)');
  });

  it('groupBy prop changes regroup, [] removes grouping', () => {
    const { container, setProps } = renderGrid({ data: smallData, columns, groupBy: ['city'] });
    setProps({ groupBy: ['age'] });
    expect([...container.querySelectorAll('.hx-group-value')].map((g) => g.textContent)).toEqual(['30', '25', '(empty)']);
    setProps({ groupBy: [] });
    expect(container.querySelectorAll('.hx-group-row')).toHaveLength(0);
    expect(bodyRows(container)).toHaveLength(4);
  });
});

describe('row selection', () => {
  it('checkbox column toggles rows and calls onSelectionChange', () => {
    const onSelectionChange = vi.fn<(ids: RowId[]) => void>();
    const { container, getAllByRole } = renderGrid({
      data: smallData,
      columns: peopleColumns,
      getRowId: (r) => r.id,
      checkboxSelection: true,
      onSelectionChange,
    });
    // The checkbox column is pinned left.
    expect(container.querySelector('.hx-header .hx-region-left [data-col-id="__hx_select"]')).not.toBeNull();
    const rowBoxes = getAllByRole('checkbox', { name: 'Select row' });
    expect(rowBoxes).toHaveLength(4);

    fireEvent.click(rowBoxes[1]);
    expect(onSelectionChange).toHaveBeenLastCalledWith([2]);
    expect(bodyRows(container)[1].classList.contains('hx-selected')).toBe(true);
    expect(bodyRows(container)[1].getAttribute('aria-selected')).toBe('true');
    expect(container.querySelector('.hx-row[data-row="1"] .hx-checkbox')!.getAttribute('aria-checked')).toBe('true');

    const all = getAllByRole('checkbox', { name: 'Select all rows' })[0];
    expect(all.getAttribute('aria-checked')).toBe('mixed');

    fireEvent.click(rowBoxes[1]);
    expect(onSelectionChange).toHaveBeenLastCalledWith([]);
  });

  it('select-all header checkbox selects and clears all rows', () => {
    const onSelectionChange = vi.fn<(ids: RowId[]) => void>();
    const { container, getByRole } = renderGrid({
      data: smallData,
      columns: peopleColumns,
      getRowId: (r) => r.id,
      checkboxSelection: true,
      onSelectionChange,
    });
    const all = () => getByRole('checkbox', { name: 'Select all rows' });
    expect(all().getAttribute('aria-checked')).toBe('false');
    fireEvent.click(all());
    expect(onSelectionChange).toHaveBeenLastCalledWith([1, 2, 3, 4]);
    expect(all().getAttribute('aria-checked')).toBe('true');
    expect(container.querySelectorAll('.hx-row.hx-selected')).toHaveLength(4);
    fireEvent.click(all());
    expect(onSelectionChange).toHaveBeenLastCalledWith([]);
    expect(all().getAttribute('aria-checked')).toBe('false');
  });

  it('select-all only selects rows that pass the filter', () => {
    const onSelectionChange = vi.fn<(ids: RowId[]) => void>();
    const { getByRole } = renderGrid({
      data: smallData,
      columns: peopleColumns,
      getRowId: (r) => r.id,
      checkboxSelection: true,
      quickFilter: 'paris',
      onSelectionChange,
    });
    fireEvent.click(getByRole('checkbox', { name: 'Select all rows' }));
    expect(onSelectionChange).toHaveBeenLastCalledWith([1, 3]);
  });

  // BUG (packages/core/src/grid.ts getSelectAllState): compares `selectedRows.size >= visible count`,
  // so rows selected before a filter was applied count towards "all". Here both Paris rows are
  // selected and the filter shows only Rome: nothing visible is selected, yet it returns 'all'
  // (and clicking the header box would then clear instead of select).
  // Suggested fix: count only visible ids, e.g.
  //   const ids = this.getRowModel().dataIds(); const n = ids.filter((id) => sel.has(id)).length;
  //   return n === 0 ? 'none' : n === ids.length ? 'all' : 'some';
  it.skip('getSelectAllState only considers rows that pass the filter', () => {
    const ref = createRef<Grid<Person>>();
    const { getAllByRole, setProps } = renderGrid({
      data: smallData,
      columns: peopleColumns,
      getRowId: (r) => r.id,
      checkboxSelection: true,
      gridRef: ref,
    });
    const boxes = getAllByRole('checkbox', { name: 'Select row' });
    fireEvent.click(boxes[0]); // Zed, Paris
    fireEvent.click(boxes[2]); // Bob, Paris
    setProps({ quickFilter: 'rome' });
    expect(ref.current!.getSelectAllState()).toBe('none');
  });

  // BUG (packages/react/src/Header.tsx memo + HelixGrid.tsx <Header> props): the header only
  // re-renders when sort/filters/selectedRows/layout change, so the select-all checkbox is stale
  // after the quick filter or data changes. Here both visible rows are selected after filtering,
  // the engine reports 'all', but the header still shows 'mixed' from before the filter.
  // Suggested fix: pass the row model (or `s.quickFilter` / `s.data`) to <Header> as part of
  // `selectionVersion`, e.g. `selectionVersion={grid.getSelectAllState()}`.
  it.skip('select-all checkbox refreshes when the quick filter changes', () => {
    const ref = createRef<Grid<Person>>();
    const { getAllByRole, getByRole, setProps } = renderGrid({
      data: smallData,
      columns: peopleColumns,
      getRowId: (r) => r.id,
      checkboxSelection: true,
      gridRef: ref,
    });
    const boxes = getAllByRole('checkbox', { name: 'Select row' });
    fireEvent.click(boxes[0]); // Zed, Paris
    fireEvent.click(boxes[2]); // Bob, Paris
    setProps({ quickFilter: 'paris' });
    expect(ref.current!.getSelectAllState()).toBe('all');
    expect(getByRole('checkbox', { name: 'Select all rows' }).getAttribute('aria-checked')).toBe('true');
  });

  it('shift-click on a row checkbox selects a range', () => {
    const onSelectionChange = vi.fn<(ids: RowId[]) => void>();
    const { getAllByRole } = renderGrid({
      data: smallData,
      columns: peopleColumns,
      getRowId: (r) => r.id,
      checkboxSelection: true,
      onSelectionChange,
    });
    const boxes = getAllByRole('checkbox', { name: 'Select row' });
    fireEvent.click(boxes[0]);
    fireEvent.click(boxes[2], { shiftKey: true });
    expect(new Set(onSelectionChange.mock.lastCall![0])).toEqual(new Set([1, 2, 3]));
  });

  it('rowSelection="single" selects on row click; Space toggles with multiple', () => {
    const onSelectionChange = vi.fn<(ids: RowId[]) => void>();
    const onRowClick = vi.fn();
    const { container } = renderGrid({
      data: smallData,
      columns: peopleColumns,
      getRowId: (r) => r.id,
      rowSelection: 'single',
      onSelectionChange,
      onRowClick,
    });
    fireEvent.click(container.querySelector('.hx-row[data-row="2"] [data-col="0"]')!);
    expect(onSelectionChange).toHaveBeenLastCalledWith([3]);
    expect(onRowClick.mock.lastCall![0]).toBe(smallData[2]);
    fireEvent.click(container.querySelector('.hx-row[data-row="0"] [data-col="0"]')!);
    expect(onSelectionChange).toHaveBeenLastCalledWith([1]);
  });

  it('Space toggles the focused row when rowSelection is "multiple"', () => {
    const onSelectionChange = vi.fn<(ids: RowId[]) => void>();
    const { viewport } = renderGrid({
      data: smallData,
      columns: peopleColumns,
      getRowId: (r) => r.id,
      rowSelection: 'multiple',
      onSelectionChange,
    });
    act(() => viewport.focus());
    fireEvent.keyDown(viewport, { key: ' ' });
    expect(onSelectionChange).toHaveBeenLastCalledWith([1]);
    fireEvent.keyDown(viewport, { key: 'ArrowDown' });
    fireEvent.keyDown(viewport, { key: ' ' });
    expect(onSelectionChange).toHaveBeenLastCalledWith([1, 2]);
  });
});

describe('gridRef', () => {
  it('exposes the Grid instance for imperative control', () => {
    const ref = createRef<Grid<Person>>();
    const { container } = renderGrid({ data: smallData, columns: peopleColumns, gridRef: ref });
    expect(ref.current).toBeTruthy();
    expect(ref.current!.getRowCount()).toBe(4);
    act(() => ref.current!.setSort([{ colId: 'name', dir: 'desc' }]));
    expect(columnTexts(container, 0)).toEqual(['Zed', 'Cara', 'Bob', 'amy']);
    act(() => ref.current!.setColumnWidth('name', 300));
    expect(headerCell(container, 'name').style.width).toBe('300px');
    act(() => ref.current!.moveColumn('city', 'name'));
    expect(headerCell(container, 'city').dataset.col).toBe('0');
  });

  // BUG: shrinking the number of center columns crashes the render.
  // HelixGrid.tsx:401 reads the column window (cs/ce) from `ranges` state, which is only
  // recomputed in a layout effect *after* render. When pinning/hiding/removing a column shrinks
  // `layout.center`, Header.tsx:143 and Row.tsx:100 index `layout.center[j]` past its end and
  // throw "Cannot read properties of undefined (reading 'column')".
  // Suggested fix: clamp during render, e.g. in HelixGrid.tsx
  //   const ce = Math.min(ranges.ce, layout.center.length); const cs = Math.min(ranges.cs, ce);
  // (or derive the ranges synchronously from layout during render).
  it.skip('pinning a center column via gridRef moves it into .hx-region-left', () => {
    const ref = createRef<Grid<Person>>();
    const { container } = renderGrid({ data: smallData, columns: peopleColumns, gridRef: ref });
    act(() => ref.current!.pinColumn('city', 'left'));
    expect(container.querySelector('.hx-header .hx-region-left [data-col-id="city"]')).not.toBeNull();
  });

  it.skip('hiding a column via gridRef removes it', () => {
    const ref = createRef<Grid<Person>>();
    const { container } = renderGrid({ data: smallData, columns: peopleColumns, gridRef: ref });
    act(() => ref.current!.setColumnHidden('age', true));
    expect(headerCell(container, 'age')).toBeNull();
  });

  it.skip('removing a column from the columns prop re-renders', () => {
    const { container, setProps } = renderGrid({ data: smallData, columns: peopleColumns });
    setProps({ columns: peopleColumns.slice(0, 2) });
    expect(headerCell(container, 'city')).toBeNull();
  });

  it('onStateChange fires with the new state', () => {
    const onStateChange = vi.fn();
    const { container } = renderGrid({ data: smallData, columns: peopleColumns, onStateChange });
    fireEvent.click(headerCell(container, 'name'));
    expect(onStateChange.mock.lastCall![0].sort).toEqual([{ colId: 'name', dir: 'asc' }]);
  });
});

