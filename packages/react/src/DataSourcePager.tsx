import { useText } from './locale';
import { useLayoutEffect, useMemo, useState, type RefObject } from 'react';
import { PageLoader, type DataSource, type Grid, type LoadingMode } from '@helixgrid/core';
import { useGridState } from './hooks';

interface PagerProps<T> {
  grid: Grid<T>;
  source: DataSource<T>;
  size: number;
  mode: LoadingMode;
  viewport: RefObject<HTMLDivElement | null>;
  onLoading?: (loading: boolean) => void;
}

export function DataSourcePager<T>({ grid, source, size, mode, viewport, onLoading }: PagerProps<T>) {
  const tr = useText();
  const { sort, filters, quickFilter, groupBy, collapsedGroups, pivotColumns, pivotMode, valueColumns } = useGridState(grid, s => s);
  const server = useMemo(() => source.serverModel ? {
    groupBy, collapsed: [...collapsedGroups], pivotColumns, pivotMode, valueColumns, totals: grid.getPivotTotals(),
  } : undefined, [source, groupBy, collapsedGroups, pivotColumns, pivotMode, valueColumns, grid]);
  const [, redraw] = useState(0);
  const loader = useMemo(() => new PageLoader(source, { sort, filters, quickFilter, server }, size, mode, page => {
    if (!page.loading && !page.failed && (page.rows !== grid.state.data || page.projection !== grid.state.projection)) {
      const append = mode === 'infinite' && grid.state.data.length > 0 && page.rows.length > grid.state.data.length;
      if (!append && viewport.current) viewport.current.scrollTop = 0;
      grid.store.set({
        data: page.rows, projection: page.projection,
        ...(!append && { focusedCell: null, selection: null, editing: null }),
      });
    }
    redraw(n => n + 1);
  }), [source, server, sort, filters, quickFilter, size, mode, grid, viewport]);
  useLayoutEffect(() => {
    const refresh = () => {
      grid.store.set({ data: [], projection: undefined });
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
  useLayoutEffect(() => { onLoading?.(loading); }, [loading, onLoading]);
  useLayoutEffect(() => () => onLoading?.(false), [onLoading]);
  useLayoutEffect(() => {
    const el = viewport.current;
    if (!el || mode !== 'infinite' || !more || loading || failed) return;
    const check = () => {
      if (el.clientHeight && el.scrollTop + el.clientHeight >= el.scrollHeight - 100) void loader.next();
    };
    el.addEventListener('scroll', check);
    // Wait for the new rows to be laid out before testing whether the viewport is full.
    // A small bounded window can never fill a large viewport. Do not silently
    // discard the first blocks while trying to fill it; retain manual navigation.
    const atCapacity = source.maxBlocks != null && loader.length >= source.maxBlocks * size;
    const frame = atCapacity ? undefined : requestAnimationFrame(check);
    return () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      el.removeEventListener('scroll', check);
    };
  }, [loader, mode, more, loading, failed, rows, viewport, source, size]);

  return (
    <nav className="hx-pager" aria-label={tr('Row navigation')}>
      <span role="status">
        {failed ? tr('Could not load rows') : loading ? tr('Loading rows…')
          : (loader.length ? (start + 1) + '–' + (start + loader.length) : '0') + (total == null ? '' : ' ' + tr('of') + ' ' + total)}
      </span>
      {failed && <button type="button" onClick={() => loader.retry()}>{tr('Retry')}</button>}
      {(mode === 'pages' || start > 0) && <button type="button" disabled={loading || !start} onClick={() => loader.previous()}>{tr('Previous')}</button>}
      <button type="button" disabled={loading || !more || failed} onClick={() => loader.next()}>
        {mode === 'pages' ? tr('Next') : tr('Load more')}
      </button>
    </nav>
  );
}
