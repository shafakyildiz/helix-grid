// @vitest-environment jsdom
import { act, fireEvent, waitFor } from '@testing-library/react';
import { expect, it } from 'vitest';
import type { Grid } from '../src';
import { installDomStubs, renderGrid } from './helpers';

installDomStubs();

type Row = { id: number; country: string; plan: string; seats: number; mrr: number };
const data: Row[] = [
  { id: 1, country: 'TR', plan: 'Pro', seats: 2, mrr: 10 },
  { id: 2, country: 'TR', plan: 'Free', seats: 4, mrr: 20 },
  { id: 3, country: 'DE', plan: 'Pro', seats: 6, mrr: 30 },
  { id: 4, country: 'DE', plan: 'Pro', seats: 8, mrr: 45 },
];

async function open(kind: string) {
  let grid!: Grid<Row>;
  const utils = renderGrid<Row>({ data, getRowId: (r) => r.id, sideBar: { defaultToolPanel: 'columns' }, gridRef: (g) => { if (g) grid = g; },
    columns: [{ field: 'id' }, { field: 'country' }, { field: 'plan' }, { field: 'seats', type: 'number' }, { field: 'mrr', type: 'number' }] });
  fireEvent.click(utils.container.querySelector('.hx-chart-panel summary')!);
  await waitFor(() => expect(utils.getByLabelText('Chart type')).toBeTruthy());
  fireEvent.change(utils.getByLabelText('Chart value'), { target: { value: 'mrr' } });
  fireEvent.change(utils.getByLabelText('Chart type'), { target: { value: kind } });
  return { ...utils, grid: () => grid };
}

it('plots a scatter with a trend line and focuses the clicked row', async () => {
  const { container, getByLabelText } = await open('Scatter');
  fireEvent.change(getByLabelText('Chart x value'), { target: { value: 'seats' } });
  expect(container.querySelectorAll('.hx-chart circle')).toHaveLength(4);
  fireEvent.click(getByLabelText('Trend line'));
  expect(container.querySelector('.hx-chart-trend')).toBeTruthy();
  fireEvent.click(getByLabelText('Seats 6, Mrr 30'));
  expect(container.querySelector('.hx-focused')?.textContent).toBe('30');
});

it('sizes bubbles by a third column', async () => {
  const { container, getByLabelText } = await open('Bubble');
  fireEvent.change(getByLabelText('Chart x value'), { target: { value: 'id' } });
  fireEvent.change(getByLabelText('Chart bubble size'), { target: { value: 'seats' } });
  const radii = [...container.querySelectorAll('.hx-chart circle')].map((c) => Number(c.getAttribute('r')));
  expect(radii).toEqual([...radii].sort((a, b) => a - b));
  expect(radii[3]).toBeGreaterThan(radii[0]);
});

it('bins a histogram and filters the grid from a bar', async () => {
  const { container, getByLabelText, getByText, grid } = await open('Histogram');
  fireEvent.change(getByLabelText('Chart bins'), { target: { value: '5' } });
  const bars = container.querySelectorAll('.hx-chart g[role=button]');
  expect(bars.length).toBeGreaterThan(1);
  act(() => { fireEvent.click(bars[0]); });
  expect(grid().getRowCount()).toBe(1);
  act(() => { fireEvent.click(getByText('Clear chart filter')); });
  expect(grid().getRowCount()).toBe(4);
});

it('draws a heatmap by two categories and filters to a cell', async () => {
  const { container, getByLabelText, grid } = await open('Heatmap');
  expect(getByLabelText('Chart heatmap rows')).toHaveProperty('value', 'country');
  expect(getByLabelText('Chart heatmap columns')).toHaveProperty('value', 'plan');
  expect(container.querySelectorAll('.hx-heat-cell')).toHaveLength(4);
  expect(container.querySelectorAll('.hx-heat-cell:disabled')).toHaveLength(1); // DE has no Free rows
  act(() => { fireEvent.click(getByLabelText('DE, Pro: 75. Filter the grid to this cell.')); });
  expect(grid().getRowCount()).toBe(2);
  expect(getByLabelText('Chart heatmap rows')).toHaveProperty('value', 'country');
  expect(getByLabelText('Chart heatmap columns')).toHaveProperty('value', 'plan');
});

it('draws a treemap by category and filters to a tile', async () => {
  const { container, getByLabelText, grid } = await open('Treemap');
  fireEvent.change(getByLabelText('Chart group by'), { target: { value: 'country' } });
  const tiles = container.querySelectorAll('.hx-tile');
  expect([...tiles].map((t) => t.getAttribute('aria-label'))).toEqual([
    'DE: 75. Filter the grid to this group.', 'TR: 30. Filter the grid to this group.',
  ]);
  const area = (t: Element) => parseFloat((t as HTMLElement).style.width) * parseFloat((t as HTMLElement).style.height);
  expect(area(tiles[0]) / area(tiles[1])).toBeCloseTo(75 / 30);
  act(() => { fireEvent.click(tiles[1]); });
  expect(grid().getRowCount()).toBe(2);
});

it('draws a waterfall of running totals in grid order', async () => {
  const { container, getByLabelText, grid } = await open('Waterfall');
  fireEvent.change(getByLabelText('Chart group by'), { target: { value: 'country' } });
  expect(getByLabelText('TR: +30, running total 30')).toBeTruthy();
  expect(getByLabelText('DE: +75, running total 105')).toBeTruthy();
  expect(container.querySelector('.hx-wf-total')?.getAttribute('aria-label')).toBe('Total: 105, running total 105');
  fireEvent.click(getByLabelText('Total'));
  expect(container.querySelector('.hx-wf-total')).toBeNull();
  act(() => { fireEvent.click(getByLabelText('DE: +75, running total 105')); });
  expect(grid().getRowCount()).toBe(2);
});
