// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { mountGrid } from '../src';

const columns = [{ field: 'id', type: 'number' as const }, { field: 'name' }];
const data = [{ id: 1, name: 'A' }, { id: 2, name: 'B' }];

function setup(options: Partial<Parameters<typeof mountGrid<{ id: number; name: string }>>[1]> = {}) {
  const host = document.createElement('div');
  document.body.append(host);
  const instance = mountGrid(host, { columns, data, ...options });
  const layer = () => host.querySelector<HTMLElement>('.hx-loading')!;
  const view = host.querySelector<HTMLElement>('.hx-viewport')!;
  return { host, instance, layer, view };
}

it('shows each loading animation, announces it and hides it again', () => {
  const { instance, layer, view } = setup({ loading: true });
  expect(layer().style.display).toBe('');
  expect(layer().getAttribute('role')).toBe('status');
  expect(view.getAttribute('aria-busy')).toBe('true');
  expect(layer().classList.contains('hx-loading-skeleton')).toBe(true);
  for (const [animation, selector] of [['shimmer', '.hx-skeleton-row'], ['spinner', '.hx-spinner'], ['dots', '.hx-dots i'], ['bar', '.hx-loading-bar-track']] as const) {
    instance.update({ columns, data, loading: true, loadingAnimation: animation, loadingText: 'Yükleniyor' });
    expect(layer().querySelector(selector), animation).toBeTruthy();
    expect(layer().textContent).toContain('Yükleniyor');
  }
  instance.update({ columns, data, loading: false });
  expect(layer().style.display).toBe('none');
  expect(view.hasAttribute('aria-busy')).toBe(false);
  instance.destroy();
});

it('renders a custom overlay and hides the empty message', () => {
  const { host, instance, layer } = setup({ data: [], loading: true, loadingOverlay: (el) => { el.textContent = 'Fetching'; } });
  expect(layer().querySelector('.hx-loading-card')!.textContent).toBe('Fetching');
  expect(host.querySelector<HTMLElement>('.hx-empty')!.style.display).toBe('none');
  instance.destroy();
});

it('shows the animation while a data source loads', async () => {
  let resolve!: () => void;
  const { instance, layer } = setup({ data: [], dataSource: { getRows: () => new Promise((r) => { resolve = () => r({ rows: data, total: 2 }); }) } });
  await new Promise((r) => setTimeout(r));
  expect(layer().style.display).toBe('');
  resolve();
  await new Promise((r) => setTimeout(r));
  expect(layer().style.display).toBe('none');
  instance.destroy();
});
