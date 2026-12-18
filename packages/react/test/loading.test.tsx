// @vitest-environment jsdom
import { act, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { LOADING_ANIMATIONS } from '../src';
import { installDomStubs, makePeople, peopleColumns, renderGrid } from './helpers';

installDomStubs();

it.each(LOADING_ANIMATIONS)('shows the %s animation while loading and announces it', (animation) => {
  const { container, viewport, setProps } = renderGrid({ data: makePeople(5), columns: peopleColumns, loading: true, loadingAnimation: animation });
  const layer = container.querySelector<HTMLElement>('.hx-loading')!;
  expect(layer.getAttribute('role')).toBe('status');
  expect(layer.textContent).toContain('Loading…');
  expect(viewport.getAttribute('aria-busy')).toBe('true');
  if (animation === 'skeleton' || animation === 'shimmer') {
    const cells = layer.querySelectorAll('.hx-skeleton-row:first-child .hx-skeleton-cell');
    expect(cells.length).toBe(peopleColumns.length);
    expect(layer.classList.contains('hx-shimmer')).toBe(animation === 'shimmer');
  }
  if (animation === 'spinner') expect(layer.querySelector('.hx-spinner')).toBeTruthy();
  if (animation === 'dots') expect(layer.querySelectorAll('.hx-dots i')).toHaveLength(3);
  if (animation === 'bar') expect(layer.querySelector('.hx-loading-bar-track')).toBeTruthy();
  act(() => setProps({ loading: false }));
  expect(container.querySelector('.hx-loading')).toBeNull();
  expect(viewport.hasAttribute('aria-busy')).toBe(false);
});

it('hides the empty message while loading and shows custom overlays and text', () => {
  const { container, setProps } = renderGrid({ data: [], columns: peopleColumns, loading: true, loadingText: 'Yükleniyor' });
  expect(container.querySelector('.hx-empty')).toBeNull();
  expect(container.querySelector('.hx-loading')!.textContent).toContain('Yükleniyor');
  act(() => setProps({ loadingOverlay: <b>Fetching orders</b> }));
  expect(container.querySelector('.hx-loading-card b')!.textContent).toBe('Fetching orders');
});

it('waits for loadingDelay so quick loads do not flash', () => {
  vi.useFakeTimers();
  try {
    const { container } = renderGrid({ data: makePeople(3), columns: peopleColumns, loading: true, loadingDelay: 200 });
    expect(container.querySelector('.hx-loading')).toBeNull();
    act(() => { vi.advanceTimersByTime(200); });
    expect(container.querySelector('.hx-loading')).toBeTruthy();
  } finally {
    vi.useRealTimers();
  }
});

it('shows the animation on its own while a data source loads, unless loading is false', async () => {
  let resolve!: () => void;
  const rows = makePeople(3);
  const dataSource = { getRows: () => new Promise<{ rows: typeof rows; total: number }>((r) => { resolve = () => r({ rows, total: 3 }); }) };
  const { container, setProps } = renderGrid({ data: [], columns: peopleColumns, dataSource, loadingAnimation: 'spinner' });
  await waitFor(() => expect(container.querySelector('.hx-spinner')).toBeTruthy());
  await act(async () => resolve());
  await waitFor(() => expect(container.querySelector('.hx-loading')).toBeNull());
  act(() => setProps({ loading: false }));
  expect(container.querySelector('.hx-loading')).toBeNull();
});
