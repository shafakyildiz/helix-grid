// @vitest-environment jsdom
import { act, fireEvent, screen } from '@testing-library/react';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { Grid, HelixColumn } from '@helixgrid/react';
import { columnTexts, installDomStubs, makePeople, peopleColumns, renderGrid, type Person } from './helpers';

installDomStubs();

describe('pagination', () => {
  it('renders one page with a footer and moves between pages', () => {
    const { container } = renderGrid({ data: makePeople(25), columns: peopleColumns, getRowId: (r) => r.id, pagination: true, paginationPageSize: 10 });
    expect(columnTexts(container, 0)[0]).toBe('Ada 1');
    expect(columnTexts(container, 0)).toHaveLength(10);
    expect(container.querySelector('.hx-page-range')!.textContent).toBe('1–10 of 25');
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(columnTexts(container, 0)[0]).toBe('Alan 11');
    expect(container.querySelector('.hx-page-range')!.textContent).toBe('11–20 of 25');
    fireEvent.click(screen.getByRole('button', { name: 'Last page' }));
    expect(columnTexts(container, 0)).toHaveLength(5);
    expect((screen.getByRole('button', { name: 'Next page' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'First page' }));
    expect(container.querySelector('.hx-page-range')!.textContent).toBe('1–10 of 25');
  });

  it('jumps to a typed page and changes the page size from the selector', () => {
    const gridRef = createRef<Grid<Person>>();
    const { container } = renderGrid({ data: makePeople(45), columns: peopleColumns, getRowId: (r) => r.id, pagination: true, paginationPageSize: 20, gridRef });
    const input = screen.getByRole('textbox', { name: 'Page' }) as HTMLInputElement;
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '3' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(gridRef.current!.getPage()).toBe(2);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '50' } });
    expect(gridRef.current!.getPageSize()).toBe(50);
    expect(gridRef.current!.getRowCount()).toBe(45);
    expect(container.querySelector('.hx-page-range')!.textContent).toBe('1–45 of 45');
  });

  it('hides the size selector on request and turns off with the prop', () => {
    const { container, setProps } = renderGrid({ data: makePeople(30), columns: peopleColumns, getRowId: (r) => r.id, pagination: true, paginationPageSize: 10, paginationPageSizeSelector: false });
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(columnTexts(container, 0)).toHaveLength(10);
    setProps({ pagination: false });
    expect(container.querySelector('.hx-pagination')).toBeNull();
    expect(columnTexts(container, 0).length).toBeGreaterThan(10);
  });

  it('uses localeText for its labels', () => {
    renderGrid({ data: makePeople(5), columns: peopleColumns, pagination: true, localeText: { 'Next page': 'Sonraki sayfa', 'Rows per page': 'Sayfa başına' } });
    expect(screen.getByRole('button', { name: 'Sonraki sayfa' })).toBeTruthy();
    expect(screen.getByText('Sayfa başına')).toBeTruthy();
  });
});

describe('tooltips', () => {
  it('shows a cell tooltip after hovering and hides it on leave', () => {
    vi.useFakeTimers();
    try {
      const columns: HelixColumn<Person>[] = [
        { field: 'name', header: 'Name', tooltip: true, headerTooltip: 'Full name' },
        { field: 'city', header: 'City', tooltip: (v) => (v === 'Paris' ? 'Capital of France' : '') },
      ];
      const { container } = renderGrid({ data: makePeople(3), columns, getRowId: (r) => r.id });
      const cell = container.querySelector<HTMLElement>('.hx-row[data-row="0"] [data-col="0"]')!;
      expect(cell.dataset.hxTip).toBe('Ada 1');
      expect(cell.getAttribute('aria-description')).toBe('Ada 1');
      // Empty text means no tooltip.
      expect(container.querySelector<HTMLElement>('.hx-row[data-row="1"] [data-col="1"]')!.dataset.hxTip).toBeUndefined();
      expect(container.querySelector<HTMLElement>('.hx-row[data-row="0"] [data-col="1"]')!.dataset.hxTip).toBe('Capital of France');
      expect(container.querySelector<HTMLElement>('.hx-header-cell')!.dataset.hxTip).toBe('Full name');

      fireEvent.pointerOver(cell, { pointerType: 'mouse' });
      expect(screen.queryByRole('tooltip')).toBeNull();
      act(() => { vi.advanceTimersByTime(500); });
      expect(screen.getByRole('tooltip').textContent).toBe('Ada 1');
      fireEvent.pointerDown(cell);
      expect(screen.queryByRole('tooltip')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('hideGroupedColumns', () => {
  it('removes the grouped column from the header until ungrouped', () => {
    const { container, setProps } = renderGrid({ data: makePeople(6), columns: peopleColumns, getRowId: (r) => r.id, groupBy: ['city'], hideGroupedColumns: true });
    const headers = () => [...container.querySelectorAll('.hx-header-cell')].map((h) => h.textContent);
    expect(headers().some((t) => t?.includes('City'))).toBe(false);
    setProps({ groupBy: [] });
    expect(headers().some((t) => t?.includes('City'))).toBe(true);
  });
});
