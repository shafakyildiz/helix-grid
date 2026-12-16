import { AGGREGATES, RowModel, compileFilter } from './rowModel';
import type { Column, ColumnDef, DataRow, DisplayRow, FilterModel, GroupRow, RowId } from './types';

/** Id of the auto group column shown in tree data mode. */
export const TREE_COL_ID = '__hx_tree';

/**
 * Tree data. Give exactly one of:
 *  - `getDataPath`: every row of `data` names its path, e.g. `['Docs', 'Specs', 'grid.md']`.
 *    Missing intermediate levels become filler rows (shown as plain tree nodes).
 *  - `getChildren`: `data` holds the top-level rows; children are nested.
 */
export interface TreeDataOptions<T> {
  getDataPath?: (row: T) => readonly string[];
  getChildren?: (row: T) => readonly T[] | null | undefined;
  /** Rows at a depth below this start expanded. 0 (default): all collapsed; Infinity: all expanded. */
  defaultExpanded?: number;
  /** When filtering, also keep every descendant of a matching row (not only its ancestors). */
  includeChildrenOfMatches?: boolean;
}

/** Tree-specific info on display rows in tree data mode. */
export interface TreeRowInfo {
  hasChildren: boolean;
  /** Number of (filtered) direct children. */
  childCount: number;
  expanded: boolean;
  parentId: RowId | null;
  /** The node's own path segment (getDataPath mode), or ''. */
  key: string;
  /** Rolled-up values of aggregated columns, for rows that have children. */
  aggregates?: Record<string, unknown>;
  /** A row created for a missing level of a data path; it has no data. */
  filler?: boolean;
}

/**
 * Expansion state of a tree: a row is expanded when its depth is below
 * `depth`, unless its id is in `toggled` (which flips it). This makes
 * expand-all, collapse-all and expand-to-depth O(1).
 */
export interface TreeExpansion {
  depth: number;
  toggled: ReadonlySet<RowId>;
}

/** Static hierarchy of the data (independent of filter, sort and expansion). */
export interface TreeIndex<T> {
  /** Data rows. For `getDataPath` this is `data`; for `getChildren`, all nodes in pre-order. */
  rows: readonly T[];
  /** Number of data nodes; nodes at or past this index are fillers. */
  dataCount: number;
  size: number;
  parent: Int32Array;
  depth: Int32Array;
  ids: RowId[];
  keys: string[];
  /** Full (unfiltered) children, CSR; slot `size` lists the roots. */
  childStart: Int32Array;
  children: Int32Array;
  mode: 'path' | 'children';
}

const SEP = '\u001f';
const FILLER_PREFIX = '__hx_path:';

export function buildTree<T>(data: readonly T[], getId: (row: T, index: number) => RowId, opts: TreeDataOptions<T>): TreeIndex<T> {
  const parent: number[] = [];
  const depth: number[] = [];
  const ids: RowId[] = [];
  const keys: string[] = [];
  let rows: readonly T[] = data;
  let mode: TreeIndex<T>['mode'] = 'path';

  if (opts.getDataPath) {
    const getPath = opts.getDataPath;
    const n = data.length;
    const paths: (readonly string[])[] = new Array(n);
    const byPath = new Map<string, number>();
    for (let i = 0; i < n; i++) {
      const p = getPath(data[i]) ?? [];
      paths[i] = p;
      const k = p.join(SEP);
      if (!byPath.has(k)) byPath.set(k, i);
      ids.push(getId(data[i], i));
      keys.push(p.length ? String(p[p.length - 1]) : '');
      depth.push(Math.max(0, p.length - 1));
      parent.push(-1);
    }
    // Node for the first `len` segments of `p`, creating fillers as needed.
    const resolve = (p: readonly string[], len: number): number => {
      const k = p.slice(0, len).join(SEP);
      const hit = byPath.get(k);
      if (hit !== undefined) return hit;
      const node = ids.length;
      byPath.set(k, node);
      ids.push(FILLER_PREFIX + p.slice(0, len).join('/'));
      keys.push(String(p[len - 1]));
      depth.push(len - 1);
      parent.push(-1);
      parent[node] = len > 1 ? resolve(p, len - 1) : -1;
      return node;
    };
    for (let i = 0; i < n; i++) if (paths[i].length > 1) parent[i] = resolve(paths[i], paths[i].length - 1);
  } else {
    mode = 'children';
    const getChildren = opts.getChildren ?? (() => undefined);
    const flat: T[] = [];
    const visit = (list: readonly T[], par: number, d: number) => {
      for (const row of list) {
        const idx = flat.length;
        flat.push(row);
        parent.push(par);
        depth.push(d);
        keys.push('');
        const kids = getChildren(row);
        if (kids && kids.length) visit(kids, idx, d + 1);
      }
    };
    visit(data, -1, 0);
    for (let i = 0; i < flat.length; i++) ids.push(getId(flat[i], i));
    rows = flat;
  }

  const size = ids.length;
  const par = Int32Array.from(parent);
  const { start, list } = csr(size, par, null);
  return {
    rows,
    dataCount: rows.length,
    size,
    parent: par,
    depth: Int32Array.from(depth),
    ids,
    keys,
    childStart: start,
    children: list,
    mode,
  };
}

