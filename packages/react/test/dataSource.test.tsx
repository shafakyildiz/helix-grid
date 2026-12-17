// @vitest-environment jsdom
import { act, fireEvent, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { createArrayDataSource, type DataRequest } from '@helixgrid/core';
import { bodyRows, columnTexts, installDomStubs, renderGrid } from './helpers';

installDomStubs();
const columns = [{ field: 'name' }];
const rows = [{ name: 'B' }, { name: 'C' }, { name: 'A' }];
const getRowId = (r: typeof rows[number]) => r.name;

it('sorts the entire source, navigates pages and refreshes after a transaction', async () => {
  const dataSource = createArrayDataSource(rows, columns, getRowId);
  const { container, getByText } = renderGrid({ data: [], columns, getRowId, dataSource, pageSize: 2 });
  const values = () => columnTexts(container, 0);
  await waitFor(() => expect(values()).toEqual(['B', 'C']));
  fireEvent.click(getByText('Next'));
  await waitFor(() => expect(values()).toEqual(['A']));
  fireEvent.click(container.querySelector('.hx-header-cell')!);
  await waitFor(() => expect(values()).toEqual(['A', 'B']));
  act(() => dataSource.applyTransaction({ remove: ['B'] }));
  await waitFor(() => expect(values()).toEqual(['A', 'C']));
  expect(getByText('Next').hasAttribute('disabled')).toBe(true);
});

it('forwards quick search to the server and appends on scroll without locally filtering results', async () => {
  const getRows = vi.fn(({ start, end }: DataRequest) => ({ rows: rows.slice(start, end), total: rows.length }));
  const { container, viewport } = renderGrid({
    data: [], columns, getRowId, dataSource: { getRows }, quickFilter: 'server-only', pageSize: 2, loadingMode: 'infinite',
  });
  Object.defineProperty(viewport, 'scrollHeight', { value: 1000 });
  await waitFor(() => expect(bodyRows(container)).toHaveLength(2));
  expect(getRows.mock.calls[0][0].quickFilter).toBe('server-only');
  viewport.scrollTop = 550;
  fireEvent.scroll(viewport);
  await waitFor(() => expect(getRows).toHaveBeenCalledTimes(2));
  viewport.scrollTop = 0;
  fireEvent.scroll(viewport);
  await waitFor(() => expect(bodyRows(container)).toHaveLength(3));
});

it('expands and collapses server groups without local regrouping', async () => {
  const {createServerDataSource} = await import('@helixgrid/core');
  const data = [{city:'A', cost:2},{city:'A',cost:4},{city:'B',cost:3}];
  const defs = [{field:'city'}, {field:'cost',aggregate:'sum' as const}];
  const source = createServerDataSource(data,defs);
  const {container} = renderGrid({ data: [], columns:defs, dataSource:source,
    initialState:{groupBy:['city']}, getRowId: r=>r.cost });
  await waitFor(()=>expect(bodyRows(container)).toHaveLength(5));
  fireEvent.click(container.querySelector('.hx-group-toggle')!);
  await waitFor(()=>expect(bodyRows(container)).toHaveLength(3));
  fireEvent.click(container.querySelector('.hx-group-toggle')!);
  await waitFor(()=>expect(bodyRows(container)).toHaveLength(5));
});

it('renders and exports a server pivot page without exporting unloaded rows', async () => {
  const { createServerDataSource, exportCsv } = await import('@helixgrid/core');
  const data = [{city:'A', year:2024, cost:2},{city:'A', year:2024,cost:4},{city:'B',year:2024,cost:3}];
  const columns = [{field:'city'},{field:'year'},{field:'cost',aggregate:'sum' as const}];
  const source = createServerDataSource(data,columns);
  const gridRef = { current: null as import('@helixgrid/core').Grid<typeof data[number]> | null };
  const {container} = renderGrid({data:[],columns,dataSource:source,pageSize:1,gridRef,
    initialState:{groupBy:['city'],pivotColumns:['year'],pivotMode:true}});
  await waitFor(()=>expect(container.querySelector('.hx-body')?.textContent).toBe('A6'));
  const csv = exportCsv(gridRef.current!);
  expect(csv).toContain('2024');
  expect(csv).toContain('6');
  expect(csv).not.toContain('B');
});
