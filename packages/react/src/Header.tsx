import { memo, useRef, type ReactNode } from 'react';
import type { Column, ColumnLayout, ColumnSlot, Grid, SortItem } from '@helixgrid/core';
import type { HelixColumn } from './types';

export interface HeaderProps<T> {
  grid: Grid<T>;
  layout: ColumnLayout<T>;
  colStart: number;
  colEnd: number;
  height: number;
  sort: SortItem[];
  filters: Record<string, unknown>;
  /** Changes whenever selection changes, to refresh the select-all box. */
  selectionVersion: unknown;
}

function SortIcon({ dir }: { dir: 'asc' | 'desc' | null }) {
  return (
    <svg className="hx-sort-icon" data-dir={dir ?? undefined} width="10" height="12" viewBox="0 0 10 12" aria-hidden>
      <path className="hx-sort-up" d="M5 1.5 8.5 5h-7z" />
      <path className="hx-sort-down" d="M5 10.5 1.5 7h7z" />
    </svg>
  );
}

function HeaderCell<T>({ grid, slot, ordIndex, sort, filtered }: { grid: Grid<T>; slot: ColumnSlot<T>; ordIndex: number; sort: SortItem[]; filtered: boolean }) {
  const column = slot.column as Column<T>;
  const def = column.def as HelixColumn<T>;
  const sortIdx = sort.findIndex((s) => s.colId === column.id);
  const dir = sortIdx >= 0 ? sort[sortIdx].dir : null;
  const resizing = useRef(false);

  const onResizeStart = (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startW = slot.width;
    const target = e.currentTarget as HTMLElement;
    target.setPointerCapture(e.pointerId);
    resizing.current = true;
    document.documentElement.classList.add('hx-resizing');
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      grid.setColumnWidth(column.id, startW + (column.pinned === 'right' ? -dx : dx));
    };
    const up = () => {
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', up);
      target.removeEventListener('pointercancel', up);
      document.documentElement.classList.remove('hx-resizing');
      setTimeout(() => (resizing.current = false));
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', up);
    target.addEventListener('pointercancel', up);
  };

  const onClick = (e: React.MouseEvent) => {
    if (resizing.current || !column.sortable) return;
    grid.toggleSort(column.id, e.shiftKey || e.metaKey || e.ctrlKey);
  };

  let content: ReactNode;
  if (def.headerCell) content = def.headerCell({ column, grid });
  else
    content = (
      <>
        <span className="hx-header-label" title={column.header}>
          {column.header}
        </span>
        {filtered && <span className="hx-filter-dot" aria-label="Filtered" />}
        {column.sortable && (
          <span className="hx-sort" data-active={dir ? true : undefined}>
            <SortIcon dir={dir} />
            {sort.length > 1 && sortIdx >= 0 && <span className="hx-sort-index">{sortIdx + 1}</span>}
          </span>
        )}
      </>
    );

  let cls = 'hx-header-cell';
  if (column.sortable) cls += ' hx-sortable';
  if (dir) cls += ' hx-sorted';
  if (column.align === 'right') cls += ' hx-right';
  else if (column.align === 'center') cls += ' hx-centered';

  return (
    <div
      role="columnheader"
      className={cls}
      data-col={ordIndex}
      data-col-id={column.id}
      aria-colindex={ordIndex + 1}
      aria-sort={dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : undefined}
      style={{ left: slot.left, width: slot.width }}
      onClick={onClick}
    >
      {content}
      {column.resizable && (
        <div
          className="hx-resize-handle"
          onPointerDown={onResizeStart}
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={(e) => {
            e.stopPropagation();
            autoSize(grid, column);
          }}
        />
      )}
    </div>
  );
}

let measureCtx: CanvasRenderingContext2D | null = null;

/** Fits a column to its content by measuring a sample of rows with canvas. */
export function autoSize<T>(grid: Grid<T>, column: Column<T>, root?: HTMLElement | null) {
  if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
  if (!measureCtx) return;
  const sample = root ?? document.querySelector('.hx-root');
  const font = sample ? getComputedStyle(sample).font : '13px system-ui';
  measureCtx.font = font || '13px system-ui';
  let max = measureCtx.measureText(column.header).width + 48;
  const model = grid.getRowModel();
  const n = Math.min(model.count, 2000);
  for (let i = 0; i < n; i++) {
    const r = model.get(i);
    if (r?.kind !== 'data') continue;
    const w = measureCtx.measureText(column.format(column.getValue(r.data), r.data)).width + 28;
    if (w > max) max = w;
  }
  grid.setColumnWidth(column.id, Math.ceil(max));
}

function HeaderImpl<T>(p: HeaderProps<T>) {
  const { layout } = p;
  const leftCount = layout.left.length;
  const centerCount = layout.center.length;
  const cell = (slot: ColumnSlot<T>, i: number) => (
    <HeaderCell key={slot.column.id} grid={p.grid} slot={slot} ordIndex={i} sort={p.sort} filtered={slot.column.id in p.filters} />
  );
  const center: ReactNode[] = [];
  for (let j = p.colStart; j < p.colEnd; j++) center.push(cell(layout.center[j], leftCount + j));
  return (
    <div className="hx-header" role="row" aria-rowindex={1} style={{ height: p.height, width: layout.totalWidth }}>
      {leftCount > 0 && (
        <div className="hx-region hx-region-left" style={{ width: layout.leftWidth }}>
          {layout.left.map((s, i) => cell(s, i))}
        </div>
      )}
      <div className="hx-region hx-region-center" style={{ width: layout.centerWidth }}>
        {center}
      </div>
      {layout.right.length > 0 && (
        <div className="hx-region hx-region-right" style={{ width: layout.rightWidth }}>
          {layout.right.map((s, i) => cell(s, leftCount + centerCount + i))}
        </div>
      )}
    </div>
  );
}

export const Header = memo(HeaderImpl) as typeof HeaderImpl;