/** Children lists in CSR form for the nodes in `order` (all nodes when null), keeping that order. */
function csr(size: number, parent: Int32Array, order: Int32Array | null): { start: Int32Array; list: Int32Array } {
  const start = new Int32Array(size + 2);
  const m = order ? order.length : size;
  for (let j = 0; j < m; j++) {
    const x = order ? order[j] : j;
    const p = parent[x];
    start[(p < 0 ? size : p) + 1]++;
  }
  for (let s = 0; s <= size; s++) start[s + 1] += start[s];
  const cursor = start.slice(0, size + 1);
  const list = new Int32Array(m);
  for (let j = 0; j < m; j++) {
    const x = order ? order[j] : j;
    const p = parent[x];
    list[cursor[p < 0 ? size : p]++] = x;
  }
  return { start, list };
}

/** Filtered and sorted tree (independent of expansion). */
export interface TreeArrangement {
  /** Visible (filtered, sorted) children, CSR; slot `size` lists the roots. */
  childStart: Int32Array;
  children: Int32Array;
  /** Rolled-up aggregates per node with children (sparse). */
  aggregates: (Record<string, unknown> | undefined)[];
}

/** Filtered, sorted, expanded view of a tree. */
export interface TreeView extends TreeArrangement {
  /** Display order: node per display row. */
  nodes: Int32Array;
  expanded: Uint8Array;
}

export function isExpanded<T>(tree: TreeIndex<T>, x: number, expansion: TreeExpansion): boolean {
  return tree.depth[x] < expansion.depth !== expansion.toggled.has(tree.ids[x]);
}

/**
 * Filters and sorts a tree.
 *  - `passing`: nodes that pass the filters (null: no filter). Their
 *    ancestors are always kept; with `includeChildren`, their descendants too.
 *  - `sort`: orders data node indices; siblings keep that relative order, so
 *    sorting happens within each level. Fillers sit where their first child sorts.
 *  - Aggregated columns roll up over the kept leaves under each node.
 */
