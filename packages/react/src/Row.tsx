import { memo, useEffect, useRef, type ReactNode } from 'react';
import type { Column, ColumnLayout, ColumnSlot, DisplayRow, Grid } from '@helixgrid/core';
import type { HelixColumn } from './types';

export interface RowProps<T> {
  grid: Grid<T>;
  row: DisplayRow<T>;
  index: number;
  top: number;
  height: number;
  layout: ColumnLayout<T>;
  colStart: number;
  colEnd: number;
  selected: boolean;
  /** Ordered column index of the focused cell in this row, or -1. */
  focusCol: number;
  /** Selected column span in this row, or -1/-1. */
  rangeStart: number;
  rangeEnd: number;
  editingCol: number;
  className?: string;
  odd: boolean;
  groupRowRenderer?: (row: Extract<DisplayRow<T>, { kind: 'group' }>) => ReactNode;
  onCommit: (text: string) => void;
  onCancel: () => void;
  editInitial: string | null;
}

const INDENT = 18;

function Chevron({ open }: { open: boolean }) {
  return (
    <svg className="hx-chevron" data-open={open || undefined} width="12" height="12" viewBox="0 0 12 12" aria-hidden>
      <path d="M4.5 2.5 8 6l-3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function RowImpl<T>(p: RowProps<T>) {
  const { row, layout, grid } = p;
  const leftCount = layout.left.length;
  const centerCount = layout.center.length;

  const renderCell = (slot: ColumnSlot<T>, ordIndex: number) => {
    const column = slot.column as Column<T>;
    const def = column.def as HelixColumn<T>;
    const focused = ordIndex === p.focusCol;
    const inRange = ordIndex >= p.rangeStart && ordIndex <= p.rangeEnd;
    const editing = ordIndex === p.editingCol;
    let content: ReactNode;
    let cls = 'hx-cell';
    if (column.align !== 'left') cls += column.align === 'right' ? ' hx-right' : ' hx-centered';
    if (focused) cls += ' hx-focused';
    if (inRange) cls += ' hx-in-range';

    if (row.kind === 'group') {
      if (column.id in row.aggregates) {
        const v = row.aggregates[column.id];
        content = <span className="hx-agg">{column.format(v, undefined as T)}</span>;
      }
    } else {
      const value = column.getValue(row.data);
      if (editing) {
        const initial = p.editInitial ?? (value == null ? '' : String(value instanceof Date ? value.toISOString().slice(0, 10) : value));
        content = def.editor ? (
          def.editor({ value, formatted: column.format(value, row.data), row: row.data, rowId: row.id, rowIndex: p.index, column, grid, initial, commit: p.onCommit, cancel: p.onCancel })
        ) : (
          <CellEditor initial={initial} align={column.align} onCommit={p.onCommit} onCancel={p.onCancel} />
        );
        cls += ' hx-editing';
      } else {
        const formatted = column.format(value, row.data);
        content = def.cell
          ? def.cell({ value, formatted, row: row.data, rowId: row.id, rowIndex: p.index, column, grid })
          : formatted;
        const cc = def.cellClass;
        if (cc) {
          const extra = typeof cc === 'function' ? cc(value, row.data) : cc;
          if (extra) cls += ' ' + extra;
        }
      }
    }

    return (
      <div
        key={column.id}
        role="gridcell"
        className={cls}
        data-col={ordIndex}
        aria-colindex={ordIndex + 1}
        aria-selected={inRange || undefined}
        style={{ left: slot.left, width: slot.width }}
      >
        {content}
      </div>
    );
  };

  const center: ReactNode[] = [];
  for (let j = p.colStart; j < p.colEnd; j++) center.push(renderCell(layout.center[j], leftCount + j));

  let cls = row.kind === 'group' ? 'hx-row hx-group-row' : 'hx-row';
  if (p.selected) cls += ' hx-selected';
  if (p.odd) cls += ' hx-odd';
  if (p.focusCol >= 0) cls += ' hx-row-focused';
  if (p.className) cls += ' ' + p.className;

  return (
    <div
      role="row"
      className={cls}
      data-row={p.index}
      aria-rowindex={p.index + 2}
      aria-selected={p.selected || undefined}
      aria-expanded={row.kind === 'group' ? row.expanded : undefined}
      style={{ transform: `translateY(${p.top}px)`, height: p.height, width: layout.totalWidth }}
    >
      {row.kind === 'group' && (
        <div className="hx-group-label">
          <button
            type="button"
            className="hx-group-toggle"
            style={{ paddingLeft: row.depth * INDENT }}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              grid.toggleGroup(row.id);
            }}
            tabIndex={-1}
            aria-expanded={row.expanded}
          >
            <Chevron open={row.expanded} />
            {p.groupRowRenderer ? (
              p.groupRowRenderer(row)
            ) : (
              <>
                <span className="hx-group-value">{row.value == null || row.value === '' ? '(empty)' : String(row.value)}</span>
                <span className="hx-group-count">{row.count.toLocaleString()}</span>
              </>
            )}
          </button>
        </div>
      )}
      {leftCount > 0 && (
        <div className="hx-region hx-region-left" style={{ width: layout.leftWidth }}>
          {layout.left.map((s, i) => renderCell(s, i))}
        </div>
      )}
      <div className="hx-region hx-region-center" style={{ width: layout.centerWidth }}>
        {center}
      </div>
      {layout.right.length > 0 && (
        <div className="hx-region hx-region-right" style={{ width: layout.rightWidth }}>
          {layout.right.map((s, i) => renderCell(s, leftCount + centerCount + i))}
        </div>
      )}
    </div>
  );
}

