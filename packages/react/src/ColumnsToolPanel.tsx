import { useText } from './locale';
import { PivotTools } from './PivotTools';
import { ChartPanel } from './GridChart';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildColumnTree,
  columnOrderOf,
  isColumnHidden,
  moveColumns,
  setColumnsHidden,
  treeLeaves,
  type Column,
  type ColumnTreeNode,
  type Grid,
} from '@helixgrid/core';
import { ColumnDropZone } from './DropZones';
import { beginColumnDrag, insertIndex, registerDropTarget } from './dnd';
import { useGridState } from './hooks';
import { PanelIcons, PanelSearch, TriCheck } from './panelIcons';

interface TreeRow<T> {
  node: ColumnTreeNode<T>;
  label: string;
  depth: number;
  /** Leaf columns that match the search. */
  leaves: Column<T>[];
}

/** Visible rows of the tree. A matching group keeps all its children. */
function flatten<T>(nodes: ColumnTreeNode<T>[], q: string, collapsed: ReadonlySet<string>, depth = 0): TreeRow<T>[] {
  const out: TreeRow<T>[] = [];
  for (const node of nodes) {
    if (node.kind === 'column') {
      if (!q || node.column.header.toLowerCase().includes(q)) out.push({ node, label: node.column.header, depth, leaves: [node.column] });
      continue;
    }
    const childQuery = node.header.toLowerCase().includes(q) ? '' : q;
    const all = flatten(node.children, childQuery, new Set(), depth + 1);
    if (!all.length) continue;
    const leaves = all.flatMap((r) => (r.node.kind === 'column' ? r.leaves : []));
    out.push({ node, label: node.header, depth, leaves });
    // Searching shows matches even inside collapsed groups.
    if (q) out.push(...all);
    else if (!collapsed.has(node.id)) out.push(...flatten(node.children, '', collapsed, depth + 1));
  }
  return out;
}

const groupIds = <T,>(nodes: ColumnTreeNode<T>[]): string[] => nodes.flatMap((n) => (n.kind === 'group' ? [n.id, ...groupIds(n.children)] : []));

