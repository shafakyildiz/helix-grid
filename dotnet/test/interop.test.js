// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { render, destroy } from '../HelixGrid.Blazor/interop.js';

const host = document.createElement('div');
const columns = [{ field: 'price', type: 'number', editable: true }];
const cell = () => host.querySelector('.hx-cell');

afterEach(() => {
  destroy(host);
  expect(host.childElementCount).toBe(0);
  host.remove();
});

it('forwards row clicks and typed edit batches to Blazor', () => {
  document.body.append(host);
  const invokeMethodAsync = vi.fn();
  render(host, { invokeMethodAsync }, { columns, data: [{ price: 12 }], clicks: true, edits: true });
  cell().click();
  expect(invokeMethodAsync).toHaveBeenCalledWith('Click', { price: 12 });
  cell().dispatchEvent(new MouseEvent('dblclick'));
  const editor = host.querySelector('input');
  editor.value = '27';
  editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  expect(invokeMethodAsync).toHaveBeenCalledWith('Edit', [
    { field: 'price', sourceIndex: 0, newRow: { price: 27 } },
  ]);
});

it('keeps remote pages on theme updates and reloads on explicit refresh', async () => {
  document.body.append(host);
  const invokeMethodAsync = vi.fn().mockResolvedValue({ rows: [{ price: 18 }], total: 1 });
  const config = { columns, remote: true, pageSize: 2, quickFilter: 'Tea' };
  render(host, { invokeMethodAsync }, config);
  await vi.waitFor(() => expect(cell()?.textContent).toBe('18'));
  expect(invokeMethodAsync).toHaveBeenCalledWith('GetRows', {
    start: 0, end: 2, sort: [], filters: {}, quickFilter: 'Tea',
  });
  render(host, { invokeMethodAsync }, { ...config, theme: 'dark' });
  expect(invokeMethodAsync).toHaveBeenCalledTimes(1);
  render(host, { invokeMethodAsync }, config, true);
  await vi.waitFor(() => expect(invokeMethodAsync).toHaveBeenCalledTimes(2));
});
