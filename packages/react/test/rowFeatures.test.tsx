// @vitest-environment jsdom
import { createRef } from 'react';
import { act, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { HelixGrid, type Grid, type HelixColumn } from '@helixgrid/react';
import { VIEWPORT_WIDTH, bodyRows, cellText, columnTexts, focusGrid, focusedCell, installDomStubs, key, makePeople, peopleColumns, renderGrid, type Person } from './helpers';

installDomStubs();

/** Presses and releases, so no drag listeners outlive the test. */
const press = (el: Element) => {
  fireEvent.pointerDown(el, { button: 0 });
  fireEvent.pointerUp(window);
};
const topOf = (el: Element) => Number(/translateY\((-?[\d.]+)px\)/.exec((el as HTMLElement).style.transform)![1]);
const getRowId = (p: Person) => p.id;

describe('variable row heights', () => {
  it('positions rows by their own heights and scrolls to far rows', () => {
    const gridRef = createRef<Grid<Person>>();
    const getRowHeight = (r: { kind: string; id: unknown }) => (Number(r.id) % 2 ? 50 : 30);
    const { container, viewport } = renderGrid({ data: makePeople(1000), columns: peopleColumns, getRowId, getRowHeight, gridRef });
    const rows = bodyRows(container);
    expect(rows.slice(0, 4).map(topOf)).toEqual([0, 50, 80, 130]);
    expect(rows[0].style.height).toBe('50px');
    expect(container.querySelector<HTMLElement>('.hx-body')!.style.height).toBe('40000px');
    act(() => gridRef.current!.setFocusedCell({ row: 500, col: 0 }));
    expect(viewport.scrollTop).toBe(20000 + 50 - (400 - 40)); // bottom edge aligned
    fireEvent.scroll(viewport);
    expect(cellText(container, 500, 0)).toContain('501');
  });

  it('pages by height', () => {
    const { container, viewport } = renderGrid({ data: makePeople(100), columns: peopleColumns, getRowHeight: () => 90 });
    focusGrid(viewport);
    key(viewport, 'PageDown');
    expect(focusedCell(container)!.row).toBe(3);
    key(viewport, 'PageUp');
    expect(focusedCell(container)!.row).toBe(0);
    for (let i = 0; i < 33; i++) key(viewport, 'PageDown');
    fireEvent.scroll(viewport);
    expect(focusedCell(container)!.row).toBe(99);
  });
});

interface Item { path: string[]; size: number }
const items: Item[] = [
  { path: ['docs'], size: 1 },
  { path: ['docs', 'a.md'], size: 3 },
  { path: ['docs', 'b.md'], size: 4 },
  { path: ['src', 'grid.ts'], size: 10 },
];
const itemColumns: HelixColumn<Item>[] = [{ field: 'size', type: 'number', aggregate: 'sum' }];
const treeData = { getDataPath: (r: Item) => r.path };
const treeProps = { data: items, columns: itemColumns, getRowId: (r: Item) => r.path.join('/'), treeData };

describe('tree data', () => {
  it('renders toggles, counts, fillers and rolled-up values', () => {
    const { container, viewport } = renderGrid(treeProps);
    expect(viewport.getAttribute('role')).toBe('treegrid');
    expect(columnTexts(container, 0)).toEqual(['docs2', 'src1']);
    expect(columnTexts(container, 1)).toEqual(['7', '10']);
    expect(container.querySelector('.hx-group-label')).toBeNull();
    fireEvent.click(container.querySelector('[data-row="0"] .hx-row-toggle')!);
    expect(columnTexts(container, 0)).toEqual(['docs2', 'a.md', 'b.md', 'src1']);
    const [docs, a] = bodyRows(container);
    expect(docs.getAttribute('aria-expanded')).toBe('true');
    expect(a.getAttribute('aria-expanded')).toBeNull();
    expect(a.getAttribute('aria-level')).toBe('2');
  });

  it('expands, collapses and walks up with the arrow keys', () => {
    const { container, viewport } = renderGrid(treeProps);
    focusGrid(viewport);
    key(viewport, 'ArrowRight');
    expect(bodyRows(container)).toHaveLength(4);
    key(viewport, 'ArrowDown');
    key(viewport, 'ArrowDown');
    key(viewport, 'ArrowLeft');
    expect(focusedCell(container)).toEqual({ row: 0, col: 0 });
    key(viewport, 'ArrowLeft');
    expect(bodyRows(container)).toHaveLength(2);
    key(viewport, 'Enter');
    key(viewport, 'ArrowRight'); // already open: moves on
    expect(focusedCell(container)).toEqual({ row: 0, col: 1 });
  });

  it('applies autoGroupColumn and follows prop changes', () => {
    const { container, setProps } = renderGrid({ ...treeProps, autoGroupColumn: { header: 'File' } });
    expect(container.querySelector('.hx-header')!.textContent).toContain('File');
    setProps({ treeData: undefined, autoGroupColumn: undefined });
    expect(bodyRows(container)).toHaveLength(4);
    expect(container.querySelector('.hx-tree-cell')).toBeNull();
  });
});

describe('master / detail', () => {
  const base = { data: makePeople(20), columns: peopleColumns, getRowId, rowHeight: 36 };

  it('toggles a viewport-wide panel below the row', () => {
    const { container } = renderGrid({ ...base, detailHeight: 120, isRowMaster: (p: Person) => p.id !== 2, detailRenderer: ({ row }) => <p>About {row.name}</p> });
    expect(container.querySelector('[data-row="1"] .hx-row-toggle')).toBeNull();
    const toggle = container.querySelector('[data-row="0"] [data-col="0"] .hx-row-toggle')!;
    fireEvent.click(toggle);
    const panel = container.querySelector<HTMLElement>('.hx-detail-row')!;
    expect(panel.textContent).toBe('About Ada 1');
    expect(topOf(panel)).toBe(36);
    expect(panel.style.height).toBe('120px');
    expect(panel.querySelector<HTMLElement>('.hx-detail')!.style.width).toBe(`${VIEWPORT_WIDTH}px`);
    expect(topOf(bodyRows(container)[1])).toBe(156);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(toggle);
    expect(container.querySelector('.hx-detail-row')).toBeNull();
    expect(topOf(bodyRows(container)[1])).toBe(36);
  });

  it('measures the content when no height is given', () => {
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('hx-detail-content') ? 77 : 0;
    });
    const { container } = renderGrid({ ...base, initialState: { expandedDetails: new Set([1]) }, detailRenderer: () => 'x' });
    expect(container.querySelector<HTMLElement>('.hx-detail-row')!.style.height).toBe('77px');
    expect(topOf(bodyRows(container)[1])).toBe(113);
  });

  it('uses the toggle column and Enter', () => {
    const { container, viewport } = renderGrid({ ...base, columns: [{ field: 'id' }, { field: 'name' }], masterDetailToggleColumn: 'name', detailRenderer: () => 'x' });
    expect(container.querySelector('[data-row="0"] [data-col="0"] .hx-row-toggle')).toBeNull();
    press(container.querySelector('[data-row="0"] [data-col="1"]')!);
    key(viewport, 'Enter');
    expect(container.querySelector('.hx-detail-row')).not.toBeNull();
  });

  it('keeps a nested grid from driving the outer one', () => {
    const gridRef = createRef<Grid<Person>>();
    const { container } = renderGrid({
      ...base,
      gridRef,
      detailHeight: 200,
      initialState: { expandedDetails: new Set([1]) },
      detailRenderer: () => <HelixGrid data={makePeople(3)} columns={peopleColumns} />,
    });
    const inner = container.querySelector<HTMLElement>('.hx-detail .hx-viewport')!;
    press(inner.querySelector('[data-row="1"] [data-col="1"]')!);
    expect(inner.querySelector('.hx-focused')).not.toBeNull();
    key(inner, 'ArrowDown');
    expect(inner.querySelector('.hx-focused')!.closest<HTMLElement>('[data-row]')!.dataset.row).toBe('2');
    expect(gridRef.current!.state.focusedCell).toBeNull();
  });
});

