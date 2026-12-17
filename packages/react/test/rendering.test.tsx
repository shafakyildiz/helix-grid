// @vitest-environment jsdom
import { fireEvent } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { HelixColumn } from '@helixgrid/react';
import {
  bodyRows,
  cellText,
  installDomStubs,
  makePeople,
  peopleColumns,
  renderGrid,
  VIEWPORT_HEIGHT,
  type Person,
} from './helpers';

installDomStubs();

describe('rendering & virtualization', () => {
  it('renders the header and only a window of rows for 10K rows', () => {
    const data = makePeople(10_000);
    const { container, viewport } = renderGrid({ data, columns: peopleColumns, getRowId: (r) => r.id });

    const headers = [...container.querySelectorAll('.hx-header [role="columnheader"]')].map((h) => h.textContent);
    expect(headers).toEqual(['Name', 'Age', 'City']);

    // normal density: 36px rows, 40px header → 360px of body = 10 rows + 8 overscan.
    const rows = bodyRows(container);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.length).toBeLessThan(50);
    expect(rows.length).toBe(Math.ceil((VIEWPORT_HEIGHT - 40) / 36) + 8);
    expect(rows[0].dataset.row).toBe('0');

    // Full scroll height is reserved and ARIA reports the real row count.
    const body = container.querySelector<HTMLElement>('.hx-body')!;
    expect(body.style.height).toBe(`${10_000 * 36}px`);
    expect(viewport.getAttribute('aria-rowcount')).toBe('10001');
    expect(cellText(container, 0, 0)).toBe('Ada 1');
  });

  it('renders a different window after scrolling', () => {
    const data = makePeople(10_000);
    const { container, viewport } = renderGrid({ data, columns: peopleColumns });
    viewport.scrollTop = 36 * 5000;
    fireEvent.scroll(viewport);
    const rows = bodyRows(container);
    const indices = rows.map((r) => Number(r.dataset.row));
    expect(indices).toContain(5000);
    expect(indices).not.toContain(0);
    expect(rows.length).toBeLessThan(50);
    expect(cellText(container, 5000, 0)).toBe(data[5000].name);
    // Rows are absolutely positioned via translateY.
    expect(rows.find((r) => r.dataset.row === '5000')!.style.transform).toBe(`translateY(${5000 * 36}px)`);
  });

  it('scales the scroll space beyond the browser max height (1M rows)', () => {
    const data = Array.from({ length: 1_000_000 }, (_, i) => ({ id: i }));
    const { container } = renderGrid({ data, columns: [{ field: 'id' }] });
    const body = container.querySelector<HTMLElement>('.hx-body')!;
    // 36M px of rows are mapped onto MAX_SCROLL_HEIGHT (15M).
    expect(body.style.height).toBe('15000000px');
    expect(bodyRows(container).length).toBeLessThan(50);
  });

  it('respects density and rowHeight', () => {
    const data = makePeople(5);
    const { container, setProps } = renderGrid({ data, columns: peopleColumns, density: 'compact' });
    const root = container.querySelector<HTMLElement>('.hx-root')!;
    expect(root.dataset.density).toBe('compact');
    expect(bodyRows(container)[0].style.height).toBe('30px');
    setProps({ rowHeight: 50 });
    expect(bodyRows(container)[0].style.height).toBe('50px');
  });

  it('applies theme, className, striped and rowClassName', () => {
    const data = makePeople(4);
    const { container } = renderGrid({
      data,
      columns: peopleColumns,
      theme: 'dark',
      className: 'mine',
      striped: true,
      rowClassName: (r) => (r.city === 'Berlin' ? 'berlin' : undefined),
    });
    const root = container.querySelector<HTMLElement>('.hx-root')!;
    expect(root.dataset.theme).toBe('dark');
    expect(root.classList.contains('mine')).toBe(true);
    const rows = bodyRows(container);
    expect(rows[1].classList.contains('hx-odd')).toBe(true);
    expect(rows[0].classList.contains('hx-odd')).toBe(false);
    expect(rows[1].classList.contains('berlin')).toBe(true);
  });

  it('theme="auto" omits data-theme so prefers-color-scheme applies', () => {
    const { container } = renderGrid({ data: makePeople(1), columns: peopleColumns, theme: 'auto' });
    expect(container.querySelector('.hx-root')!.hasAttribute('data-theme')).toBe(false);
  });

  it('supports field paths, valueGetter, valueFormatter, cell renderer and cellClass', () => {
    const data = makePeople(3);
    const columns: HelixColumn<Person>[] = [
      { field: 'address.zip', header: 'Zip' },
      { id: 'upper', valueGetter: (r) => r.name.toUpperCase() },
      { field: 'age', valueFormatter: (v) => `${v} yrs`, cellClass: (v) => ((v as number) > 25 ? 'old' : undefined) },
      { field: 'city', cell: ({ formatted, rowIndex }) => <b data-testid={`city-${rowIndex}`}>{formatted}!</b>, cellClass: 'city' },
    ];
    const { container, getByTestId } = renderGrid({ data, columns });
    expect(cellText(container, 0, 0)).toBe('10000');
    expect(cellText(container, 0, 1)).toBe('ADA 1');
    expect(cellText(container, 1, 2)).toBe('27 yrs');
    expect(getByTestId('city-0').textContent).toBe('Paris!');
    const ageCell = (r: number) => container.querySelector(`.hx-row[data-row="${r}"] [data-col="2"]`)!;
    expect(ageCell(0).classList.contains('old')).toBe(false); // 20
    expect(ageCell(1).classList.contains('old')).toBe(true); // 27
    expect(container.querySelector('.hx-row[data-row="0"] [data-col="3"]')!.classList.contains('city')).toBe(true);
    // Default header text is humanized from the id.
    expect(container.querySelector('.hx-header [data-col-id="upper"]')!.textContent).toBe('Upper');
  });

  it('number columns are right-aligned', () => {
    const { container } = renderGrid({ data: makePeople(1), columns: peopleColumns });
    expect(container.querySelector('.hx-row [data-col="1"]')!.classList.contains('hx-right')).toBe(true);
  });

  it('renders pinned columns inside .hx-region-left / .hx-region-right', () => {
    const data = makePeople(5);
    const columns: HelixColumn<Person>[] = [
      { field: 'name', pinned: 'left' },
      { field: 'age' },
      { field: 'city' },
      { field: 'id', pinned: 'right' },
    ];
    const { container } = renderGrid({ data, columns });
    const header = container.querySelector('.hx-header')!;
    expect(header.querySelector('.hx-region-left [data-col-id="name"]')).not.toBeNull();
    expect(header.querySelector('.hx-region-right [data-col-id="id"]')).not.toBeNull();
    expect(header.querySelector('.hx-region-center [data-col-id="age"]')).not.toBeNull();

    const row = bodyRows(container)[0];
    const left = row.querySelector('.hx-region-left')!;
    const right = row.querySelector('.hx-region-right')!;
    expect(left.querySelector('[data-col="0"]')!.textContent).toBe('Ada 1');
    // Ordered index: left (name) → center (age, city) → right (id).
    expect(right.querySelector('[data-col="3"]')!.textContent).toBe('1');
    expect(row.querySelector('.hx-region-center [data-col="1"]')!.textContent).toBe('20');
  });

  it('hides hidden columns', () => {
    const { container } = renderGrid({
      data: makePeople(2),
      columns: [{ field: 'name' }, { field: 'age', hidden: true }],
    });
    expect(container.querySelector('.hx-header [data-col-id="age"]')).toBeNull();
    expect(container.querySelectorAll('.hx-row[data-row="0"] [role="gridcell"]').length).toBe(1);
  });

  it('shows the default empty state', () => {
    const { container, getByText } = renderGrid({ data: [] as Person[], columns: peopleColumns });
    expect(container.querySelector('.hx-empty')).not.toBeNull();
    expect(getByText('No rows to show')).toBeTruthy();
    expect(bodyRows(container)).toHaveLength(0);
  });

  it('shows a custom empty state, also when filters remove every row', () => {
    const { container, getByText } = renderGrid({
      data: makePeople(10),
      columns: peopleColumns,
      quickFilter: 'nobody-matches-this',
      emptyState: <span>Nothing here</span>,
    });
    expect(getByText('Nothing here')).toBeTruthy();
    expect(bodyRows(container)).toHaveLength(0);
  });

  it('updates rows when the data prop changes', () => {
    const data = makePeople(3);
    const { container, setProps } = renderGrid({ data, columns: peopleColumns });
    expect(bodyRows(container)).toHaveLength(3);
    setProps({ data: [...data, ...makePeople(2)] });
    expect(bodyRows(container)).toHaveLength(5);
  });
});


it('tracks window resize and releases listeners when ResizeObserver is unavailable', () => {
  const observer = globalThis.ResizeObserver;
  try {
    Reflect.deleteProperty(globalThis, 'ResizeObserver');
    const { viewport, container, unmount } = renderGrid({ data: makePeople(100), columns: peopleColumns });
    const previous = bodyRows(container).length;
    Object.defineProperty(viewport, 'clientHeight', { value: 800, configurable: true });
    fireEvent.resize(window);
    expect(bodyRows(container).length).toBeGreaterThan(previous);
    unmount();
    Object.defineProperty(viewport, 'clientHeight', { get() { throw new Error('read after unmount'); } });
    fireEvent.resize(window);
  } finally {
    globalThis.ResizeObserver = observer;
  }
});
