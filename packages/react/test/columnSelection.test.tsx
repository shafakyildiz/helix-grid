// @vitest-environment jsdom
import { act, fireEvent } from '@testing-library/react';
import { expect, it } from 'vitest';
import { createGrid, type Grid } from '../src';
import { installDomStubs, makePeople, peopleColumns, renderGrid, type Person } from './helpers';

installDomStubs();

it('selects, extends and adds whole columns from the core API', () => {
  const grid = createGrid({ data: makePeople(5), columns: peopleColumns });
  grid.selectColumn(1);
  expect(grid.getCellRanges()).toEqual([{ start: { row: 0, col: 1 }, end: { row: 4, col: 1 } }]);
  grid.selectColumn(2, 'extend');
  expect(grid.getCellRanges()).toEqual([{ start: { row: 0, col: 1 }, end: { row: 4, col: 2 } }]);
  grid.selectColumn(0, 'add');
  expect(grid.getCellRanges()).toHaveLength(2);
  expect(grid.state.focusedCell?.col).toBe(0);
});

it('selects columns on header click instead of sorting', () => {
  let grid!: Grid<Person>;
  const { container } = renderGrid({ data: makePeople(4), columns: peopleColumns, columnSelection: true, gridRef: (g) => { if (g) grid = g; } });
  const header = (i: number) => container.querySelector<HTMLElement>(`.hx-header-cell[data-col="${i}"]`)!;
  act(() => { fireEvent.click(header(0)); });
  expect(grid.state.sort).toEqual([]);
  expect(grid.getCellRanges()).toEqual([{ start: { row: 0, col: 0 }, end: { row: 3, col: 0 } }]);
  act(() => { fireEvent.click(header(1), { shiftKey: true }); });
  expect(grid.getCellRanges()).toEqual([{ start: { row: 0, col: 0 }, end: { row: 3, col: 1 } }]);
  expect(container.querySelectorAll('.hx-cell[aria-selected="true"]').length).toBeGreaterThan(0);
});
