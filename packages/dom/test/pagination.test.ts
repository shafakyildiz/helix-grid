// @vitest-environment jsdom
import { it, expect } from 'vitest';
import { mountGrid } from '../src';

it('pages local rows, moves between pages and changes the page size', () => {
  const host = document.createElement('div');
  document.body.append(host);
  const data = Array.from({ length: 25 }, (_, i) => ({ id: i + 1 }));
  const instance = mountGrid(host, { columns: [{ field: 'id', type: 'number' }], data, pagination: true, paginationPageSize: 10 });
  const range = () => host.querySelector('.hx-pagination .hx-page-range')!.textContent;
  const press = (name: string) => host.querySelector<HTMLButtonElement>(`.hx-pagination button[aria-label="${name}"]`)!;
  expect(instance.grid.getRowCount()).toBe(10);
  expect(range()).toBe('1–10 of 25');
  expect(press('Previous page').disabled).toBe(true);
  press('Next page').click();
  expect(range()).toBe('11–20 of 25');
  expect(host.querySelector('.hx-cell')!.textContent).toBe('11');
  press('Last page').click();
  expect(range()).toBe('21–25 of 25');
  const select = host.querySelector<HTMLSelectElement>('.hx-pagination select')!;
  select.value = '50';
  select.dispatchEvent(new Event('change'));
  expect(range()).toBe('1–25 of 25');
  instance.update({ columns: [{ field: 'id', type: 'number' }], data, pagination: false });
  expect(host.querySelector<HTMLElement>('.hx-pagination')!.style.display).toBe('none');
  expect(instance.grid.getRowCount()).toBe(25);
  instance.destroy();
  host.remove();
});

it('sets tooltips on cells and headers and hides grouped columns', () => {
  const host = document.createElement('div');
  const instance = mountGrid(host, {
    columns: [{ field: 'name', tooltip: true, headerTooltip: 'Person' }, { field: 'team' }],
    data: [{ name: 'Ada', team: 'a' }], groupBy: ['team'], hideGroupedColumns: true, groupDefaultExpanded: -1,
  });
  expect(host.querySelector<HTMLElement>('.hx-header-cell')!.title).toBe('Person');
  expect([...host.querySelectorAll('.hx-cell')].some((c) => (c as HTMLElement).title === 'Ada')).toBe(true);
  expect(instance.grid.getLayout(800).ordered.map((c) => c.id)).not.toContain('team');
  instance.destroy();
});

it('edits filters from the floating filter row and keeps focus while filtering', async () => {
  const host = document.createElement('div');
  document.body.append(host);
  const data = Array.from({ length: 30 }, (_, i) => ({ id: i + 1, name: i % 2 ? 'odd' : 'even' }));
  const instance = mountGrid(host, { columns: [{ field: 'id', type: 'number' }, { field: 'name' }], data, floatingFilters: true });
  const input = host.querySelector<HTMLInputElement>('input[aria-label="Filter Id"]')!;
  input.focus();
  input.value = '>25';
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  expect(instance.grid.getRowCount()).toBe(5);
  expect(document.activeElement).toBe(input);
  instance.grid.setFilter('name', { kind: 'set', values: ['odd'] });
  const clear = host.querySelector<HTMLButtonElement>('button[aria-label="Clear filter Name"]')!;
  expect(clear).toBeTruthy();
  clear.click();
  expect(instance.grid.state.filters.name).toBeUndefined();
  expect(host.querySelector('input[aria-label="Filter Name"]')).toBeTruthy();
  input.blur();
  instance.grid.setFilter('id', { kind: 'number', op: 'lt', value: 3 });
  expect(host.querySelector<HTMLInputElement>('input[aria-label="Filter Id"]')!.value).toBe('<3');
  instance.destroy();
  host.remove();
});
