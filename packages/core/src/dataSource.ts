import { filterRows, sortRows } from './rowModel';
import { resolveColumns } from './columns';
import type { ColumnDef, GridState, RowId } from './types';

export type DataQuery = Pick<GridState, 'sort' | 'filters' | 'quickFilter'>;

export interface DataRequest extends DataQuery {
  /** Zero-based, half-open interval. */
  start: number;
  end: number;
  signal: AbortSignal;
}

export interface DataPage<T> {
  rows: readonly T[];
  /** Omit when unknown. A short page then marks the end. */
  total?: number;
}

export interface DataSource<T> {
  getRows(request: DataRequest): DataPage<T> | Promise<DataPage<T>>;
  /** Invalidate cached results, for example after a server mutation. */
  subscribe?(refresh: () => void): () => void;
}

export interface RowTransaction<T> {
  add?: readonly T[];
  update?: readonly T[];
  remove?: readonly RowId[];
}

/** Apply a flat transaction atomically. Updates keep their position and additions append. */
export function applyTransaction<T>(
  rows: readonly T[], getId: (row: T) => RowId, tx: RowTransaction<T>,
): T[] {
  const byId = new Map<RowId, T>();
  for (const row of rows) {
    const id = getId(row);
    if (byId.has(id)) throw new Error('Duplicate row id: ' + id);
    byId.set(id, row);
  }
  const changed = new Set<RowId>();
  function mark(id: RowId, adding = false) {
    if (changed.has(id) || byId.has(id) === adding) throw new Error('Invalid transaction for row: ' + id);
    changed.add(id);
  }
  for (const id of tx.remove ?? []) {
    mark(id);
    byId.delete(id);
  }
  for (const row of tx.update ?? []) {
    const id = getId(row);
    mark(id);
    byId.set(id, row);
  }
  for (const row of tx.add ?? []) {
    const id = getId(row);
    mark(id, true);
    byId.set(id, row);
  }
  return Array.from(byId.values());
}

/** Local paging with global filtering and sorting. The source owns the rows. */
export function createArrayDataSource<T>(
  initial: readonly T[], definitions: ColumnDef<T>[], getId: (row: T) => RowId,
) {
  let rows = initial;
  const columns = resolveColumns(definitions);
  const listeners = new Set<() => void>();
  const text = (row: T) => columns.filter(c => !c.hidden)
    .map(c => c.format(c.getValue(row), row)).join('\u0001').toLowerCase();
  let last: DataQuery | undefined;
  let indices: Int32Array;
  return {
    getRows(q: DataRequest): DataPage<T> {
      if (!last || last.sort !== q.sort || last.filters !== q.filters || last.quickFilter !== q.quickFilter) {
        indices = sortRows(rows, filterRows(rows, columns, q.filters, q.quickFilter, text), columns, q.sort);
        last = q;
      }
      return { rows: Array.from(indices.subarray(q.start, q.end), i => rows[i]), total: indices.length };
    },
    subscribe(refresh: () => void) {
      listeners.add(refresh);
      return () => { listeners.delete(refresh); };
    },
    applyTransaction(tx: RowTransaction<T>) {
      rows = applyTransaction(rows, getId, tx);
      last = undefined;
      listeners.forEach(refresh => refresh());
    },
  };
}

export type LoadingMode = 'pages' | 'infinite';

export interface PageState<T> {
  rows: readonly T[];
  start: number;
  total?: number;
  more: boolean;
  loading: boolean;
  failed: boolean;
}

/** Serial page requests with cancellation and stale-response protection. */
export class PageLoader<T> {
  private request?: AbortController;
  private retryStart = 0;
  state: PageState<T> = { rows: [], start: 0, more: true, loading: false, failed: false };

  constructor(
    private source: DataSource<T>, private query: DataQuery,
    private size: number, private mode: LoadingMode,
    private notify: (state: PageState<T>) => void,
  ) {
    if (!Number.isSafeInteger(size) || size < 1) throw new RangeError('pageSize must be a positive integer');
  }

  cancel() { this.request?.abort(); }

  private publish(state: PageState<T>) {
    this.state = state;
    this.notify(state);
  }

  reload() { return this.load(0); }
  retry() { return this.load(this.retryStart); }
  next() {
    if (!this.state.loading && this.state.more) return this.load(this.state.start + this.state.rows.length);
  }
  previous() {
    if (this.mode === 'pages' && !this.state.loading && this.state.start) {
      return this.load(Math.max(0, this.state.start - this.size));
    }
  }

  private async load(start: number): Promise<void> {
    this.cancel();
    const controller = this.request = new AbortController();
    const { signal } = controller;
    this.retryStart = start;
    const old = this.state;
    this.publish({ ...old, loading: true, failed: false });
    try {
      const page = await this.source.getRows({ ...this.query, start, end: start + this.size, signal });
      if (signal.aborted) return;
      const end = start + page.rows.length;
      const total = page.total ?? (page.rows.length < this.size ? end : undefined);
      if (page.rows.length > this.size || (total != null &&
        (!Number.isSafeInteger(total) || total < 0 || (page.rows.length && total < end) ||
          (total > end && page.rows.length < this.size)))) {
        throw new RangeError('Invalid page bounds');
      }
      if (start && !page.rows.length) {
        if (total !== undefined && total < start) return await this.reload();
        this.publish({ ...old, total, more: false, loading: false, failed: false });
        return;
      }
      const append = this.mode === 'infinite' && start > 0;
      this.publish({
        rows: append ? old.rows.concat(page.rows) : page.rows, start: append ? 0 : start,
        total, more: total === undefined || end < total, loading: false, failed: false,
      });
    } catch {
      if (!signal.aborted) this.publish({ ...old, failed: true, loading: false });
    }
  }
}
