import { Grid } from './grid';
import { exportCsv, exportExcel, type ExportOptions } from './export';
import { exportPdf, type PdfExportOptions } from './pdf';
import type { DataSource, DataRequest } from './dataSource';

export interface RemoteReadOptions {
  /** Reject oversized results rather than writing a truncated file. */
  maxRows: number;
  pageSize?: number;
  signal?: AbortSignal;
  onProgress?: (loaded: number, total?: number) => void;
}

export type RemoteExportOptions = RemoteReadOptions & Omit<ExportOptions, 'selectedOnly'>;

// A source can ignore AbortSignal. Stop waiting even if it does.
function readPage<T>(source: DataSource<T>, request: DataRequest) {
  return new Promise<import('./dataSource').DataPage<T>>((resolve, reject) => {
    const {signal} = request;
    const abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, {once:true});
    Promise.resolve().then(() => {
      signal.throwIfAborted();
      return source.getRows(request);
    }).then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}

async function collect<T>(grid: Grid<T>, source: DataSource<T>,
  records: NonNullable<DataRequest['records']>, options: RemoteReadOptions): Promise<T[]> {
  const {maxRows, pageSize = 1000, signal, onProgress} = options;
  if (![maxRows, pageSize].every(n => Number.isSafeInteger(n) && n > 0))
    throw new RangeError('Positive integer maxRows and pageSize required');
  if (records !== 'all' && !source.serverModel) throw new Error('Remote drill-through requires a server source');
  signal?.throwIfAborted();
  const controller = new AbortController();
  const abort = () => controller.abort(signal?.reason);
  const stale = () => controller.abort(new Error('Source or query changed during remote read'));
  const state = grid.state;
  const {sort, filters, quickFilter, groupBy, pivotMode, pivotColumns, valueColumns, collapsedGroups} = state;
  const server = source.serverModel ? {
    groupBy, pivotMode, pivotColumns, valueColumns, collapsed:[...collapsedGroups], totals:grid.getPivotTotals(),
  } : undefined;
  const watched = ['sort', 'filters', 'quickFilter', 'groupBy', 'pivotMode', 'pivotColumns', 'valueColumns',
    'collapsedGroups', 'columns', 'columnHidden', 'columnOrder', 'columnPinned'] as const;
  const off = grid.store.subscribe(() => {
    if (watched.some(key => grid.state[key] !== state[key])) stale();
  });
  signal?.addEventListener('abort', abort, {once:true});
  let unsubscribe: (() => void) | undefined;
  try {
    unsubscribe = source.subscribe?.(stale);
    const result: T[] = [];
    let total: number | undefined;
    let snapshot: string | undefined;
    while (true) {
      controller.signal.throwIfAborted();
      const start = result.length;
      // Unknown totals may require a one-record probe to distinguish exact limits.
      const end = start + Math.min(pageSize, maxRows - start + 1);
      const page = await readPage(source, {
        start, end, sort, filters, quickFilter, server, records, snapshot, signal:controller.signal,
      });
      controller.signal.throwIfAborted();
      if (page.projection) throw new Error('Expected source records, received display projection');
      if (start && snapshot !== page.snapshot) throw new Error('Snapshot changed during remote read');
      snapshot = page.snapshot;
      if (total != null && page.total != null && total !== page.total) throw new Error('Total changed during remote read');
      total ??= page.total;
      const next = start + page.rows.length;
      if (next > maxRows || (total != null && total > maxRows)) throw new RangeError('Remote result exceeds maxRows');
      if (next > end || (total != null && (!Number.isSafeInteger(total) || total < next || (next < end && total > next))))
        throw new RangeError('Invalid remote page');
      for (const row of page.rows) result.push(row);
      onProgress?.(next, total);
      controller.signal.throwIfAborted();
      if (next === total || next < end) return result;
    }
  } finally {
    off();
    signal?.removeEventListener('abort', abort);
    unsubscribe?.();
  }
}

/** Request all matching source records for a server pivot cell. */
export function drillThroughRemote<T>(grid: Grid<T>, source: DataSource<T>,
  rowId: string, columnId: string, options: RemoteReadOptions) {
  return collect(grid, source, {rowId, columnId}, options);
}

async function exportGrid<T>(grid: Grid<T>, source: DataSource<T>, options: RemoteReadOptions) {
  const {columnOrder, columnHidden, columnPinned} = grid.state;
  const columns = grid.state.columns.map(c => c.def);
  const data = await collect(grid, source, 'all', options);
  options.signal?.throwIfAborted();
  // Preserve server ordering and filtering, including predicates only known to the server.
  return new Grid({data, columns, initialState:{columnOrder, columnHidden, columnPinned}});
}

export async function exportRemoteCsv<T>(grid: Grid<T>, source: DataSource<T>, options: RemoteExportOptions) {
  return exportCsv(await exportGrid(grid, source, options), options);
}

export async function exportRemoteExcel<T>(grid: Grid<T>, source: DataSource<T>, options: RemoteExportOptions) {
  return exportExcel(await exportGrid(grid, source, options), options);
}

/** All filtered source records as a PDF table. `maxRows` bounds both loading and the PDF. */
export async function exportRemotePdf<T>(grid: Grid<T>, source: DataSource<T>, options: RemoteReadOptions & Omit<PdfExportOptions, 'selectedOnly'>) {
  return exportPdf(await exportGrid(grid, source, options), options);
}