export function arrangeTree<T>(
  tree: TreeIndex<T>,
  passing: Int32Array | null,
  sort: (indices: Int32Array) => Int32Array,
  includeChildren: boolean,
  aggCols: Column<T>[],
): TreeArrangement {
  const { size, dataCount: D, parent } = tree;

  // 1. Kept nodes.
  let kept: Int32Array;
  if (passing) {
    const keep = new Uint8Array(size);
    for (let j = 0; j < passing.length; j++) {
      let x = passing[j];
      while (x >= 0 && !keep[x]) {
        keep[x] = 1;
        x = parent[x];
      }
    }
    if (includeChildren) {
      const done = new Uint8Array(size);
      const stack: number[] = [];
      for (let j = 0; j < passing.length; j++) {
        stack.push(passing[j]);
        while (stack.length) {
          const x = stack.pop()!;
          if (done[x]) continue;
          done[x] = 1;
          keep[x] = 1;
          for (let k = tree.childStart[x], e = tree.childStart[x + 1]; k < e; k++) stack.push(tree.children[k]);
        }
      }
    }
    let c = 0;
    for (let i = 0; i < D; i++) if (keep[i]) c++;
    kept = new Int32Array(c);
    c = 0;
    for (let i = 0; i < D; i++) if (keep[i]) kept[c++] = i;
  } else {
    kept = new Int32Array(D);
    for (let i = 0; i < D; i++) kept[i] = i;
  }

  // 2. Sibling order: data nodes in sorted order, fillers at their first child.
  const sorted = sort(kept);
  const order = new Int32Array(size);
  let len = 0;
  const emitted = new Uint8Array(size);
  const push = (x: number) => {
    const p = parent[x];
    if (p >= D && !emitted[p]) push(p);
    emitted[x] = 1;
    order[len++] = x;
  };
  for (let j = 0; j < sorted.length; j++) push(sorted[j]);
  const { start, list } = csr(size, parent, order.subarray(0, len));

  // 3. Aggregates over leaves.
  const aggregates: (Record<string, unknown> | undefined)[] = aggCols.length ? new Array(size) : [];
  if (aggCols.length) aggregateTree(tree, start, list, aggCols, aggregates);
  return { childStart: start, children: list, aggregates };
}

/** Filler nodes whose name passes the quick filter and the tree column's filter (other column filters never match them). */
export function matchingFillers<T>(tree: TreeIndex<T>, filters: FilterModel, quick: string): number[] {
  const out: number[] = [];
  if (Object.keys(filters).some((id) => id !== TREE_COL_ID)) return out;
  const test = filters[TREE_COL_ID] ? compileFilter(filters[TREE_COL_ID]) : null;
  const terms = quick.trim().toLowerCase().split(/\s+/).filter(Boolean);
  for (let x = tree.dataCount; x < tree.size; x++) {
    const name = tree.keys[x].toLowerCase();
    if ((!test || test(tree.keys[x])) && terms.every((t) => name.includes(t))) out.push(x);
  }
  return out;
}

/** Display order of an arranged tree: pre-order over expanded nodes. */
export function expandTree<T>(tree: TreeIndex<T>, arr: TreeArrangement, expansion: TreeExpansion): TreeView {
  const size = tree.size;
  const { childStart: start, children: list } = arr;
  const expanded = new Uint8Array(size);
  const nodes = new Int32Array(list.length);
  let n = 0;
  const stack: number[] = [];
  for (let k = start[size + 1] - 1; k >= start[size]; k--) stack.push(list[k]);
  while (stack.length) {
    const x = stack.pop()!;
    nodes[n++] = x;
    if (start[x + 1] > start[x] && isExpanded(tree, x, expansion)) {
      expanded[x] = 1;
      for (let k = start[x + 1] - 1; k >= start[x]; k--) stack.push(list[k]);
    }
  }
  return { ...arr, nodes: nodes.subarray(0, n), expanded };
}

/** `arrangeTree` + `expandTree`. */
export function flattenTree<T>(
  tree: TreeIndex<T>,
  passing: Int32Array | null,
  sort: (indices: Int32Array) => Int32Array,
  expansion: TreeExpansion,
  includeChildren: boolean,
  aggCols: Column<T>[],
): TreeView {
  return expandTree(tree, arrangeTree(tree, passing, sort, includeChildren, aggCols), expansion);
}

