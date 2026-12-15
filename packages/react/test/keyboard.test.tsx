// @vitest-environment jsdom
import { act, fireEvent } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CellValueChange, HelixColumn } from '@helixgrid/react';
import {
  cellText,
  focusGrid,
  focusedCell,
  installDomStubs,
  key,
  makePeople,
  peopleColumns,
  renderGrid,
  type Person,
} from './helpers';

installDomStubs();

describe('keyboard navigation', () => {
  const data = makePeople(100);

  it('focusing the grid focuses the first cell', () => {
    const { container, viewport } = renderGrid({ data, columns: peopleColumns });
    expect(focusedCell(container)).toBeNull();
    focusGrid(viewport);
    expect(focusedCell(container)).toEqual({ row: 0, col: 0 });
  });

  it('arrow keys move focus and clamp at the edges', () => {
    const { container, viewport } = renderGrid({ data, columns: peopleColumns });
    focusGrid(viewport);
    key(viewport, 'ArrowDown');
    key(viewport, 'ArrowDown');
    key(viewport, 'ArrowRight');
    expect(focusedCell(container)).toEqual({ row: 2, col: 1 });
    key(viewport, 'ArrowUp');
    key(viewport, 'ArrowLeft');
    key(viewport, 'ArrowLeft');
    expect(focusedCell(container)).toEqual({ row: 1, col: 0 });
    key(viewport, 'ArrowRight');
    key(viewport, 'ArrowRight');
    key(viewport, 'ArrowRight');
    expect(focusedCell(container)).toEqual({ row: 1, col: 2 });
  });

  it('Home/End jump to the first/last column; Ctrl+Home/End to the first/last row', () => {
    const { container, viewport } = renderGrid({ data, columns: peopleColumns });
    focusGrid(viewport);
    key(viewport, 'ArrowDown');
    key(viewport, 'End');
    expect(focusedCell(container)).toEqual({ row: 1, col: 2 });
    key(viewport, 'Home');
    expect(focusedCell(container)).toEqual({ row: 1, col: 0 });
    key(viewport, 'End', { ctrlKey: true });
    // The grid sets scrollTop; jsdom does not fire scroll events for that, so do it here.
    fireEvent.scroll(viewport);
    // The last row is scrolled into view and rendered.
    expect(focusedCell(container)).toEqual({ row: 99, col: 2 });
    key(viewport, 'Home', { metaKey: true });
    fireEvent.scroll(viewport);
    expect(focusedCell(container)).toEqual({ row: 0, col: 0 });
  });

  it('PageDown/PageUp move by a page of rows', () => {
    const { container, viewport } = renderGrid({ data, columns: peopleColumns });
    focusGrid(viewport);
    // 360px body / 36px rows = 10 rows → page = 9 rows.
    key(viewport, 'PageDown');
    expect(focusedCell(container)).toEqual({ row: 9, col: 0 });
    key(viewport, 'PageDown');
    fireEvent.scroll(viewport); // jsdom: programmatic scrollTop does not emit scroll
    expect(focusedCell(container)).toEqual({ row: 18, col: 0 });
    key(viewport, 'PageUp');
    expect(focusedCell(container)).toEqual({ row: 9, col: 0 });
  });

  it('Tab moves right and wraps to the next row', () => {
    const { container, viewport } = renderGrid({ data, columns: peopleColumns });
    focusGrid(viewport);
    key(viewport, 'Tab');
    key(viewport, 'Tab');
    expect(focusedCell(container)).toEqual({ row: 0, col: 2 });
    key(viewport, 'Tab');
    expect(focusedCell(container)).toEqual({ row: 1, col: 0 });
    key(viewport, 'Tab', { shiftKey: true });
    expect(focusedCell(container)).toEqual({ row: 0, col: 2 });
  });

  it('scrolls the focused cell into view', () => {
    const { viewport } = renderGrid({ data, columns: peopleColumns });
    focusGrid(viewport);
    key(viewport, 'End', { ctrlKey: true });
    // Last row bottom (100 * 36) aligned with the bottom of the 360px body.
    expect(viewport.scrollTop).toBe(100 * 36 - 360);
  });

  it('clicking a cell focuses it; shift-click extends a range', () => {
    const { container } = renderGrid({ data, columns: peopleColumns });
    fireEvent.pointerDown(container.querySelector('.hx-row[data-row="1"] [data-col="0"]')!);
    expect(focusedCell(container)).toEqual({ row: 1, col: 0 });
    fireEvent.pointerDown(container.querySelector('.hx-row[data-row="3"] [data-col="2"]')!, { shiftKey: true });
    expect(container.querySelectorAll('.hx-cell.hx-in-range')).toHaveLength(9);
  });

  it('Shift+Arrow extends a range and Escape collapses it', () => {
    const { container, viewport } = renderGrid({ data, columns: peopleColumns });
    focusGrid(viewport);
    key(viewport, 'ArrowRight', { shiftKey: true });
    key(viewport, 'ArrowDown', { shiftKey: true });
    expect(container.querySelectorAll('.hx-cell.hx-in-range')).toHaveLength(4);
    // Focus stays at the anchor.
    expect(focusedCell(container)).toEqual({ row: 0, col: 0 });
    key(viewport, 'Escape');
    expect(container.querySelectorAll('.hx-cell.hx-in-range')).toHaveLength(0);
  });

  it('Ctrl/Cmd+A selects every cell', () => {
    const small = makePeople(3);
    const { container, viewport } = renderGrid({ data: small, columns: peopleColumns });
    focusGrid(viewport);
    key(viewport, 'a', { metaKey: true });
    expect(container.querySelectorAll('.hx-cell.hx-in-range')).toHaveLength(9);
  });
});

