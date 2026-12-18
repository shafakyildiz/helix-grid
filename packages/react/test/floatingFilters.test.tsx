// @vitest-environment jsdom
import { act, fireEvent, screen } from '@testing-library/react';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { Grid } from '@helixgrid/react';
import { floatingText, parseFloating } from '../src/FloatingFilters';
import { columnTexts, installDomStubs, makePeople, peopleColumns, renderGrid, type Person } from './helpers';

installDomStubs();

describe('floating filter parsing', () => {
  it('parses number operators and ranges', () => {
    expect(parseFloating('>= 30', 'number')).toEqual({ kind: 'number', op: 'gte', value: 30 });
    expect(parseFloating('42', 'number')).toEqual({ kind: 'number', op: 'eq', value: 42 });
    expect(parseFloating('!=5', 'number')).toEqual({ kind: 'number', op: 'neq', value: 5 });
    expect(parseFloating('50..10', 'number')).toEqual({ kind: 'number', op: 'between', value: 10, value2: 50 });
    expect(parseFloating('>abc', 'number')).toBeUndefined();
    expect(parseFloating('  ', 'number')).toBeNull();
  });

  it('parses dates and keeps the text operator', () => {
    expect(parseFloating('<2024-02-01', 'date')).toEqual({ kind: 'date', op: 'before', value: '2024-02-01' });
    expect(parseFloating('2024-03-01..2024-01-01', 'date')).toEqual({ kind: 'date', op: 'between', value: '2024-01-01', value2: '2024-03-01' });
    expect(parseFloating('2024-13-45', 'date')).toBeUndefined();
    expect(parseFloating('ad', 'text', { kind: 'text', op: 'startsWith', value: 'x' })).toEqual({ kind: 'text', op: 'startsWith', value: 'ad' });
  });

  it('round-trips the inline forms and rejects others', () => {
    for (const text of ['>=30', '7', '!=5', '10..50']) expect(floatingText(parseFloating(text, 'number')!, 'number')).toBe(text);
    expect(floatingText({ kind: 'set', values: [1] }, 'number')).toBeNull();
    expect(floatingText(undefined, 'text')).toBe('');
  });
});

describe('floating filter row', () => {
  it('filters as the user types, after a short pause', () => {
    vi.useFakeTimers();
    try {
      const gridRef = createRef<Grid<Person>>();
      const { container } = renderGrid({ data: makePeople(40), columns: peopleColumns, getRowId: (r) => r.id, floatingFilters: true, gridRef });
      const age = screen.getByRole('textbox', { name: 'Filter Age' });
      fireEvent.change(age, { target: { value: '>65' } });
      expect(gridRef.current!.state.filters.age).toBeUndefined();
      act(() => { vi.advanceTimersByTime(350); });
      expect(gridRef.current!.state.filters.age).toEqual({ kind: 'number', op: 'gt', value: 65 });
      const name = screen.getByRole('textbox', { name: 'Filter Name' });
      fireEvent.change(name, { target: { value: 'ada' } });
      fireEvent.keyDown(name, { key: 'Enter' });
      expect(columnTexts(container, 0).every((t) => t.toLowerCase().includes('ada'))).toBe(true);
      fireEvent.change(age, { target: { value: '>' } });
      fireEvent.keyDown(age, { key: 'Enter' });
      expect(age.getAttribute('aria-invalid')).toBe('true');
      expect(gridRef.current!.state.filters.age).toEqual({ kind: 'number', op: 'gt', value: 65 });
      fireEvent.change(age, { target: { value: '' } });
      fireEvent.keyDown(age, { key: 'Enter' });
      expect(gridRef.current!.state.filters.age).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows filters set elsewhere and clears ones it cannot edit inline', () => {
    const gridRef = createRef<Grid<Person>>();
    renderGrid({ data: makePeople(20), columns: peopleColumns, getRowId: (r) => r.id, floatingFilters: true, gridRef });
    act(() => gridRef.current!.setFilter('age', { kind: 'number', op: 'lte', value: 30 }));
    expect((screen.getByRole('textbox', { name: 'Filter Age' }) as HTMLInputElement).value).toBe('<=30');
    act(() => gridRef.current!.setFilter('city', { kind: 'set', values: ['Paris', 'Rome'] }));
    expect(screen.getByText('2 selected')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear filter City' }));
    expect(gridRef.current!.state.filters.city).toBeUndefined();
    expect(screen.getByRole('textbox', { name: 'Filter City' })).toBeTruthy();
  });

  it('adds a header row without changing the data rows', () => {
    const { container } = renderGrid({ data: makePeople(5), columns: peopleColumns, floatingFilters: true });
    const row = container.querySelector('.hx-floating-filters')!;
    expect(row.getAttribute('role')).toBe('row');
    expect(container.querySelector('.hx-viewport')!.getAttribute('aria-rowcount')).toBe('7');
    expect(container.querySelector('.hx-body .hx-row[data-row="0"]')!.getAttribute('aria-rowindex')).toBe('3');
  });
});
