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
