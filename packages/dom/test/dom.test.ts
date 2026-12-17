// @vitest-environment jsdom
import { it, expect } from 'vitest';
import { mountGrid } from '../src';

it('renders only a window, sorts, edits and disconnects on destroy', () => {
  const host = document.createElement('div');
  document.body.append(host);
  const { grid, destroy } = mountGrid(host, {
    columns: [{ field: 'id', type: 'number', editable: true }],
    data: Array.from({length: 10000}, (_, id) => ({id:10000-id})),
  });
  const cell = () => host.querySelector<HTMLElement>('.hx-cell')!;
  expect(cell().textContent).toBe((10000).toLocaleString());
  expect(host.querySelectorAll('.hx-cell').length).toBeLessThan(30);
  host.querySelector<HTMLElement>('.hx-header-cell')!.click();
  expect(cell().textContent).toBe('1');
  cell().dispatchEvent(new MouseEvent('dblclick'));
  const editor = host.querySelector('input')!;
  editor.value = '0';
  editor.dispatchEvent(new KeyboardEvent('keydown', { key:'Enter' }));
  expect(cell().textContent).toBe('0');
  destroy();
  grid.setData([]);
  expect(host.childElementCount).toBe(0);
  host.remove();
});

it('renders untrusted text literally', () => {
  const host = document.createElement('div');
  const { destroy } = mountGrid(host, {columns:[{field:'name'}], data:[{name:'<img src=x>'}]});
  expect(host.querySelector('img')).toBeNull();
  expect(host.textContent).toContain('<img src=x>');
  destroy();
});
