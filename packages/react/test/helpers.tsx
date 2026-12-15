/**
 * Shared jsdom setup for the React tests.
 *
 * jsdom has no layout engine: every element reports a size of 0, so the
 * grid would never render any rows. We stub ResizeObserver and give the
 * `.hx-viewport` element a fixed client size so virtualization kicks in.
 */
import { act, cleanup, fireEvent, render, type RenderResult } from '@testing-library/react';
import { afterEach, beforeAll, vi } from 'vitest';
import { HelixGrid, type HelixColumn, type HelixGridProps } from '@helixgrid/react';

export const VIEWPORT_WIDTH = 800;
export const VIEWPORT_HEIGHT = 400;

export function installDomStubs() {
  beforeAll(() => {
    class RO {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = RO;

    const size = (dim: 'width' | 'height') =>
      function (this: HTMLElement) {
        if (this.classList?.contains('hx-viewport')) return dim === 'width' ? VIEWPORT_WIDTH : VIEWPORT_HEIGHT;
        return 0;
      };
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: size('width') });
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: size('height') });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });
}

export interface Person {
  id: number;
  name: string;
  age: number | null;
  city: string;
  address: { zip: string };
}

const NAMES = ['Ada', 'Grace', 'Alan', 'Linus', 'Barbara', 'Ken', 'Margaret', 'Dennis'];
const CITIES = ['Paris', 'Berlin', 'Rome'];

export function makePeople(n: number): Person[] {
  const out: Person[] = new Array(n);
  for (let i = 0; i < n; i++) {
    out[i] = {
      id: i + 1,
      name: `${NAMES[i % NAMES.length]} ${i + 1}`,
      age: 20 + ((i * 7) % 50),
      city: CITIES[i % CITIES.length],
      address: { zip: String(10000 + i) },
    };
  }
  return out;
}

export const peopleColumns: HelixColumn<Person>[] = [
  { field: 'name', header: 'Name' },
  { field: 'age', header: 'Age', type: 'number', editable: true },
  { field: 'city', header: 'City', editable: true },
];

export interface GridRender<T> extends RenderResult {
  viewport: HTMLElement;
  setProps: (next: Partial<HelixGridProps<T>>) => void;
}

export function renderGrid<T>(props: HelixGridProps<T>): GridRender<T> {
  const utils = render(<HelixGrid<T> {...props} />);
  const viewport = utils.container.querySelector<HTMLElement>('.hx-viewport')!;
  /** Re-renders the same grid instance with merged props. */
  const setProps = (next: Partial<HelixGridProps<T>>) => {
    props = { ...props, ...next };
    utils.rerender(<HelixGrid<T> {...props} />);
  };
  return { ...utils, viewport, setProps };
}

/** Rendered body rows in display order (sorted by data-row). */
export function bodyRows(container: HTMLElement): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>('.hx-body .hx-row')].sort(
    (a, b) => Number(a.dataset.row) - Number(b.dataset.row),
  );
}

/** Text content of a body cell at display row / ordered column index. */
export function cellText(container: HTMLElement, row: number, col: number): string | null {
  const el = container.querySelector(`.hx-body .hx-row[data-row="${row}"] [data-col="${col}"]`);
  return el ? el.textContent : null;
}

/** Text of one column for all rendered rows. */
export function columnTexts(container: HTMLElement, col: number): string[] {
  return bodyRows(container).map((r) => r.querySelector(`[data-col="${col}"]`)?.textContent ?? '');
}

export function headerCell(container: HTMLElement, colId: string): HTMLElement {
  return container.querySelector<HTMLElement>(`.hx-header [data-col-id="${colId}"]`)!;
}

/** The focused cell's {row, col}, or null. */
export function focusedCell(container: HTMLElement): { row: number; col: number } | null {
  const cell = container.querySelector<HTMLElement>('.hx-cell.hx-focused');
  if (!cell) return null;
  const row = cell.closest<HTMLElement>('[data-row]')!;
  return { row: Number(row.dataset.row), col: Number(cell.dataset.col) };
}

export function focusGrid(viewport: HTMLElement) {
  act(() => viewport.focus());
}

export function key(target: HTMLElement, k: string, init: Partial<KeyboardEventInit> = {}) {
  fireEvent.keyDown(target, { key: k, ...init });
}
