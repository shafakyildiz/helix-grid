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
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return size;
}

export const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : () => {};