describe('row numbers', () => {
  it('numbers rows in display order in a pinned gutter', () => {
    const { container } = renderGrid({ data: makePeople(5), columns: peopleColumns, rowNumbers: true, checkboxSelection: true, initialState: { sort: [{ colId: 'age', dir: 'desc' }] } });
    expect(columnTexts(container, 0)).toEqual(['1', '2', '3', '4', '5']);
    expect(container.querySelector('.hx-region-left .hx-rownum')).not.toBeNull();
  });
});

describe('row dragging', () => {
  // Rects are all zero in jsdom, so clientY is the offset within the rows.
  const drag = (container: HTMLElement, row: number, y: number) => {
    fireEvent.pointerDown(container.querySelector(`[data-row="${row}"] .hx-drag-handle`)!, { button: 0, clientX: 0, clientY: row * 36 });
    fireEvent.pointerMove(window, { clientX: 5, clientY: y });
  };
  const base = { data: makePeople(4), columns: peopleColumns, getRowId, rowHeight: 36, rowDragging: true };

  it('shows a ghost and indicator, then emits the new order', () => {
    const onRowOrderChange = vi.fn();
    const { container } = renderGrid({ ...base, onRowOrderChange });
    drag(container, 0, 36 * 2 + 30);
    expect(container.querySelector('.hx-drag-ghost')!.textContent).toBe('Ada 1');
    expect(container.querySelector<HTMLElement>('.hx-drop-indicator')!.dataset.pos).toBe('after');
    fireEvent.pointerUp(window);
    expect(onRowOrderChange).toHaveBeenCalledExactlyOnceWith([2, 3, 1, 4]);
    expect(container.querySelector('.hx-drag-ghost, .hx-drop-indicator')).toBeNull();
  });

  it('reorders its own data without a handler; Escape cancels', () => {
    const { container } = renderGrid(base);
    drag(container, 0, 130);
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.pointerUp(window);
    expect(columnTexts(container, 1)[0]).toBe('Ada 1');
    drag(container, 3, 2);
    fireEvent.pointerUp(window);
    expect(columnTexts(container, 1)).toEqual(['Linus 4', 'Ada 1', 'Grace 2', 'Alan 3']);
  });

  it('is off while sorted', () => {
    const { container, viewport } = renderGrid({ ...base, initialState: { sort: [{ colId: 'name', dir: 'asc' }] } });
    expect(viewport.dataset.rowDrag).toBe('off');
    drag(container, 0, 130);
    expect(container.querySelector('.hx-drag-ghost')).toBeNull();
  });

  it('moves the focused row with Alt+arrows', () => {
    const { container, viewport } = renderGrid(base);
    press(container.querySelector('[data-row="0"] [data-col="1"]')!);
    key(viewport, 'ArrowDown', { altKey: true });
    expect(columnTexts(container, 1).slice(0, 2)).toEqual(['Grace 2', 'Ada 1']);
    expect(focusedCell(container)!.row).toBe(1);
  });

  it('drops onto a tree row to make it the parent', () => {
    const onRowMove = vi.fn();
    const { container } = renderGrid({ ...treeProps, rowHeight: 36, rowDragging: true, onRowMove, initialState: { treeExpansion: { depth: 1, toggled: new Set() } } });
    // docs, a.md, b.md, src, grid.ts
    drag(container, 1, 36 * 3 + 18);
    expect(container.querySelector<HTMLElement>('.hx-drop-indicator')!.dataset.pos).toBe('inside');
    fireEvent.pointerUp(window);
    expect(onRowMove).toHaveBeenCalledWith({ id: 'docs/a.md', newParentId: '__hx_path:src', index: 1, newParentPath: ['src'] });
    drag(container, 4, 34); // below the open "docs": its first child
    fireEvent.pointerUp(window);
    expect(onRowMove).toHaveBeenLastCalledWith({ id: 'src/grid.ts', newParentId: 'docs', index: 0, newParentPath: ['docs'] });
    onRowMove.mockClear();
    drag(container, 0, 36 + 18); // into its own child
    expect(container.querySelector<HTMLElement>('.hx-drop-indicator')!.hidden).toBe(true);
    fireEvent.pointerUp(window);
    expect(onRowMove).not.toHaveBeenCalled();
  });
});
