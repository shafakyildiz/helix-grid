import { resolveColumns } from './columns';
import { applyValueColumns } from './columnTools';
import { pivotRows } from './pivot';
import { filterRows, sortRows, groupRows, type DisplayEntry } from './rowModel';
import type { ColumnDef, GridState } from './types';
import type { DataSource } from './dataSource';

export interface ServerQuery extends Pick<GridState, 'groupBy' | 'pivotMode' | 'pivotColumns' | 'valueColumns'> {
  collapsed: string[];
  totals: boolean;
}

/** Numeric entries index the leaf records in this response, not the full dataset. */
export interface Projection<T> {
  entries: DisplayEntry[];
  leafDepth: number;
  pivotColumns?: ColumnDef<T>[];
}

/** Reference server executor. Keep data, column definitions and callbacks on the server. */
export function createServerDataSource<T>(
  records: readonly T[], definitions: ColumnDef<T>[],
  options: { treeLevels?: string[]; maxBlocks?: number } = {},
): DataSource<T> {
  const columns = resolveColumns(definitions, {}, () => records);
  const text = (row: T) => columns.filter(c => !c.hidden)
    .map(c => c.format(c.getValue(row), row)).join('\u0001').toLowerCase();
  return {
    serverModel: true,
    maxBlocks: options.maxBlocks,
    getRows({start, end, sort, filters, quickFilter, signal, server, records: target}) {
      signal.throwIfAborted();
      if (!server) throw new Error('Missing server query');
      const values = applyValueColumns(columns, server.valueColumns);
      const indices = filterRows(records, columns, filters, quickFilter, text);
      if (target !== 'all' && server.pivotMode && server.pivotColumns.length) {
        const result = pivotRows(records, indices, values, server.groupBy, server.pivotColumns, sort, server.totals);
        if (result?.overflow) throw new RangeError('Too many pivot columns');
        if (result) {
          if (target) {
            const matches = result.drillDown(target.rowId, target.columnId);
            return { rows: matches.slice(start, end), total: matches.length };
          }
          const entries: DisplayEntry[] = [];
          for (let i = start; i < Math.min(result.model.count, end); i++) {
            const row = result.model.get(i)!;
            if (row.kind === 'group') entries.push(row);
          }
          return { rows: [], total: result.model.count, projection: {
            entries, leafDepth: 0, pivotColumns: result.columns.map(c => ({
              id: c.id, header: c.header, width: c.def.width, type: c.def.type,
              pinned: c.def.pinned, filterable: false,
            })),
          } };
        }
      }
      if (target && target !== 'all') throw new Error('No active pivot');
      const order = sortRows(records, indices, columns, sort);
      const levels = options.treeLevels ?? server.groupBy;
      if (target === 'all' || !levels.length) return {
        rows: Array.from(order.subarray(start, end), i => records[i]), total: order.length,
      };
      const all = groupRows(records, order, values, levels, new Set(server.collapsed));
      const rows: T[] = [];
      const entries = all.slice(start, end).map(e => typeof e === 'number' ? rows.push(records[e]) - 1 : e);
      return { rows, total: all.length, projection: { entries, leafDepth: levels.length } };
    },
  };
}
