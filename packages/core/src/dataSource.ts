import type { Projection, ServerQuery } from './server';
export * from './server';
export * from './remoteExport';
import { filterRows, sortRows } from './rowModel';
import { resolveColumns } from './columns';
import type { ColumnDef, GridState, RowId } from './types';

export type DataQuery = Pick<GridState, 'sort' | 'filters' | 'quickFilter'> & { server?: ServerQuery };

export interface DataRequest extends DataQuery {
  /** Zero-based, half-open interval. */
  start: number;
  end: number;
  signal: AbortSignal;
  /** Fetch source records before grouping/pagination of the display model. */
  records?: 'all' | { rowId: string; columnId: string };
  /** Optional opaque snapshot token returned by the first page. */
  snapshot?: string;
}

export interface DataPage<T> {
  snapshot?: string;
  rows: readonly T[];
  projection?: Projection<T>;
  /** Omit when unknown. A short page then marks the end. */
  total?: number;
}

export interface DataSource<T> {
  serverModel?: boolean;
  /** LRU capacity in pages, or sliding window size in infinite mode. */
  maxBlocks?: number;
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
  const columns = resolveColumns(definitions, {}, () => rows);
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
  projection?: Projection<T>;
  start: number;
  total?: number;
  more: boolean;
  loading: boolean;
  failed: boolean;
}

/** Serial page requests with cancellation and stale-response protection. */
export class PageLoader<T> {
  private request?: AbortController;
  private cache = new Map<number, DataPage<T>>();
  private retryStart = 0;
  state: PageState<T> = { rows: [], start: 0, more: true, loading: false, failed: false };

  constructor(
    private source: DataSource<T>, private query: DataQuery,
    private size: number, private mode: LoadingMode,
    private notify: (state: PageState<T>) => void,
  ) {
    if (source.maxBlocks != null && (!Number.isSafeInteger(source.maxBlocks) || source.maxBlocks < 1))
      throw new RangeError('maxBlocks must be a positive integer');
    if (!Number.isSafeInteger(size) || size < 1) throw new RangeError('pageSize must be a positive integer');
  }

  cancel() { this.request?.abort(); }

  private publish(state: PageState<T>) {
    this.state = state;
    this.notify(state);
  }

  reload() { this.cache.clear(); return this.load(0); }
  get length() { return this.state.projection?.entries.length ?? this.state.rows.length; }
  retry() { return this.load(this.retryStart); }
  next() {
    if (!this.state.loading && this.state.more) return this.load(this.state.start + this.length);
  }
  previous() {
    if (!this.state.loading && this.state.start) {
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
      const page = this.cache.get(start) ?? await this.source.getRows({ ...this.query, start, end: start + this.size, signal });
      if (signal.aborted) return;
      const length = page.projection?.entries.length ?? page.rows.length;
      if (page.projection) {
        if (page.rows.length > length || page.projection.entries.some(entry =>
          typeof entry === 'number'
            ? !Number.isInteger(entry) || entry < 0 || entry >= page.rows.length
            : entry.kind !== 'group')) throw new RangeError('Invalid server projection');
      }
      if (this.mode === 'infinite' && this.cache.size && length) {
        const ids = (projection?: Projection<T>) => JSON.stringify(projection &&
          [projection.leafDepth, projection.pivotColumns?.map(c => c.id)]);
        if (ids(page.projection) !== ids(old.projection)) throw new Error('Server projection changed while scrolling');
      }
      const end = start + length;
      const total = page.total ?? (length < this.size ? end : undefined);
      if (length > this.size || (total != null &&
        (!Number.isSafeInteger(total) || total < 0 || (length && total < end) ||
          (total > end && length < this.size)))) throw new RangeError('Invalid page bounds');
      if (start && !length) {
        if (total !== undefined && total < start) return await this.reload();
        this.publish({ ...old, total, more: false, loading: false, failed: false });
        return;
      }
      const limit = this.source.maxBlocks ?? (this.mode === 'pages' ? 1 : Infinity);
      this.cache.delete(start);
      this.cache.set(start, page);
      if (this.cache.size > limit) {
        // Pages use LRU. Infinite mode drops the block opposite to the direction of travel.
        const oldest = this.cache.keys().next().value!;
        const opposite = start < old.start ? start + limit * this.size : old.start;
        this.cache.delete(this.mode === 'pages' ? oldest : opposite);
      }
      let first = start;
      let last = start;
      if (this.mode === 'infinite') {
        while (this.cache.has(first - this.size)) first -= this.size;
        while (this.cache.has(last + this.size)) last += this.size;
      }
      let rows = page.rows;
      let projection = page.projection;
      if (first !== last) {
        const merged: T[] = [];
        if (projection) projection = { ...projection, entries: [] };
        for (let offset = first; offset <= last; offset += this.size) {
          const block = this.cache.get(offset)!;
          if (projection) {
            for (const e of block.projection!.entries)
              projection.entries.push(typeof e === 'number' ? e + merged.length : e);
          }
          for (const row of block.rows) merged.push(row);
        }
        rows = merged;
      }
      const tail = this.cache.get(last)!;
      const tailSize = tail.projection?.entries.length ?? tail.rows.length;
      const knownTotal = total ?? tail.total ?? (tailSize < this.size ? last + tailSize : undefined);
      this.publish({
        rows, projection, start: first, total: knownTotal,
        more: knownTotal === undefined || last + tailSize < knownTotal, loading: false, failed: false,
      });
    } catch {
      if (!signal.aborted) this.publish({ ...old, failed: true, loading: false });
    }
  }
}
