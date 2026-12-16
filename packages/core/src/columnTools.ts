/**
 * Framework-agnostic helpers behind the columns tool panel, the row group
 * panel and the drop zones (row groups, values, column labels).
 */
import { AGGREGATES } from './rowModel';
import type { Grid } from './grid';
import type { Column, ColumnDef, GridState, ValueColumn } from './types';

export type ColumnZone = 'rowGroup' | 'values' | 'pivot';

/** Internal columns (e.g. the checkbox column) never appear in tool panels. */
export const isInternalColumn = (id: string): boolean => id.startsWith('__hx');

export const BUILTIN_AGG_FUNCS = Object.keys(AGGREGATES);

/* ---------------- value columns ---------------- */

/** Value columns implied by `ColumnDef.aggregate`. */
export function seedValueColumns<T>(columns: Column<T>[]): ValueColumn[] {
  const out: ValueColumn[] = [];
  for (const c of columns) {
    const agg = c.def.aggregate;
    if (agg) out.push({ colId: c.id, aggFunc: typeof agg === 'string' ? agg : 'custom' });
  }
  return out;
}

/**
 * Returns columns whose `def.aggregate` reflects the value columns: listed
 * columns aggregate with their `aggFunc`, others don't aggregate. Returns the
 * input array when nothing changes, so memoized consumers stay cached.
 */
export function applyValueColumns<T>(columns: Column<T>[], values: ValueColumn[]): Column<T>[] {
  const byId = new Map(values.map((v) => [v.colId, v.aggFunc]));
  let changed = false;
  const out = columns.map((c) => {
    const f = byId.get(c.id);
    const own = c.def.aggregate;
    const agg = f == null ? undefined : f in AGGREGATES ? (f as keyof typeof AGGREGATES) : typeof own === 'function' ? own : undefined;
    if (agg === own) return c;
    changed = true;
    return { ...c, def: { ...c.def, aggregate: agg } };
  });
  return changed ? out : columns;
}

/** Aggregation functions offered for a column. */
export function aggFuncsFor<T>(column: Column<T>): string[] {
  if (column.def.allowedAggFuncs?.length) return column.def.allowedAggFuncs;
  return typeof column.def.aggregate === 'function' ? ['custom', ...BUILTIN_AGG_FUNCS] : BUILTIN_AGG_FUNCS;
}

export function defaultAggFunc<T>(column: Column<T>): string {
  const allowed = aggFuncsFor(column);
  const own = column.def.aggregate;
  const preferred = typeof own === 'string' ? own : typeof own === 'function' ? 'custom' : column.def.type === 'number' ? 'sum' : 'count';
  return allowed.includes(preferred) ? preferred : allowed[0];
}

/* ---------------- zones ---------------- */

/** Column ids in a zone, in order. */
export function zoneColumnIds(state: Pick<GridState, 'groupBy' | 'valueColumns' | 'pivotColumns'>, zone: ColumnZone): string[] {
  if (zone === 'rowGroup') return state.groupBy;
  if (zone === 'pivot') return state.pivotColumns;
  return state.valueColumns.map((v) => v.colId);
}

/** Whether a column may be dropped in a zone (`enableRowGroup` etc. default to true). */
export function canDropInZone<T>(column: Column<T> | undefined, zone: ColumnZone): boolean {
  if (!column || isInternalColumn(column.id)) return false;
  const d = column.def;
  if (zone === 'rowGroup') return d.enableRowGroup !== false;
  if (zone === 'pivot') return d.enablePivot !== false;
  return d.enableValue !== false;
}

const insertAt = <X>(list: X[], item: X, index: number): X[] => {
  const out = [...list];
  out.splice(Math.max(0, Math.min(index, out.length)), 0, item);
  return out;
};

/**
 * Adds a column to a zone at `index`, or moves it there when already in the
 * zone. A column is never both a row group and a pivot: adding it to one
 * removes it from the other. Returns false when the drop is not allowed.
 */
export function dropInZone<T>(grid: Grid<T>, zone: ColumnZone, colId: string, index = Infinity): boolean {
  const column = grid.getColumn(colId);
  if (!canDropInZone(column, zone)) return false;
  const s = grid.state;
  if (zone === 'values') {
    const cur = s.valueColumns;
    const at = cur.findIndex((v) => v.colId === colId);
    const item = at >= 0 ? cur[at] : { colId, aggFunc: defaultAggFunc(column!) };
    const rest = cur.filter((v) => v.colId !== colId);
    const target = at >= 0 && at < index ? index - 1 : index;
    grid.setValueColumns(insertAt(rest, item, target));
    return true;
  }
  const cur = zoneColumnIds(s, zone);
  const at = cur.indexOf(colId);
  const rest = cur.filter((id) => id !== colId);
  const next = insertAt(rest, colId, at >= 0 && at < index ? index - 1 : index);
  if (zone === 'rowGroup') {
    if (s.pivotColumns.includes(colId)) grid.setPivotColumns(s.pivotColumns.filter((id) => id !== colId));
    grid.setGroupBy(next);
  } else {
    if (s.groupBy.includes(colId)) grid.setGroupBy(s.groupBy.filter((id) => id !== colId));
    grid.setPivotColumns(next);
  }
  return true;
}