function sameRow<T>(a: RowProps<T>, b: RowProps<T>): boolean {
  const ra = a.row;
  const rb = b.row;
  const sameData =
    ra.kind === 'data' && rb.kind === 'data' ? ra.data === rb.data && ra.id === rb.id && ra.depth === rb.depth : ra === rb;
  return (
    sameData &&
    a.index === b.index &&
    a.top === b.top &&
    a.height === b.height &&
    a.layout === b.layout &&
    a.colStart === b.colStart &&
    a.colEnd === b.colEnd &&
    a.selected === b.selected &&
    a.focusCol === b.focusCol &&
    a.rangeStart === b.rangeStart &&
    a.rangeEnd === b.rangeEnd &&
    a.editingCol === b.editingCol &&
    a.className === b.className &&
    a.odd === b.odd &&
    a.groupRowRenderer === b.groupRowRenderer &&
    (a.editingCol < 0 || (a.onCommit === b.onCommit && a.editInitial === b.editInitial))
  );
}

export const Row = memo(RowImpl, sameRow) as typeof RowImpl;

function CellEditor(props: { initial: string; align: string; onCommit: (t: string) => void; onCancel: () => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    const len = el.value.length;
    el.setSelectionRange(len, len);
  }, []);
  const finish = (commit: boolean) => {
    if (done.current) return;
    done.current = true;
    if (commit) props.onCommit(ref.current?.value ?? '');
    else props.onCancel();
  };
  return (
    <input
      ref={ref}
      className="hx-editor"
      defaultValue={props.initial}
      style={{ textAlign: props.align as 'left' }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter' || e.key === 'Tab') {
          e.preventDefault();
          finish(true);
          // Let the grid handle navigation after commit.
          e.currentTarget.closest<HTMLElement>('.hx-viewport')?.dispatchEvent(
            new KeyboardEvent('keydown', { key: e.key === 'Enter' ? 'ArrowDown' : 'Tab', shiftKey: e.shiftKey, bubbles: true }),
          );
        } else if (e.key === 'Escape') {
          e.preventDefault();
          finish(false);
        }
      }}
      onBlur={() => finish(true)}
      onPointerDown={(e) => e.stopPropagation()}
    />
  );
}
