import { memo, useLayoutEffect, useRef, type ReactNode } from 'react';
import { TREE_COL_ID, type CellPosition, type Column, type DisplayRow, type Grid, type RowId } from '@helixgrid/core';
import { startRowDrag } from './rowDrag';
import type { HelixColumn } from './types';

/* ---------------- gutter columns: row numbers and drag handles ---------------- */

export const ROW_NUMBER_COL_ID = '__hx_rownum';
export const ROW_DRAG_COL_ID = '__hx_drag';

const gutter = (id: string, width: number): HelixColumn<any> => ({
  id,
  header: '',
  width,
  minWidth: width,
  maxWidth: width,
  pinned: 'left',
  sortable: false,
  resizable: false,
  filterable: false,
  editable: false,
  align: 'center',
  valueGetter: () => null,
});

/** Spreadsheet-style row numbers, wide enough for `digits` digits. */
export function rowNumberColumn<T>(digits: number): HelixColumn<T> {
  return {
    ...gutter(ROW_NUMBER_COL_ID, Math.max(40, 20 + digits * 8)),
    cellClass: 'hx-rownum',
    cell: ({ rowIndex }) => rowIndex + 1,
  };
}

export const rowDragColumn: HelixColumn<any> = {
  ...gutter(ROW_DRAG_COL_ID, 32),
  cellClass: 'hx-drag-cell',
  cell: ({ grid, rowId }) => (
    <span className="hx-drag-handle" aria-hidden onPointerDown={(e) => startRowDrag(grid, rowId, e)} onClick={(e) => e.stopPropagation()}>
      <svg viewBox="0 0 10 16" width="10" height="16" fill="currentColor">
        {[3, 8, 13].map((y) => (
          <g key={y}>
            <circle cx="2.5" cy={y} r="1.2" />
            <circle cx="7.5" cy={y} r="1.2" />
          </g>
        ))}
      </svg>
    </span>
  ),
};

/* ---------------- tree and detail toggles ---------------- */

const INDENT = 18;