function ColumnsToolPanelImpl<T>({ grid }: { grid: Grid<T> }) {
  const tr = useText();
  const columns = useGridState(grid, (s) => s.columns);
  const order = useGridState(grid, (s) => s.columnOrder);
  const columnHidden = useGridState(grid, (s) => s.columnHidden);
  const pivotMode = useGridState(grid, (s) => s.pivotMode);
  const defs = grid.getColumnDefs();
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const [insert, setInsert] = useState<number | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const tree = useMemo(() => buildColumnTree(defs, columns, columnOrderOf({ columns, columnOrder: order })), [defs, columns, order]);
  const groups = useMemo(() => groupIds(tree), [tree]);
  const q = query.trim().toLowerCase();
  const rows = useMemo(() => flatten(tree, q, collapsed), [tree, q, collapsed]);

  const checkState = (cols: Column<T>[]): 'on' | 'off' | 'mixed' => {
    const shown = cols.reduce((n, c) => n + (isColumnHidden({ columnHidden }, c) ? 0 : 1), 0);
    return shown === 0 ? 'off' : shown === cols.length ? 'on' : 'mixed';
  };
  const toggleCols = (cols: Column<T>[]) =>
    setColumnsHidden(
      grid,
      cols.map((c) => c.id),
      checkState(cols) === 'on',
    );
  const shownLeaves = rows.filter((r) => r.depth === 0).flatMap((r) => r.leaves);

  /** Moves columns in front of the row at `index` (or behind the last row). */
  const moveTo = (ids: string[], index: number) => {
    const row = rows[index];
    if (row) return moveColumns(grid, ids, treeLeaves(row.node)[0].id);
    const last = rows.length ? treeLeaves(rows[rows.length - 1].node).at(-1)!.id : null;
    const all = columnOrderOf(grid.state);
    moveColumns(grid, ids, last == null ? null : (all[all.indexOf(last) + 1] ?? null));
  };
  /** Index of the row after row `i` and its children. */
  const skipRow = (i: number) => {
    const at = rows.findIndex((x, j) => j > i && x.depth <= rows[i].depth);
    return at < 0 ? rows.length : at;
  };
  const moveRef = useRef(moveTo);
  useEffect(() => {
    moveRef.current = moveTo;
  });

  useEffect(() => {
    const el = listRef.current!;
    const items = () => [...el.querySelectorAll<HTMLElement>('.hx-tp-row')];
    return registerDropTarget({
      grid,
      el,
      over(item, x, y) {
        // Chips dragged here leave their zone instead.
        const ok = item.source === 'list' || item.source === 'header';
        setInsert(ok ? insertIndex(items(), x, y, 'y') : null);
        return ok;
      },
      leave: () => setInsert(null),
      drop: (item, x, y) => moveRef.current(item.colIds, insertIndex(items(), x, y, 'y')),
    });
  }, [grid]);

  const toggleGroup = (id: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <>
      <div className="hx-tp-head">
        <button type="button" role="switch" aria-checked={pivotMode} className="hx-switch" onClick={() => grid.setPivotMode(!pivotMode)}>
          <span>{tr('Pivot mode')}</span>
          <i aria-hidden />
        </button>
        <PanelSearch value={query} onChange={setQuery} placeholder={tr('Search columns…')} />
      </div>
      {pivotMode && <PivotTools grid={grid} />}
      <ChartPanel grid={grid} />
      <div className="hx-tp-bar">
        <label className="hx-tp-all">
          <TriCheck state={checkState(shownLeaves)} label="Select all columns" onToggle={() => toggleCols(shownLeaves)} />
          <span>{tr(q ? 'Select results' : 'Select all')}</span>
        </label>
        {groups.length > 0 && (
          <span className="hx-tp-actions">
            <button type="button" className="hx-icon-btn" aria-label="Expand all" title="Expand all" onClick={() => setCollapsed(new Set())}>
              {PanelIcons.expandAll()}
            </button>
            <button type="button" className="hx-icon-btn" aria-label="Collapse all" title="Collapse all" onClick={() => setCollapsed(new Set(groups))}>
              {PanelIcons.collapseAll()}
            </button>
          </span>
        )}
      </div>
      <div ref={listRef} className="hx-tp-list" role="group" aria-label="Columns" data-insert-end={(insert != null && insert === rows.length) || undefined}>
        {rows.map((r, i) => {
          const group = r.node.kind === 'group';
          const ids = r.leaves.map((c) => c.id);
          const state = checkState(r.leaves);
          const expanded = !!q || !collapsed.has(r.node.id);
          return (
            <div
              key={r.node.kind + r.node.id}
              className="hx-tp-row hx-tp-col"
              data-col-id={group ? undefined : r.node.id}
              data-hidden={state === 'off' || undefined}
              data-insert={insert === i || undefined}
              style={{ paddingInlineStart: 8 + r.depth * 18 }}
              onPointerDown={(e) => {
                if ((e.target as HTMLElement).closest('button, input')) return;
                beginColumnDrag(e, { grid, colIds: ids, label: r.label, source: 'list' });
              }}
              onKeyDown={(e) => {
                if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
                e.preventDefault();
                if (e.key === 'ArrowUp') {
                  let prev = i - 1;
                  while (prev >= 0 && rows[prev].depth > r.depth) prev--;
                  if (prev >= 0) moveTo(ids, prev);
                } else {
                  const next = skipRow(i);
                  if (next < rows.length) moveTo(ids, skipRow(next));
                }
              }}
            >
              <span className="hx-tp-grip">{PanelIcons.grip()}</span>
              {group && (
                <button
                  type="button"
                  className="hx-tp-chevron"
                  data-open={expanded || undefined}
                  aria-expanded={expanded}
                  aria-label={`${expanded ? 'Collapse' : 'Expand'} ${r.label}`}
                  onClick={() => toggleGroup(r.node.id)}
                >
                  {PanelIcons.chevron()}
                </button>
              )}
              <label className="hx-tp-check">
                <TriCheck state={state} label={r.label} onToggle={() => toggleCols(r.leaves)} />
                <span className="hx-tp-label" title={r.label}>
                  {r.label}
                </span>
              </label>
            </div>
          );
        })}
        {rows.length === 0 && <div className="hx-tp-empty">{tr('No matching columns')}</div>}
      </div>
      <div className="hx-tp-zones">
        <ColumnDropZone grid={grid} zone="rowGroup" variant="stack" title="Row groups" icon={PanelIcons.rowGroups()} placeholder="Drag columns here to group" />
        <ColumnDropZone grid={grid} zone="values" variant="stack" title="Values" icon={PanelIcons.values()} placeholder="Drag columns here to aggregate" />
        {pivotMode && (
          <ColumnDropZone grid={grid} zone="pivot" variant="stack" title="Column labels" icon={PanelIcons.pivot()} placeholder="Drag columns here to pivot" />
        )}
      </div>
    </>
  );
}

/** Show, hide, reorder, group, aggregate and pivot columns. */
export const ColumnsToolPanel = memo(ColumnsToolPanelImpl) as typeof ColumnsToolPanelImpl;
