// @vitest-environment jsdom
import { act, fireEvent } from '@testing-library/react';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { Grid, HelixGridProps } from '@helixgrid/react';
import { headerCell, installDomStubs, makePeople, peopleColumns, renderGrid, type Person } from './helpers';

installDomStubs();

function setup(props: Partial<HelixGridProps<Person>> = {}) {
  const ref = createRef<Grid<Person>>();
  const r = renderGrid<Person>({ data: makePeople(12), columns: peopleColumns, gridRef: ref, ...props });
  return { ...r, grid: ref.current! };
}

/** jsdom has no layout: give an element a fixed rect. */
function rect(el: Element, x: number, y: number, w: number, h: number) {
  el.getBoundingClientRect = () => new DOMRect(x, y, w, h);
}

async function drag(from: Element, x: number, y: number, end: 'up' | 'escape' | 'hold' = 'up') {
  fireEvent.pointerDown(from, { button: 0, clientX: 5, clientY: 500 });
  fireEvent.pointerMove(window, { clientX: 50, clientY: 450 });
  fireEvent.pointerMove(window, { clientX: x, clientY: y });
  if (end === 'up') fireEvent.pointerUp(window, { clientX: x, clientY: y });
  if (end === 'escape') fireEvent.keyDown(window, { key: 'Escape' });
  // The click right after a drag is swallowed until the next task.
  await new Promise((r) => setTimeout(r));
}

const chips = (c: Element, zone: string) => [...c.querySelectorAll<HTMLElement>(`[data-zone="${zone}"] .hx-chip`)].map((e) => e.dataset.colId);
const listed = (c: Element) => [...c.querySelectorAll('.hx-tp-col .hx-tp-label')].map((e) => e.textContent);

describe('row group panel', () => {
  it('groups by a header dropped on it, without reordering or sorting', async () => {
    const { container, grid } = setup({ rowGroupPanel: 'always' });
    const panel = container.querySelector('.hx-group-panel')!;
    expect(panel.textContent).toBe('Drag columns here to group');
    rect(panel, 0, 0, 800, 40);
    await drag(headerCell(container, 'city'), 100, 20, 'hold');
    expect(panel.hasAttribute('data-drop')).toBe(true);
    fireEvent.pointerUp(window);
    expect(panel.hasAttribute('data-drop')).toBe(false);
    expect(grid.state.groupBy).toEqual(['city']);
    expect(grid.state.columnOrder).toEqual([]);
    expect(grid.state.sort).toEqual([]);
    expect(chips(container, 'rowGroup')).toEqual(['city']);
  });

  it('ignores cancelled drops and columns with enableRowGroup: false', async () => {
    const columns = [{ ...peopleColumns[0], enableRowGroup: false }, ...peopleColumns.slice(1)];
    const { container, grid } = setup({ rowGroupPanel: 'always', columns });
    rect(container.querySelector('.hx-group-panel')!, 0, 0, 800, 40);
    await drag(headerCell(container, 'city'), 100, 20, 'escape');
    await drag(headerCell(container, 'name'), 100, 20);
    expect(grid.state.groupBy).toEqual([]);
  });

  it('removes and reorders chips', async () => {
    const { container, grid } = setup({ rowGroupPanel: 'always', initialState: { groupBy: ['city', 'age', 'name'] } });
    const panel = container.querySelector('.hx-group-panel')!;
    const chip = (id: string) => panel.querySelector<HTMLElement>(`[data-col-id="${id}"]`)!;
    rect(panel, 0, 0, 800, 40);
    ['city', 'age', 'name'].forEach((id, i) => rect(chip(id), i * 100, 5, 90, 30));
    await drag(chip('name'), 10, 20);
    expect(grid.state.groupBy).toEqual(['name', 'city', 'age']);
    fireEvent.click(chip('city').querySelector('.hx-chip-remove')!);
    expect(grid.state.groupBy).toEqual(['name', 'age']);
    fireEvent.keyDown(chip('age'), { key: 'ArrowLeft', altKey: true });
    expect(grid.state.groupBy).toEqual(['age', 'name']);
    await drag(chip('age'), 300, 300); // outside every zone
    expect(grid.state.groupBy).toEqual(['name']);
  });

  it('onlyWhenGrouping collapses the panel until grouped', () => {
    const { container, grid } = setup({ rowGroupPanel: 'onlyWhenGrouping' });
    const panel = container.querySelector('.hx-group-panel')!;
    expect(panel.hasAttribute('data-collapsed')).toBe(true);
    act(() => grid.setGroupBy(['city']));
    expect(panel.hasAttribute('data-collapsed')).toBe(false);
  });
});

describe('side bar', () => {
  it('opens, switches and closes panels, with custom ones', () => {
    const onChange = vi.fn();
    const { container, getByRole, getByText } = setup({
      sideBar: { toolPanels: ['columns', { id: 'x', label: 'Extra', render: ({ grid }) => <p>rows: {grid.getRowCount()}</p> }], defaultToolPanel: 'columns', position: 'left', onChange },
    });
    expect(container.querySelector('.hx-root')!.getAttribute('data-sidebar')).toBe('left');
    expect(getByRole('switch', { name: 'Pivot mode' })).toBeTruthy();
    fireEvent.click(getByText('Extra'));
    expect(getByText('rows: 12')).toBeTruthy();
    fireEvent.click(getByText('Extra'));
    expect(container.querySelector<HTMLElement>('.hx-sidebar-panel')!.style.width).toBe('0px');
    expect(onChange.mock.calls.map((c) => c[0].openPanel)).toEqual(['x', null]);
  });

  it('resizes within limits and remembers the width', () => {
    const { container, getByText } = setup({ sideBar: { defaultToolPanel: 'columns' } });
    const panel = container.querySelector<HTMLElement>('.hx-sidebar-panel')!;
    fireEvent.pointerDown(container.querySelector('.hx-sidebar-resize')!, { button: 0, clientX: 500 });
    fireEvent.pointerMove(window, { clientX: 400 });
    expect(panel.style.width).toBe('372px');
    fireEvent.pointerMove(window, { clientX: -900 });
    fireEvent.pointerUp(window);
    expect(panel.style.width).toBe('600px');
    fireEvent.click(getByText('Columns'));
    fireEvent.click(getByText('Columns'));
    expect(panel.style.width).toBe('600px');
  });
});

