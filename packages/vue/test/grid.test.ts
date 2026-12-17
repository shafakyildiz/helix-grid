// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import { HelixGrid } from '../src';
import { installDomStubs } from '../../react/test/helpers';
installDomStubs();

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
  await vi.waitFor(() => expect(host.textContent).toContain('#100'));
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
  host.querySelector<HTMLElement>('.hx-group-toggle')!.click();
  await nextTick();
  expect(host.querySelectorAll('.hx-row')).toHaveLength(1);
  app.unmount();
});

it('supports Vue editors, detail panels, tool panels, selection and drag handles', async () => {
  const host = document.createElement('div');
  const change = vi.fn();
  const ready = vi.fn();
  const label = ref('Panel');
  const app = createApp(() => h(HelixGrid, {
    data: [{ name: 'Sam' }], columns: [{ field: 'name', editable: true }],
    checkboxSelection: true, rowNumbers: true, rowDragging: true,
    sideBar: { defaultToolPanel: 'custom', toolPanels: [
      { id: 'custom', label: 'Custom', render: () => h('strong', label.value) },
    ] },
    onCellValueChange: change, onGridReady: ready, detailHeight: 80,
  }, {
    detail: ({ row }: { row: { name: string } }) => h('i', row.name),
    editor: ({ commit }: { commit: (v: string) => void }) =>
      h('button', { id: 'save', onClick: () => commit('New') }, 'Save'),
  }));
  app.mount(host);
  await nextTick();
  expect(ready).toHaveBeenCalledOnce();
  expect(host.querySelector('.hx-drag-handle')).toBeTruthy();
  expect(host.querySelector('[aria-label="Select row"]')).toBeTruthy();
  expect(host.querySelector('strong')?.textContent).toBe('Panel');
  label.value = 'Changed';
  await nextTick();
  expect(host.querySelector('strong')?.textContent).toBe('Changed');
  host.querySelector<HTMLElement>('.hx-row-toggle')!.click();
  await vi.waitFor(() => expect(host.querySelector('.hx-detail i')?.textContent).toBe('Sam'));
  host.querySelector('.hx-row [data-col="3"]')!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
  await vi.waitFor(() => expect(host.querySelector('#save')).toBeTruthy());
  host.querySelector<HTMLElement>('#save')!.click();
  expect(change).toHaveBeenCalledWith(expect.objectContaining({ newRow: { name: 'New' } }));
  app.unmount();
  expect(host.childElementCount).toBe(0);
});
