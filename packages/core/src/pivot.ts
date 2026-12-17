import { resolveColumns } from './columns';
import { AGGREGATES, RowModel } from './rowModel';
import type { Column, ColumnDef, GroupRow, SortItem } from './types';

// Preserve type and tuple boundaries, including blank vs missing dimensions.
function tuple(values: unknown[]) {
  return JSON.stringify(values.map(v => [v instanceof Date ? 'date' : typeof v, String(v)]));
}

const label = (values: unknown[]) => values.map(v => v == null || v === '' ? '(empty)' : String(v)).join(' / ');

export function pivotRows<T>(data: readonly T[], indices: Int32Array, columns: Column<T>[],
  groups: string[], labels: string[], sort: SortItem[], totals = false) {
  const byId = new Map(columns.map(c => [c.id, c]));
  const pick = (ids: string[]) => ids.flatMap(id => byId.get(id) ?? []);
  const dimensions = pick(groups);
  const axes = pick(labels);
  const measures = columns.filter(c => c.def.aggregate);
  if (!axes.length || !measures.length) return null;

  const buckets = new Map<string, { row: GroupRow; cells: Map<string, unknown[][]> }>();
  const headers = new Map<string, string[]>();
  const rowKey = '__hx_pivot_label';
  const defs: ColumnDef<T>[] = [{
    id: rowKey, header: dimensions.map(c => c.header).join(' / ') || 'Total',
    filterable: false, width: 200, pinned: 'left',
  }];
  const addGrand = totals && dimensions.length > 0;
  const grandKey = '__grand__';
  const totalAxis = '__total__';
  const axisById = new Map<string, string>();
  for (const i of indices) {
    const source = data[i];
    const values = dimensions.map(c => c.getValue(source));
    const axis = axes.map(c => c.getValue(source));
    const axisKey = tuple(axis);
    const measureValues = measures.map(c => c.getValue(source));
    for (const key of addGrand ? [tuple(values), grandKey] : [tuple(values)]) {
      let bucket = buckets.get(key);
      if (!bucket) {
        const value = key === grandKey ? 'Grand total' : dimensions.length ? label(values) : 'Total';
        const row: GroupRow = {
          kind: 'group', id: '__hx_pivot_' + key, colId: rowKey, value, depth: 0,
          count: 0, expanded: false, aggregates: { [rowKey]: value },
        };
        bucket = { row, cells: new Map() };
        buckets.set(key, bucket);
      }
      bucket.row.count++;
      for (const columnKey of totals ? [axisKey, totalAxis] : [axisKey]) {
        if (!headers.has(columnKey)) {
          // Bound accidental cardinality (e.g. dropping an ID column into labels).
          if (defs.length - 1 + measures.length > 1000) return { overflow: true as const };
          headers.set(columnKey, measures.map(c => {
            const id = '__hx_pivot_' + encodeURIComponent(JSON.stringify([labels, columnKey, c.id]));
            const agg = c.def.aggregate;
            axisById.set(id, columnKey);
            defs.push({
              id, header: (columnKey === totalAxis ? 'Total' : label(axis)) + ' · ' + (typeof agg === 'string' ? agg : 'custom') + ' ' + c.header,
              width: 180, type: 'number', filterable: false,
              valueFormatter: agg === 'count' ? undefined : c.def.valueFormatter,
            });
            return id;
          }));
        }
        let cells = bucket.cells.get(columnKey);
        if (!cells) bucket.cells.set(columnKey, cells = measures.map(() => []));
        measureValues.forEach((v, j) => cells[j].push(v));
      }
    }
  }
  const rows: GroupRow[] = [];
  for (const { row, cells } of buckets.values()) {
    for (const [key, lists] of cells) {
      const ids = headers.get(key)!;
      measures.forEach((c, j) => {
        const agg = c.def.aggregate!;
        row.aggregates[ids[j]] = (typeof agg === 'function' ? agg : AGGREGATES[agg])(lists[j]);
      });
    }
    if (row.id !== '__hx_pivot_' + grandKey) rows.push(row);
  }
  if (sort.length) rows.sort((a, b) => {
    for (const { colId, dir } of sort) {
      const x = a.aggregates[colId], y = b.aggregates[colId];
      if (x == null && y == null) continue;
      if (x == null || y == null) return x == null ? 1 : -1;
      const delta = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
      if (delta) return dir === 'asc' ? delta : -delta;
    }
    return 0;
  });
  const grand = buckets.get(grandKey);
  if (grand) rows.push(grand.row);
  if (totals) defs.sort((a,b) => Number(axisById.get(a.id!) === totalAxis) - Number(axisById.get(b.id!) === totalAxis));
  // Drill on demand to avoid storing a second index for every cell.
  function drillDown(rowId: string, colId: string): T[] {
    const axis = axisById.get(colId);
    if (!axis && colId !== rowKey) return [];
    const matches: T[] = [];
    for (const i of indices) {
      const item = data[i];
      if (rowId !== grand?.row.id && rowId !== '__hx_pivot_' + tuple(dimensions.map(c => c.getValue(item)))) continue;
      if (!axis || axis === totalAxis || tuple(axes.map(c => c.getValue(item))) === axis) matches.push(item);
    }
    return matches;
  }
  return {
    drillDown,
    overflow: false as const,
    columns: resolveColumns(defs),
    model: new RowModel<T>(data, (_, index) => index, null, rows, 0),
  };
}