function Toggle({ open, label, onToggle }: { open: boolean; label: string; onToggle: () => void }) {
  return (
    <button
      type="button"
      className="hx-row-toggle"
      tabIndex={-1}
      aria-label={label}
      aria-expanded={open}
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
    >
      <svg className="hx-chevron" data-open={open || undefined} width="12" height="12" viewBox="0 0 12 12" aria-hidden>
        <path d="M4.5 2.5 8 6l-3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );
}

/**
 * Wraps the content of a cell with what row features add to it: the rolled-up
 * value of tree parents, the tree indent and chevron, the detail chevron.
 * `detailOpen` is undefined for rows without a detail panel.
 */
export function decorateCell<T>(
  grid: Grid<T>,
  row: DisplayRow<T>,
  column: Column<T>,
  content: ReactNode,
  detailToggleCol: string | undefined,
  detailOpen: boolean | undefined,
): ReactNode {
  const tree = row.tree;
  if (tree && column.id === TREE_COL_ID) {
    content = (
      <span className="hx-tree-cell" style={{ paddingLeft: row.depth * INDENT }}>
        {tree.hasChildren ? (
          <Toggle open={tree.expanded} label={tree.expanded ? 'Collapse row' : 'Expand row'} onToggle={() => grid.toggleTreeRow(row.id)} />
        ) : (
          <span className="hx-row-toggle-space" />
        )}
        <span className="hx-cell-text" data-filler={tree.filler || undefined}>
          {tree.filler ? tree.key : content}
        </span>
        {tree.hasChildren && <span className="hx-group-count">{tree.childCount.toLocaleString()}</span>}
      </span>
    );
  } else if (tree?.aggregates && row.kind === 'data' && column.id in tree.aggregates) {
    content = <span className="hx-agg">{column.format(tree.aggregates[column.id], row.data)}</span>;
  }
  if (column.id === detailToggleCol && row.kind === 'data') {
    content = (
      <span className="hx-tree-cell">
        {detailOpen === undefined ? (
          <span className="hx-row-toggle-space" />
        ) : (
          <Toggle open={detailOpen} label={detailOpen ? 'Hide details' : 'Show details'} onToggle={() => grid.toggleDetail(row.id)} />
        )}
        <span className="hx-cell-text">{content}</span>
      </span>
    );
  }
  return content;
}

/** Row props equality for tree info (display rows are fresh objects on every read). */
export function sameTree<T>(a: DisplayRow<T>, b: DisplayRow<T>): boolean {
  const x = a.tree;
  const y = b.tree;
  if (!x || !y) return x === y;
  return x.expanded === y.expanded && x.childCount === y.childCount && x.aggregates === y.aggregates;
}

/* ---------------- keyboard ---------------- */

/**
 * Keys of row features. Returns true when the key was handled.
 *  - tree column: →/← expand, collapse, go to the parent; Enter toggles
 *  - detail column: Enter toggles the panel (when the cell is not editable)
 *  - Alt+↑/↓ moves the focused row (flat `rowDragging`)
 */
export function handleRowKey<T>(
  grid: Grid<T>,
  e: React.KeyboardEvent,
  focus: CellPosition | null,
  column: Column<T> | undefined,
  detailToggleCol: string | undefined,
  rowDragging: boolean,
): boolean {
  if (!focus || !column || e.metaKey || e.ctrlKey || e.shiftKey) return false;
  const model = grid.getRowModel();
  const row = model.get(focus.row);
  if (!row) return false;
  if (e.altKey) {
    const d = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
    const target = d && rowDragging && !grid.isTreeData() ? model.get(focus.row + d) : undefined;
    if (!target || !grid.moveRow(row.id, target.id, d < 0 ? 'before' : 'after')) return false;
    grid.setFocusedCell({ row: focus.row + d, col: focus.col });
    return true;
  }
  if (column.id === TREE_COL_ID && row.tree) {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') return grid.treeArrow(focus.row, e.key === 'ArrowRight' ? 'right' : 'left');
    if (e.key === 'Enter' && row.tree.hasChildren && !grid.isEditable(row, column)) {
      grid.toggleTreeRow(row.id);
      return true;
    }
  }
  if (e.key === 'Enter' && column.id === detailToggleCol && grid.isMasterRow(row) && !grid.isEditable(row, column)) {
    grid.toggleDetail(row.id);
    return true;
  }
  return false;
}

/* ---------------- detail panel ---------------- */

export interface DetailContext<T> {
  row: T;
  rowId: RowId;
  grid: Grid<T>;
}

interface DetailRowProps<T> {
  grid: Grid<T>;
  data: T;
  rowId: RowId;
  index: number;
  top: number;
  height: number;
  /** Width of the scrolled content, and of the visible part the panel fills. */
  width: number;
  viewportWidth: number;
  /** Report the content height to the grid instead of scrolling inside a fixed height. */
  auto: boolean;
  renderer: (ctx: DetailContext<T>) => ReactNode;
}

/** Events inside a panel (inputs, a nested grid) must not drive the outer grid. */
const stop = (e: React.SyntheticEvent) => e.stopPropagation();

function DetailRowImpl<T>(p: DetailRowProps<T>) {
  const { grid, rowId, auto } = p;
  const contentRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = contentRef.current;
    if (!auto || !el) return;
    const measure = () => {
      if (el.offsetHeight > 0) grid.setDetailHeight(rowId, el.offsetHeight);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [grid, rowId, auto]);
  return (
    <div
      role="row"
      className="hx-detail-row"
      data-detail={p.index}
      style={{ transform: `translateY(${p.top}px)`, height: p.height, width: Math.max(p.width, p.viewportWidth) }}
      onPointerDown={stop}
      onClick={stop}
      onDoubleClick={stop}
      onKeyDown={stop}
      onPaste={stop}
    >
      <div role="gridcell" className="hx-detail" data-auto={auto || undefined} style={{ width: p.viewportWidth }}>
        <div ref={contentRef} className="hx-detail-content">
          {p.renderer({ row: p.data, rowId, grid })}
        </div>
      </div>
    </div>
  );
}

export const DetailRow = memo(DetailRowImpl) as typeof DetailRowImpl;
