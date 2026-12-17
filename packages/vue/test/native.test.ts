// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import { HelixGrid } from '../src/native';

it('sorts, selects and filters replacement data while retaining the same grid', async () => {
  const data = ref([{ name: 'B' }, { name: 'A' }]);
  const query = ref('');
  const click = vi.fn();
  const columns = [{ field: 'name' }];
  const host = document.createElement('div');
  const app = createApp(() => h(HelixGrid, {
    data: data.value, columns, quickFilter: query.value, rowSelection: 'single', onRowClick: click,
  }, { empty: () => 'Nothing here' }));
  app.mount(host);
  const first = () => host.querySelector<HTMLElement>('[role=gridcell]')!;
  expect(first().textContent).toBe('B');
  host.querySelector<HTMLElement>('[role=columnheader]')!.click();
  await nextTick();
  expect(first().textContent).toBe('A');
  first().click();
  await nextTick();
  expect(click).toHaveBeenCalledWith({ name: 'A' });
  expect(first().closest('.hx-row')?.getAttribute('aria-selected')).toBe('true');
  query.value = 'new';
  await nextTick();
  expect(host.textContent).toContain('Nothing here');
  data.value = [{ name: 'new' }];
  await nextTick();
  expect(first().textContent).toBe('new');
  app.unmount();
});

it('only renders the visible window and uses the custom cell slot', async () => {
  const host = document.createElement('div');
  const data = Array.from({ length: 10000 }, (_, n) => ({ n }));
  const app = createApp(() => h(HelixGrid, { data, columns: [{ field: 'n' }] }, {
    cell: ({ value }: { value: number }) => '#' + value,
  }));
  app.mount(host);
  expect(host.querySelectorAll('.hx-row').length).toBeLessThan(100);
  const viewport = host.querySelector<HTMLElement>('.hx-viewport')!;
  viewport.scrollTop = 3600;
  viewport.dispatchEvent(new Event('scroll'));
  await nextTick();
  expect(host.textContent).toContain('#100');
  expect(host.textContent).not.toContain('#0');
  app.unmount();
});

it('collapses groups from the initial state', async () => {
  const host = document.createElement('div');
  const app = createApp(() => h(HelixGrid, {
    data: [{ name: 'A' }, { name: 'A' }], columns: [{ field: 'name' }], initialState: { groupBy: ['name'] },
  }));
  app.mount(host);
  expect(host.querySelectorAll('.hx-row')).toHaveLength(3);
  host.querySelector('button')!.click();
  await nextTick();
  expect(host.querySelectorAll('.hx-row')).toHaveLength(1);
  app.unmount();
});

it('shows native detail and editor slots without React', async () => {
  const host = document.createElement('div');
  const app = createApp(() => h(HelixGrid, {
    data:[{name:'Tea'}], columns:[{field:'name',editable:true}], sideBar:true,
  }, { detail: () => 'Detail content', editor: () => 'Native editor' }));
  app.mount(host);
  host.querySelector<HTMLButtonElement>('.hx-cell button')!.click();
  await nextTick();
  expect(host.textContent).toContain('Detail content');
  host.querySelector('.hx-cell')!.dispatchEvent(new MouseEvent('dblclick'));
  await nextTick();
  expect(host.textContent).toContain('Native editor');
  app.unmount();
});