describe('clipboard', () => {
  let writeText: ReturnType<typeof vi.fn<(text: string) => Promise<void>>>;
  beforeEach(() => {
    writeText = vi.fn<(text: string) => Promise<void>>(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  });

  it('Ctrl+C copies the selected range as TSV using formatted values', () => {
    const data = makePeople(5);
    data[1] = { ...data[1], name: 'Tab\there' };
    const columns: HelixColumn<Person>[] = [
      { field: 'name' },
      { field: 'age', valueFormatter: (v) => `${v}y` },
      { field: 'city' },
    ];
    const { viewport } = renderGrid({ data, columns });
    focusGrid(viewport);
    key(viewport, 'ArrowRight', { shiftKey: true });
    key(viewport, 'ArrowDown', { shiftKey: true });
    key(viewport, 'c', { ctrlKey: true });
    expect(writeText).toHaveBeenCalledTimes(1);
    // Cells containing tabs, newlines or quotes are quoted.
    expect(writeText).toHaveBeenCalledWith('Ada 1\t20y\n"Tab\there"\t27y');
  });

  it('Cmd+C on a single focused cell copies just that value', () => {
    const { viewport } = renderGrid({ data: makePeople(5), columns: peopleColumns });
    focusGrid(viewport);
    key(viewport, 'ArrowRight');
    key(viewport, 'c', { metaKey: true });
    expect(writeText).toHaveBeenCalledWith('20');
  });

  it('flashes the copied range', () => {
    const { viewport } = renderGrid({ data: makePeople(5), columns: peopleColumns });
    focusGrid(viewport);
    key(viewport, 'c', { ctrlKey: true });
    expect(viewport.classList.contains('hx-copied')).toBe(true);
  });
});

describe('editing', () => {
  const data: Person[] = makePeople(5);

  const editor = (container: HTMLElement) => container.querySelector<HTMLInputElement>('input.hx-editor');

  it('Enter starts editing an editable cell with the raw value', () => {
    const { container, viewport } = renderGrid({ data, columns: peopleColumns });
    focusGrid(viewport);
    key(viewport, 'ArrowRight');
    key(viewport, 'Enter');
    const input = editor(container)!;
    expect(input).not.toBeNull();
    expect(input.value).toBe('20');
    expect(document.activeElement).toBe(input);
    expect(input.closest('.hx-cell')!.classList.contains('hx-editing')).toBe(true);
  });

  it('does not edit non-editable cells', () => {
    const { container, viewport } = renderGrid({ data, columns: peopleColumns });
    focusGrid(viewport);
    key(viewport, 'Enter'); // name column is not editable
    expect(editor(container)).toBeNull();
  });

  it('Enter in the editor commits through onCellValueChange with a parsed number', () => {
    const onCellValueChange = vi.fn<(c: CellValueChange<Person>) => void>();
    const { container, viewport } = renderGrid({ data, columns: peopleColumns, onCellValueChange, getRowId: (r) => r.id });
    focusGrid(viewport);
    key(viewport, 'ArrowRight');
    key(viewport, 'Enter');
    const input = editor(container)!;
    fireEvent.change(input, { target: { value: '1,234' } });
    key(input, 'Enter');
    expect(onCellValueChange).toHaveBeenCalledTimes(1);
    const change = onCellValueChange.mock.calls[0][0];
    expect(change.oldValue).toBe(20);
    expect(change.newValue).toBe(1234);
    expect(change.rowId).toBe(1);
    expect(change.sourceIndex).toBe(0);
    expect(change.column.id).toBe('age');
    expect(change.newRow).toEqual({ ...data[0], age: 1234 });
    expect(change.newRow).not.toBe(data[0]);
    expect(editor(container)).toBeNull();
    // The grid does not own the data when a handler is given: the cell is unchanged.
    expect(cellText(container, 0, 1)).toBe('20');
  });

  // Regression: the editor re-dispatches ArrowDown after commit; the grid must not ignore it
  // as if still editing.
  it('Enter commit moves focus to the next row', () => {
    const { container, viewport } = renderGrid({ data, columns: peopleColumns, onCellValueChange: () => {} });
    focusGrid(viewport);
    key(viewport, 'ArrowRight');
    key(viewport, 'Enter');
    const input = editor(container)!;
    fireEvent.change(input, { target: { value: '21' } });
    key(input, 'Enter');
    expect(focusedCell(container)).toEqual({ row: 1, col: 1 });
  });

  it('without onCellValueChange the grid updates its own copy of the data', () => {
    const { container, viewport } = renderGrid({ data, columns: peopleColumns });
    focusGrid(viewport);
    key(viewport, 'End');
    key(viewport, 'Enter');
    const input = editor(container)!;
    fireEvent.change(input, { target: { value: 'Lisbon' } });
    key(input, 'Enter');
    expect(cellText(container, 0, 2)).toBe('Lisbon');
    expect(data[0].city).toBe('Paris'); // source array untouched
  });

  it('Escape cancels without committing', () => {
    const onCellValueChange = vi.fn();
    const { container, viewport } = renderGrid({ data, columns: peopleColumns, onCellValueChange });
    focusGrid(viewport);
    key(viewport, 'End');
    key(viewport, 'Enter');
    const input = editor(container)!;
    fireEvent.change(input, { target: { value: 'Nowhere' } });
    key(input, 'Escape');
    expect(editor(container)).toBeNull();
    expect(onCellValueChange).not.toHaveBeenCalled();
    expect(cellText(container, 0, 2)).toBe('Paris');
    expect(focusedCell(container)).toEqual({ row: 0, col: 2 });
  });

  it('typing a printable key starts editing with that character', () => {
    const { container, viewport } = renderGrid({ data, columns: peopleColumns });
    focusGrid(viewport);
    key(viewport, 'End');
    key(viewport, 'x');
    expect(editor(container)!.value).toBe('x');
  });

  it('Backspace starts editing with an empty value; F2 starts editing', () => {
    const { container, viewport } = renderGrid({ data, columns: peopleColumns });
    focusGrid(viewport);
    key(viewport, 'End');
    key(viewport, 'Backspace');
    expect(editor(container)!.value).toBe('');
    key(editor(container)!, 'Escape');
    key(viewport, 'F2');
    expect(editor(container)!.value).toBe('Paris');
  });

  it('double-click starts editing', () => {
    const { container } = renderGrid({ data, columns: peopleColumns });
    fireEvent.doubleClick(container.querySelector('.hx-row[data-row="2"] [data-col="2"]')!);
    expect(editor(container)!.value).toBe(data[2].city);
  });

  it('blur commits the edit', () => {
    const onCellValueChange = vi.fn<(c: CellValueChange<Person>) => void>();
    const { container, viewport } = renderGrid({ data, columns: peopleColumns, onCellValueChange });
    focusGrid(viewport);
    key(viewport, 'End');
    key(viewport, 'Enter');
    const input = editor(container)!;
    fireEvent.change(input, { target: { value: 'Oslo' } });
    act(() => input.blur());
    expect(onCellValueChange).toHaveBeenCalledTimes(1);
    expect(onCellValueChange.mock.calls[0][0].newValue).toBe('Oslo');
  });

  it('uses valueParser, valueSetter and editable as a function', () => {
    const onCellValueChange = vi.fn<(c: CellValueChange<Person>) => void>();
    const columns: HelixColumn<Person>[] = [
      {
        id: 'zip',
        field: 'address.zip',
        editable: (r) => r.id !== 2,
        valueParser: (t) => t.trim().toUpperCase(),
        valueSetter: (r, v) => ({ ...r, address: { zip: `Z-${String(v)}` } }),
      },
    ];
    const { container, viewport } = renderGrid({ data, columns, onCellValueChange });
    focusGrid(viewport);
    key(viewport, 'Enter');
    const input = editor(container)!;
    fireEvent.change(input, { target: { value: ' ab ' } });
    key(input, 'Enter');
    const change = onCellValueChange.mock.calls[0][0];
    expect(change.newValue).toBe('AB');
    expect(change.newRow.address.zip).toBe('Z-AB');

    // Row id 2 is not editable.
    fireEvent.pointerDown(container.querySelector('.hx-row[data-row="1"] [data-col="0"]')!);
    key(viewport, 'Enter');
    expect(editor(container)).toBeNull();
  });

  it('default field setter updates nested paths immutably', () => {
    const onCellValueChange = vi.fn<(c: CellValueChange<Person>) => void>();
    const columns: HelixColumn<Person>[] = [{ field: 'address.zip', editable: true }];
    const { container, viewport } = renderGrid({ data, columns, onCellValueChange });
    focusGrid(viewport);
    key(viewport, 'Enter');
    const input = editor(container)!;
    fireEvent.change(input, { target: { value: '99999' } });
    key(input, 'Enter');
    const { newRow } = onCellValueChange.mock.calls[0][0];
    expect(newRow.address.zip).toBe('99999');
    expect(data[0].address.zip).toBe('10000');
  });

  it('renders a custom editor and commits through it', () => {
    const onCellValueChange = vi.fn<(c: CellValueChange<Person>) => void>();
    const columns: HelixColumn<Person>[] = [
      {
        field: 'city',
        editable: true,
        editor: ({ initial, commit, cancel }) => (
          <span>
            <button data-testid="pick" onClick={() => commit('Madrid')}>
              {initial}
            </button>
            <button data-testid="cancel" onClick={cancel} />
          </span>
        ),
      },
    ];
    const { getByTestId, queryByTestId, viewport } = renderGrid({ data, columns, onCellValueChange });
    focusGrid(viewport);
    key(viewport, 'Enter');
    expect(getByTestId('pick').textContent).toBe('Paris');
    fireEvent.click(getByTestId('pick'));
    expect(onCellValueChange.mock.calls[0][0].newValue).toBe('Madrid');
    expect(queryByTestId('pick')).toBeNull();
  });
});