function aggregateTree<T>(
  tree: TreeIndex<T>,
  start: Int32Array,
  list: Int32Array,
  aggCols: Column<T>[],
  out: (Record<string, unknown> | undefined)[],
): void {
  const size = tree.size;
  // Pre-order over all kept nodes: each subtree's leaves are contiguous.
  const leafFrom = new Int32Array(size);
  const leafTo = new Int32Array(size);
  const leaves: number[] = [];
  const parents: number[] = [];
  const visit = (x: number) => {
    leafFrom[x] = leaves.length;
    if (start[x + 1] === start[x]) leaves.push(x);
    else {
      parents.push(x);
      for (let k = start[x]; k < start[x + 1]; k++) visit(list[k]);
    }
    leafTo[x] = leaves.length;
  };
  for (let k = start[size]; k < start[size + 1]; k++) visit(list[k]);
  if (!parents.length) return;
  for (const x of parents) out[x] = {};
  const L = leaves.length;
  for (const col of aggCols) {
    const agg = col.def.aggregate!;
    const values: unknown[] = new Array(L);
    for (let j = 0; j < L; j++) values[j] = col.getValue(tree.rows[leaves[j]]);
    if (agg === 'sum' || agg === 'avg' || agg === 'count') {
      const sum = new Float64Array(L + 1);
      const cnt = new Int32Array(L + 1);
      for (let j = 0; j < L; j++) {
        const v = values[j];
        const num = typeof v === 'number' && v === v;
        sum[j + 1] = sum[j] + (num ? (v as number) : 0);
        cnt[j + 1] = cnt[j] + (num ? 1 : 0);
      }
      for (const x of parents) {
        const a = leafFrom[x];
        const b = leafTo[x];
        out[x]![col.id] = agg === 'count' ? b - a : agg === 'sum' ? sum[b] - sum[a] : cnt[b] - cnt[a] ? (sum[b] - sum[a]) / (cnt[b] - cnt[a]) : null;
      }
    } else {
      const fn = typeof agg === 'function' ? agg : AGGREGATES[agg];
      for (const x of parents) out[x]![col.id] = fn(values.slice(leafFrom[x], leafTo[x]));
    }
  }
}

/**
 * Row model of a tree view. Data rows carry `tree` info; fillers are group
 * rows (`colId === TREE_COL_ID`) with `tree.filler`.
 */
export class TreeRowModel<T> extends RowModel<T> {
  constructor(
    readonly tree: TreeIndex<T>,
    readonly view: TreeView,
  ) {
    super(tree.rows, (_row, i) => tree.ids[i], view.nodes, null, 0);
  }

  override get(i: number): DisplayRow<T> | undefined {
    if (i < 0 || i >= this.count) return undefined;
    return this.nodeRow(this.view.nodes[i]);
  }

  override sourceIndex(i: number): number {
    const x = this.view.nodes[i];
    return x === undefined || x >= this.tree.dataCount ? -1 : x;
  }

  /** Display row of a node (regardless of whether it is visible). */
  nodeRow(x: number): DisplayRow<T> {
    const { tree, view } = this;
    const count = view.childStart[x + 1] - view.childStart[x];
    const p = tree.parent[x];
    const info: TreeRowInfo = {
      hasChildren: count > 0,
      childCount: count,
      expanded: view.expanded[x] === 1,
      parentId: p < 0 ? null : tree.ids[p],
      key: tree.keys[x],
    };
    const agg = view.aggregates[x];
    if (agg) info.aggregates = agg;
    const depth = tree.depth[x];
    if (x >= tree.dataCount) {
      info.filler = true;
      const row: GroupRow = {
        kind: 'group',
        id: String(tree.ids[x]),
        colId: TREE_COL_ID,
        value: tree.keys[x],
        depth,
        count,
        expanded: info.expanded,
        aggregates: agg ?? {},
        tree: info,
      };
      return row;
    }
    const row: DataRow<T> = { kind: 'data', id: tree.ids[x], sourceIndex: x, data: tree.rows[x], depth, tree: info };
    return row;
  }

  /** Node index of a row id, or -1. */
  nodeOf(id: RowId): number {
    const i = this.indexOfId(id);
    if (i >= 0) return this.view.nodes[i];
    return this.tree.ids.indexOf(id);
  }

  /** Path of segments from the root to node `x` (getDataPath mode). */
  pathOf(x: number): string[] {
    const out: string[] = [];
    for (let y = x; y >= 0; y = this.tree.parent[y]) out.push(this.tree.keys[y]);
    return out.reverse();
  }
}

/**
 * The auto group column for tree data. Its value is the node's path segment
 * (getDataPath) or, with getChildren, the value of `field`/`valueGetter` from
 * the override (falling back to the first column).
 */
