import { useLayoutEffect, useMemo, useState, type RefObject } from 'react';
import { PageLoader, type DataSource, type Grid, type LoadingMode } from '@helixgrid/core';
import { useGridState } from './hooks';

interface PagerProps<T> {
  grid: Grid<T>;
  source: DataSource<T>;
  size: number;
  mode: LoadingMode;
  viewport: RefObject<HTMLDivElement | null>;
}

export function DataSourcePager<T>({ grid, source, size, mode, viewport }: PagerProps<T>) {
  const { sort, filters, quickFilter } = useGridState(grid, s => s);
  const [, redraw] = useState(0);
  const loader = useMemo(() => new PageLoader(source, { sort, filters, quickFilter }, size, mode, page => {
    if (!page.loading && !page.failed && page.rows !== grid.state.data) {
      const append = mode === 'infinite' && grid.state.data.length > 0 && page.rows.length > grid.state.data.length;
      if (!append && viewport.current) viewport.current.scrollTop = 0;
      grid.store.set({
        data: page.rows,
        ...(!append && { focusedCell: null, selection: null, editing: null }),
      });
    }
    redraw(n => n + 1);
  }), [source, sort, filters, quickFilter, size, mode, grid, viewport]);
  useLayoutEffect(() => {
    const refresh = () => {
      grid.setData([]);
      void loader.reload();
    };
    refresh();
    const unsubscribe = source.subscribe?.(refresh);
    return () => {
      loader.cancel();
      unsubscribe?.();
    };
  }, [loader, source, grid]);

  const { start, rows, total, more, loading, failed } = loader.state;
  useLayoutEffect(() => {
    const el = viewport.current;
    if (!el || mode !== 'infinite' || !more || loading || failed) return;
    const check = () => {
      if (el.clientHeight && el.scrollTop + el.clientHeight >= el.scrollHeight - 100) void loader.next();
    };
    el.addEventListener('scroll', check);
    // Wait for the new rows to be laid out before testing whether the viewport is full.
    const frame = requestAnimationFrame(check);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener('scroll', check);
    };
  }, [loader, mode, more, loading, failed, rows, viewport]);

  return (
    <nav className="hx-pager" aria-label="Row navigation">
      <span role="status">
        {failed ? 'Could not load rows' : loading ? 'Loading rows…'
          : (rows.length ? (start + 1) + '–' + (start + rows.length) : '0') + (total == null ? '' : ' of ' + total)}
      </span>
      {failed && <button type="button" onClick={() => loader.retry()}>Retry</button>}
      {mode === 'pages' && <button type="button" disabled={loading || !start} onClick={() => loader.previous()}>Previous</button>}
      <button type="button" disabled={loading || !more || failed} onClick={() => loader.next()}>
        {mode === 'pages' ? 'Next' : 'Load more'}
      </button>
    </nav>
  );
}