describe('columns tool panel', () => {
  const open = { sideBar: { defaultToolPanel: 'columns' } };

  it('toggles visibility, all and by search', () => {
    const { container, grid, getByLabelText } = setup({ ...open, checkboxSelection: true });
    expect(listed(container)).toEqual(['Name', 'Age', 'City']);
    fireEvent.click(getByLabelText('City'));
    expect(headerCell(container, 'city')).toBeNull();
    const all = getByLabelText('Select all columns') as HTMLInputElement;
    expect(all.indeterminate).toBe(true);
    fireEvent.click(all);
    expect(grid.state.columnHidden.city).toBe(false);
    fireEvent.change(getByLabelText('Search columns'), { target: { value: 'ag' } });
    expect(listed(container)).toEqual(['Age']);
    fireEvent.click(all);
    expect(grid.state.columnHidden).toEqual({ city: false, name: false, age: true });
  });

  it('reorders by drag and keyboard', async () => {
    const { container, grid, getByLabelText } = setup(open);
    const rows = [...container.querySelectorAll('.hx-tp-col')];
    rect(container.querySelector('.hx-tp-list')!, 600, 0, 200, 300);
    rows.forEach((r, i) => rect(r, 600, i * 30, 200, 30));
    await drag(rows[2], 650, 2);
    expect(listed(container)).toEqual(['City', 'Name', 'Age']);
    fireEvent.keyDown(getByLabelText('City'), { key: 'ArrowDown', altKey: true });
    expect(grid.state.columnOrder).toEqual(['name', 'city', 'age']);
    fireEvent.keyDown(getByLabelText('City'), { key: 'ArrowUp', altKey: true });
    expect(grid.state.columnOrder).toEqual(['city', 'name', 'age']);
  });

  it('drops list rows and headers into zones and changes the aggregation', async () => {
    const { container, grid, getByLabelText, getByRole } = setup(open);
    expect(container.querySelector('[data-zone="pivot"]')).toBeNull();
    fireEvent.click(getByRole('switch', { name: 'Pivot mode' }));
    expect(grid.state.pivotMode).toBe(true);
    rect(container.querySelector('[data-zone="values"]')!, 600, 300, 200, 50);
    rect(container.querySelector('[data-zone="pivot"]')!, 600, 360, 200, 50);
    await drag(container.querySelector('.hx-tp-col[data-col-id="age"]')!, 650, 320);
    await drag(headerCell(container, 'city'), 650, 380);
    expect(grid.state.valueColumns).toEqual([{ colId: 'age', aggFunc: 'sum' }]);
    expect(grid.state.pivotColumns).toEqual(['city']);
    fireEvent.change(getByLabelText('Aggregation for Age'), { target: { value: 'avg' } });
    expect(grid.state.valueColumns).toEqual([{ colId: 'age', aggFunc: 'avg' }]);
  });
});

describe('column groups in the columns panel', () => {
  it('shows tri-state groups that collapse and toggle their columns', () => {
    const { container, grid, getByLabelText, getByRole } = setup({ sideBar: true });
    vi.spyOn(grid, 'getColumnDefs').mockReturnValue([{ header: 'Person', children: peopleColumns.slice(0, 2) }, peopleColumns[2]] as never);
    fireEvent.click(getByRole('button', { name: 'Columns' }));
    expect(listed(container)).toEqual(['Person', 'Name', 'Age', 'City']);
    fireEvent.click(getByLabelText('Age'));
    expect((getByLabelText('Person') as HTMLInputElement).indeterminate).toBe(true);
    fireEvent.click(getByLabelText('Collapse all'));
    expect(listed(container)).toEqual(['Person', 'City']);
    fireEvent.click(getByLabelText('Person'));
    fireEvent.click(getByLabelText('Person'));
    expect(grid.state.columnHidden).toEqual({ name: true, age: true });
  });
});

describe('filters tool panel', () => {
  it('edits inline, keeps its editor, and follows outside changes', () => {
    const { container, grid, getByRole, getByLabelText, getByText } = setup({ sideBar: { defaultToolPanel: 'filters' } });
    fireEvent.click(getByRole('button', { name: 'City' }));
    const paris = getByLabelText('Paris') as HTMLInputElement;
    fireEvent.click(paris);
    expect(grid.getRowCount()).toBe(8);
    expect(getByLabelText('Paris')).toBe(paris); // not remounted by its own change
    expect(getByText('1 active')).toBeTruthy();
    expect(container.querySelector('.hx-tp-filter-row .hx-tab-dot')).toBeTruthy();
    fireEvent.click(getByText('Clear all'));
    expect(grid.getRowCount()).toBe(12);
    expect((getByLabelText('Paris') as HTMLInputElement).checked).toBe(true);
    fireEvent.change(getByLabelText('Search filters'), { target: { value: 'na' } });
    expect([...container.querySelectorAll('.hx-tp-filter-row')].map((e) => e.textContent)).toEqual(['Name']);
  });
});
