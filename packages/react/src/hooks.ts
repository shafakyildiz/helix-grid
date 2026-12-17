import { useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Grid, GridSnapshot } from '@helixgrid/core';

/**
 * Subscribes to a slice of grid state. The component re-renders only when
 * the selected value changes (compared with Object.is).
 */
export function useGridState<T, S>(grid: Grid<T>, selector: (s: GridSnapshot<T>) => S): S {
  const selRef = useRef(selector);
  selRef.current = selector;
  const getSnapshot = useCallback(() => selRef.current(grid.store.get()), [grid]);
  return useSyncExternalStore(grid.store.subscribe, getSnapshot, getSnapshot);
}

export interface Size {
  width: number;
  height: number;
}

/** Keep embedded grids usable in hosts without ResizeObserver. */
export function observeSize(el: HTMLElement, update: () => void) {
  update();
  if (typeof ResizeObserver === 'undefined') {
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }
  const observer = new ResizeObserver(update);
  observer.observe(el);
  return () => observer.disconnect();
}

/** Observes the content-box size of an element. */
export function useElementSize(ref: React.RefObject<HTMLElement | null>): Size {
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const width = el.clientWidth;
      const height = el.clientHeight;
      setSize((s) => (s.width === width && s.height === height ? s : { width, height }));
    };
    return observeSize(el, update);
  }, [ref]);
  return size;
}

export const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : () => {};