export function removeFromZone<T>(grid: Grid<T>, zone: ColumnZone, colId: string): void {
  const s = grid.state;
  if (zone === 'values') grid.setValueColumns(s.valueColumns.filter((v) => v.colId !== colId));
  else if (zone === 'rowGroup') grid.setGroupBy(s.groupBy.filter((id) => id !== colId));
  else grid.setPivotColumns(s.pivotColumns.filter((id) => id !== colId));
}

export function setValueAggFunc<T>(grid: Grid<T>, colId: string, aggFunc: string): void {
  grid.setValueColumns(grid.state.valueColumns.map((v) => (v.colId === colId ? { colId, aggFunc } : v)));
}

/* ---------------- visibility ---------------- */

export function isColumnHidden<T>(state: Pick<GridState, 'columnHidden'>, column: Column<T>): boolean {
  return state.columnHidden[column.id] ?? column.hidden;
}

/** Shows or hides many columns in one state update. */
export function setColumnsHidden<T>(grid: Grid<T>, ids: string[], hidden: boolean): void {
  const next = { ...grid.state.columnHidden };
  for (const id of ids) next[id] = hidden;
  grid.store.set({ columnHidden: next });
}

/* ---------------- column tree ---------------- */

export type ColumnTreeNode<T = any> =
  | { kind: 'column'; id: string; column: Column<T> }
  | { kind: 'group'; id: string; header: string; children: ColumnTreeNode<T>[] };

/** A column definition that groups others (`children`). Shape kept loose so any group def works. */
interface GroupLike {
  children?: unknown[];
  groupId?: string;
  id?: string;
  header?: string;
  headerName?: string;
}

/**
 * Builds the tool-panel tree: column groups (defs with `children`) become
 * branches, everything else leaves. Leaves follow the grid's current column
 * order; a group sits where its first leaf is. Internal columns are skipped.
 */
export function buildColumnTree<T>(defs: ColumnDef<T>[], columns: Column<T>[], order: string[]): ColumnTreeNode<T>[] {
  const byId = new Map(columns.map((c) => [c.id, c]));
  const rank = new Map<string, number>();
  order.forEach((id, i) => rank.set(id, i));
  let n = order.length;
  for (const c of columns) if (!rank.has(c.id)) rank.set(c.id, n++);

  const used = new Set<string>();
  let leafIndex = 0;
  const leaves = columns.filter((c) => !isInternalColumn(c.id));
  let groupSeq = 0;

  const walk = (list: unknown[], path: string): ColumnTreeNode<T>[] => {
    const out: ColumnTreeNode<T>[] = [];
    for (const raw of list) {
      const g = raw as GroupLike & ColumnDef<T>;
      if (Array.isArray(g.children)) {
        const id = g.groupId ?? g.id ?? `${path}g${groupSeq++}`;
        const children = walk(g.children, id + '/');
        if (children.length) out.push({ kind: 'group', id, header: g.header ?? g.headerName ?? id, children });
        continue;
      }
      let col = byId.get(g.id ?? g.field ?? '');
      if (!col || used.has(col.id)) {
        // Fall back to position among leaves (ids derived from index).
        while (leafIndex < leaves.length && used.has(leaves[leafIndex].id)) leafIndex++;
        col = leaves[leafIndex];
      }
      if (!col || used.has(col.id) || isInternalColumn(col.id)) continue;
      used.add(col.id);
      out.push({ kind: 'column', id: col.id, column: col });
    }
    const first = (node: ColumnTreeNode<T>): number =>
      node.kind === 'column' ? rank.get(node.id)! : Math.min(...node.children.map(first));
    return out.sort((a, b) => first(a) - first(b));
  };
  const tree = walk(defs, '');
  // Columns not reached through defs (e.g. added internally) still appear.
  for (const c of leaves) if (!used.has(c.id)) tree.push({ kind: 'column', id: c.id, column: c });
  return tree;
}

/** Leaf columns under a tree node, in order. */
export function treeLeaves<T>(node: ColumnTreeNode<T>): Column<T>[] {
  return node.kind === 'column' ? [node.column] : node.children.flatMap(treeLeaves);
}

/** Current column order (all column ids, including ones never moved). */
export function columnOrderOf<T>(state: Pick<GridState, 'columnOrder'> & { columns: Column<T>[] }): string[] {
  const known = new Set(state.columns.map((c) => c.id));
  const order = state.columnOrder.filter((id) => known.has(id));
  const seen = new Set(order);
  for (const c of state.columns) if (!seen.has(c.id)) order.push(c.id);
  return order;
}

/** Moves several columns (in their given order) before `beforeId`. */
export function moveColumns<T>(grid: Grid<T>, ids: string[], beforeId: string | null): void {
  const moving = new Set(ids);
  const order = columnOrderOf(grid.state);
  // Dropping in front of one of the moved columns means in front of what follows it.
  if (beforeId != null && moving.has(beforeId)) beforeId = order.slice(order.indexOf(beforeId)).find((id) => !moving.has(id)) ?? null;
  const rest = order.filter((id) => !moving.has(id));
  let at = beforeId == null ? rest.length : rest.indexOf(beforeId);
  if (at < 0) at = rest.length;
  rest.splice(at, 0, ...ids);
  grid.store.set({ columnOrder: rest });
}
