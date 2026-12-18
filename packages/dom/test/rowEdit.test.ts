// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { mountGrid } from '../src';

type Row = { id: number; name: string; age: number };

// jsdom has no layout: give the viewport a size so every column renders.
Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get() { return 800; } });
Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get() { return 400; } });

it('edits a whole row and saves it with Enter, keeping errors open', () => {
  const host = document.createElement('div');
  document.body.append(host);
  const instance = mountGrid<Row>(host, {
    data: [{ id: 1, name: 'Ada', age: 36 }], getRowId: (r) => r.id, editType: 'fullRow',
    columns: [{ field: 'id' }, { field: 'name', editable: true }, { field: 'age', type: 'number', editable: true }],
  });
  host.querySelector<HTMLElement>('[data-row="0"] [data-col="0"]')!.dispatchEvent(new MouseEvent('dblclick'));
  const fields = () => [...host.querySelectorAll<HTMLInputElement>('.hx-row-field')];
  expect(fields().map((f) => f.getAttribute('aria-label'))).toEqual(['Name', 'Age']);
  expect(document.activeElement).toBe(fields()[0]);
  fields()[0].value = 'Grace';
  fields()[1].value = 'x';
  const enter = () => fields()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  enter();
  expect(fields()[1].getAttribute('aria-invalid')).toBe('true');
  expect(host.querySelector('.hx-edit-error')!.textContent).toBe('Age: Invalid value');
  expect(instance.grid.state.data[0].name).toBe('Ada');
  fields()[1].value = '40';
  enter();
  expect(fields()).toHaveLength(0);
  expect(instance.grid.state.data[0]).toMatchObject({ name: 'Grace', age: 40 });
  instance.destroy();
});