export function treeColumnDef<T>(opts: TreeDataOptions<T>, defs: ColumnDef<T>[], override?: Partial<ColumnDef<T>>): ColumnDef<T> {
  let valueGetter: ColumnDef<T>['valueGetter'];
  if (!override?.valueGetter && !override?.field) {
    if (opts.getDataPath) {
      const gp = opts.getDataPath;
      valueGetter = (row) => {
        const p = gp(row);
        return p && p.length ? p[p.length - 1] : '';
      };
    } else {
      const first = defs.find((d) => !(d.id ?? d.field ?? '').startsWith('__hx'));
      if (first?.valueGetter) valueGetter = first.valueGetter;
      else if (first?.field) return { header: 'Group', width: 240, sortable: true, ...override, field: first.field, id: TREE_COL_ID, valueFormatter: override?.valueFormatter ?? first.valueFormatter };
    }
  }
  return { header: 'Group', width: 240, sortable: true, ...(valueGetter ? { valueGetter } : null), ...override, id: TREE_COL_ID };
}

/** Inserts the tree column before the first non-internal column. */
export function withTreeColumn<T>(defs: ColumnDef<T>[], opts: TreeDataOptions<T> | null, override?: Partial<ColumnDef<T>>): ColumnDef<T>[] {
  if (!opts) return defs;
  const at = defs.findIndex((d) => !(d.id ?? d.field ?? '').startsWith('__hx'));
  const out = defs.slice();
  out.splice(at < 0 ? out.length : at, 0, treeColumnDef(opts, defs, override));
  return out;
}

/* ------------------------------------------------------------------ */
/* Row moves (managed row dragging)                                    */
/* ------------------------------------------------------------------ */

export type DropPosition = 'before' | 'after' | 'inside';

/** A move of a tree row under a new parent (null: root) at a child index. */
export interface RowMove {
  id: RowId;
  newParentId: RowId | null;
  /** Index among the new parent's children (as displayed, without the moved row). */
  index: number;
  /** getDataPath mode: path of the new parent ([] for root). */
  newParentPath?: string[];
}

/** Computes a tree move, or null when it changes nothing or is not allowed (onto itself or a descendant). */
export function treeMove<T>(model: TreeRowModel<T>, id: RowId, targetId: RowId, pos: DropPosition): RowMove | null {
  const { tree, view } = model;
  const x = model.nodeOf(id);
  const t = model.nodeOf(targetId);
  if (x < 0 || t < 0 || x === t || x >= tree.dataCount) return null;
  for (let y = t; y >= 0; y = tree.parent[y]) if (y === x) return null;
  const newParent = pos === 'inside' ? t : tree.parent[t];
  const slot = newParent < 0 ? tree.size : newParent;
  const siblings: number[] = [];
  let current = -1;
  for (let k = view.childStart[slot]; k < view.childStart[slot + 1]; k++) {
    if (view.children[k] === x) current = siblings.length;
    else siblings.push(view.children[k]);
  }
  let index = siblings.length;
  if (pos !== 'inside') {
    const ti = siblings.indexOf(t);
    index = ti < 0 ? siblings.length : pos === 'before' ? ti : ti + 1;
  }
  if (index === current) return null; // already there
  const move: RowMove = { id, newParentId: newParent < 0 ? null : tree.ids[newParent], index };
  if (tree.mode === 'path') move.newParentPath = newParent < 0 ? [] : model.pathOf(newParent);
  return move;
}

/** New id order after moving `id` before/after `targetId`, or null if unchanged/invalid. */
export function reorderIds(ids: readonly RowId[], id: RowId, targetId: RowId, pos: 'before' | 'after'): RowId[] | null {
  if (id === targetId) return null;
  const from = ids.indexOf(id);
  if (from < 0 || ids.indexOf(targetId) < 0) return null;
  const out = ids.slice();
  out.splice(from, 1);
  const t = out.indexOf(targetId);
  out.splice(pos === 'before' ? t : t + 1, 0, id);
  for (let i = 0; i < out.length; i++) if (out[i] !== ids[i]) return out;
  return null;
}
