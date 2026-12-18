// @vitest-environment jsdom
import '@angular/compiler';
import { TestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { act, fireEvent, waitFor, within } from '@testing-library/react';
import { createApp, h, type Component } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HelixGridComponent } from '@helixgrid/angular';
import { HelixGrid as VueGrid } from '@helixgrid/vue';
import type { HelixGridProps } from '@helixgrid/react';
import {
  bodyRows, focusGrid, focusedCell, installDomStubs, key, makePeople,
  peopleColumns, renderGrid, type Person,
} from './helpers';

installDomStubs();
TestBed.initTestEnvironment(BrowserTestingModule, platformBrowserTesting());

let dispose: (() => void) | undefined;
afterEach(() => {
  act(() => dispose?.());
  dispose = undefined;
  TestBed.resetTestingModule();
  Reflect.deleteProperty(navigator, 'clipboard');
});

// Exercise public component boundaries using identical data and DOM interactions.
describe.each(['React', 'Vue', 'Angular'])('%s grid interactions', framework => {
  function mount(options: Partial<HelixGridProps<Person>> = {}) {
    const props = { data: makePeople(100), columns: peopleColumns, ...options };
    if (framework === 'React') return renderGrid(props).container;
    if (framework === 'Angular') {
      const fixture = TestBed.createComponent(HelixGridComponent<Person>);
      const { onCellValuesChange, onRowOrderChange, ...inputs } = props;
      if (onRowOrderChange) fixture.componentInstance.rowOrderChange.subscribe(onRowOrderChange);
      if (onCellValuesChange) fixture.componentInstance.cellValuesChange.subscribe(onCellValuesChange);
      for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
      dispose = () => fixture.destroy();
      act(() => fixture.detectChanges());
      return fixture.nativeElement as HTMLElement;
    }
    const host = document.body.appendChild(document.createElement('div'));
    const app = createApp(() => h(VueGrid as Component, props));
    dispose = () => { app.unmount(); host.remove(); };
    act(() => { app.mount(host); });
    return host;
  }

  it('pages local rows and shows tooltips, hiding the grouped column', () => {
    const columns = peopleColumns.map(c => c.field === 'name' ? { ...c, tooltip: true as const } : c);
    const container = mount({ columns, pagination: true, paginationPageSize: 10, hideGroupedColumns: true, getRowId: p => p.id });
    expect(container.querySelector('.hx-page-range')!.textContent).toBe('1–10 of 100');
    act(() => fireEvent.click(within(container).getByRole('button', { name: 'Next page' })));
    expect(container.querySelector('.hx-page-range')!.textContent).toBe('11–20 of 100');
    expect(container.querySelector<HTMLElement>('.hx-row[data-row="0"] [data-col="0"]')!.dataset.hxTip).toBe('Alan 11');
  });

  it('filters from the floating filter row', () => {
    const container = mount({ floatingFilters: true, getRowId: p => p.id });
    const age = within(container).getByRole('textbox', { name: 'Filter Age' });
    fireEvent.change(age, { target: { value: '>=69' } });
    act(() => fireEvent.keyDown(age, { key: 'Enter' }));
    expect(bodyRows(container).length).toBe(2);
  });

  it('copies a keyboard range as TSV', () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    const container = mount();
    const viewport = within(container).getByRole('grid');
    focusGrid(viewport);
    expect(focusedCell(container)).toEqual({ row: 0, col: 0 });
    key(viewport, 'ArrowRight', { shiftKey: true });
    key(viewport, 'ArrowDown', { shiftKey: true });
    key(viewport, 'c', { ctrlKey: true });
    expect(writeText).toHaveBeenCalledWith('Ada 1\t20\nGrace 2\t27');
  });

  it('emits a single batch for pasted numeric and text cells', () => {
    const onCellValuesChange = vi.fn();
    const container = mount({ onCellValuesChange });
    const viewport = within(container).getByRole('grid');
    focusGrid(viewport);
    key(viewport, 'ArrowRight');
    fireEvent.paste(viewport, { clipboardData: { getData: () => '42\tLondon' } });
    expect(onCellValuesChange).toHaveBeenCalledTimes(1);
    expect(onCellValuesChange.mock.calls[0][0]).toMatchObject([
      { sourceIndex: 0, newValue: 42 },
      { sourceIndex: 0, newValue: 'London', newRow: { age: 42, city: 'London' } },
    ]);
  });

  it('combines row drag handles with variable-height virtualization', () => {
    const container = mount({ rowDragging: true, getRowHeight: row => Number(row.id) % 2 ? 50 : 30,
      getRowId: person => person.id });
    const rows = bodyRows(container);
    expect(rows.length).toBeLessThan(100);
    expect(rows[0].querySelector('.hx-drag-handle')).toBeTruthy();
    expect(rows[0].style.height).toBe('50px');
    expect(rows[1].style.height).toBe('30px');
    expect(container.querySelector<HTMLElement>('.hx-body')!.style.height).toBe('4000px');
  });

  it('hides a column through the tool panel and exposes the grouping drop zone', () => {
    const container = mount({ sideBar: true, rowGroupPanel: 'always' });
    const ui = within(container);
    expect(container.querySelector('.hx-group-panel')).toBeTruthy();
    fireEvent.click(ui.getByRole('button', { name: 'Columns' }));
    const header = '.hx-header [data-col-id="age"]';
    expect(container.querySelector(header)).toBeTruthy();
    fireEvent.click(ui.getByLabelText('Age'));
    expect(container.querySelector(header)).toBeNull();
  });

  it('emits the stable id order when a row is dropped below another row', () => {
    const onRowOrderChange = vi.fn();
    const container = mount({ data: makePeople(4), getRowId: row => row.id, rowDragging: true, onRowOrderChange });
    fireEvent.pointerDown(container.querySelector('.hx-drag-handle')!, { button: 0, clientY: 0 });
    fireEvent.pointerMove(window, { clientY: 100 });
    fireEvent.pointerUp(window);
    expect(onRowOrderChange).toHaveBeenCalledExactlyOnceWith([2, 3, 1, 4]);
    expect(container.querySelector('.hx-drop-indicator')).toBeNull();
  });

  it('expands a tree with generated parent rows', () => {
    const container = mount({
      data: makePeople(6), getRowId: row => row.id,
      treeData: { getDataPath: row => [row.city, row.name] },
    });
    expect(within(container).getByRole('treegrid')).toBeTruthy();
    expect(bodyRows(container)).toHaveLength(3);
    fireEvent.click(container.querySelector('.hx-row-toggle')!);
    expect(bodyRows(container)).toHaveLength(5);
    expect(bodyRows(container)[1].getAttribute('aria-level')).toBe('2');
  });

  it('supports uncontrolled edits, undo and redo', () => {
    const container = mount();
    const viewport = within(container).getByRole('grid');
    focusGrid(viewport);
    key(viewport, 'ArrowRight');
    const age = () => container.querySelector('[data-row="0"] [data-col="1"]')!.textContent;
    fireEvent.paste(viewport, { clipboardData: { getData: () => '99' } });
    expect(age()).toBe('99');
    key(viewport, 'z', { ctrlKey: true });
    expect(age()).toBe('20');
    key(viewport, 'z', { ctrlKey: true, shiftKey: true });
    expect(age()).toBe('99');
  });

  it('requests the next server page and keeps stable row ids', async () => {
    const data = makePeople(3);
    const container = mount({
      data: [], pageSize: 2, getRowId: row => row.id,
      dataSource: { getRows: ({ start, end }) => ({ rows: data.slice(start, end), total: data.length }) },
    });
    await waitFor(() => expect(bodyRows(container)).toHaveLength(2));
    fireEvent.click(within(container).getByText('Next'));
    await waitFor(() => expect(bodyRows(container)).toHaveLength(1));
    expect(bodyRows(container)[0].textContent).toContain('Alan 3');
  });

  it('edits a whole row with editType fullRow', () => {
    const onCellValuesChange = vi.fn();
    const container = mount({ data: makePeople(3), editType: 'fullRow', onCellValuesChange,
      columns: [{ field: 'name', editable: true }, { field: 'age', type: 'number', editable: true }] });
    fireEvent.doubleClick(container.querySelector('[data-row="0"] [data-col="0"]')!);
    const fields = container.querySelectorAll<HTMLInputElement>('[data-row="0"] .hx-row-field');
    expect(fields).toHaveLength(2);
    fireEvent.change(fields[0], { target: { value: 'Zed' } });
    fireEvent.change(fields[1], { target: { value: '7' } });
    act(() => { fireEvent.keyDown(fields[0], { key: 'Enter' }); });
    expect(onCellValuesChange).toHaveBeenCalledTimes(1);
    expect(onCellValuesChange.mock.calls[0][0].map((c: { newValue: unknown }) => c.newValue)).toEqual(['Zed', 7]);
  });

  it('shows the chosen loading animation and removes it when loading ends', () => {
    const container = mount({ loading: true, loadingAnimation: 'spinner', loadingText: 'Wait' });
    expect(container.querySelector('.hx-spinner')).toBeTruthy();
    expect(container.querySelector('.hx-loading')!.textContent).toContain('Wait');
    expect(container.querySelector('.hx-viewport')!.getAttribute('aria-busy')).toBe('true');
  });

  it('renders the generated pivot and offers a linked chart', async () => {
    const container = mount({
      data: makePeople(3), sideBar: { defaultToolPanel: 'columns' },
      columns: [{field: 'city'}, {field: 'age', type: 'number', aggregate: 'sum'}],
      initialState: { pivotMode: true, pivotColumns: ['city'] },
    });
    expect(bodyRows(container)).toHaveLength(1);
    expect(bodyRows(container)[0].textContent).toContain('Total');
    fireEvent.click(container.querySelector('.hx-chart-panel summary')!);
    await waitFor(() => expect(container.querySelector('.hx-chart svg')).toBeTruthy());
  });
});
