import { Sparkline } from './GridChart';
import { memo, type ReactNode } from 'react';
import type { CellRange, SpanRow, Column, ColumnLayout, ColumnSlot, DisplayRow, Grid } from '@helixgrid/core';
import { BoolCell, BuiltinEditor, RowEditField, type RowEditApi } from './editors';
import { decorateCell, sameTree } from './rowFeatures';
import type { EditNav, HelixColumn } from './types';

export interface RowProps<T> {
  grid: Grid<T>;
  gridId: string;
  hierarchical: boolean;
  row: DisplayRow<T>;
  index: number;
  top: number;
  height: number;
  layout: ColumnLayout<T>;
  colStart: number;
  colEnd: number;
  selected: boolean;
  groupSelection?: 'descendants' | 'filteredDescendants';
  /** Ordered column index of the focused cell in this row, or -1. */
  focusCol: number;
  offset?: number;
  extraRanges?: CellRange[];
  spans?: SpanRow;
  formulaData?: readonly T[];
  fillCol?: number;
  /** Selected column span in this row, or -1/-1. */
  rangeStart: number;
  rangeEnd: number;
  editingCol: number;
  /** Column ids waiting for an asynchronous validator. */
  pending?: readonly string[];
  /** Set while this row is edited with `editType: 'fullRow'`. */
  rowEdit?: RowEditApi;
  className?: string;
  odd: boolean;
  groupRowRenderer?: (row: Extract<DisplayRow<T>, { kind: 'group' }>) => ReactNode;
  onCommit: (text: string, nav?: EditNav) => void;
  onCancel: () => void;
  editInitial: string | null;
  /** Master/detail: the column with the chevron, and whether the panel is open (undefined: no panel). */
  detailToggleCol?: string;
  detailOpen?: boolean;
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
  const groupState = p.groupSelection && row.kind === 'group' && !row.total && !grid.remoteData
    ? grid.getGroupSelectionState(row.id,p.groupSelection) : undefined;
  const leftCount = layout.left.length;
  const centerCount = layout.center.length;

  const labelColumn = row.kind === 'group' ? grid.groupLabelColumn(row.depth) : null;
  const groupControl = row.kind === 'group' && !row.total && !row.tree && row.colId !== '__hx_pivot_label' && (
        <div className={labelColumn ? 'hx-inline-group' : 'hx-group-label'}>
          {groupState && <input type="checkbox" aria-label={`Select group ${row.value}`}
            style={{position:labelColumn ? 'static' : 'absolute',left:8,top:"50%",transform:labelColumn ? undefined : "translateY(-50%)",margin:0}} checked={groupState === "all"}
            ref={el => { if (el) el.indeterminate = groupState === 'some'; }}
            onPointerDown={e => e.stopPropagation()}
            onClick={e => e.stopPropagation()}
            onChange={e => grid.selectGroup(row.id,e.target.checked,p.groupSelection)}
          />}
          <button
            type="button"
            className="hx-group-toggle"
            style={{ paddingLeft: grid.groupDisplayType === 'multipleColumns' ? 0 : row.depth * INDENT, left: groupState ? 22 : undefined }}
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
      );

  const renderCell = (slot: ColumnSlot<T>, ordIndex: number) => {
    const column = slot.column as Column<T>;
    const def = column.def as HelixColumn<T>;
    const focused = ordIndex === p.focusCol;
    const span=p.spans?.get(ordIndex);
    if (span===null) return null;
    const inRange = (ordIndex >= p.rangeStart && ordIndex <= p.rangeEnd) || p.extraRanges?.some(r =>
      p.index>=r.start.row && p.index<=r.end.row && ordIndex>=r.start.col && ordIndex<=r.end.col);
    const editing = ordIndex === p.editingCol && !p.rowEdit;
    const rowField = !!p.rowEdit && row.kind === 'data' && grid.isEditable(row, column);
    let content: ReactNode;
    let tip: string | undefined;
    let cls = 'hx-cell';
    if (column.align !== 'left') cls += column.align === 'right' ? ' hx-right' : ' hx-centered';
    if (focused) cls += ' hx-focused';
    if (inRange) cls += ' hx-in-range';
    const pending = p.pending?.includes(column.id);
    if (pending) cls += ' hx-pending';

    if (row.kind === 'group') {
      if (column.id in row.aggregates) {
        const v = row.aggregates[column.id];
        content = <span className="hx-agg">{column.format(v, undefined as T)}</span>;
      }
      if (column.id === labelColumn) content = groupControl;
      if (row.total && (labelColumn ? column.id === labelColumn : ordIndex === 0)) content = <>{String(row.value)} {content}</>;
    } else {
      const value = column.getValue(row.data);
      if (rowField) {
        const raw = column.getRawValue ? column.getRawValue(row.data) : value;
        const api = p.rowEdit!;
        content = def.editor
          ? def.editor({ value, formatted: column.format(value, row.data), row: row.data, rowId: row.id, rowIndex: p.index, column, grid,
              initial: column.id in api.draft ? api.draft[column.id] : String(raw ?? ''),
              commit: (text) => { api.draft[column.id] = text; api.commit(); }, cancel: api.cancel })
          : <RowEditField column={column} value={value} raw={raw} api={api} autoFocus={ordIndex === api.focusCol} />;
        cls += ' hx-editing';
        if (api.errors[column.id]) cls += ' hx-invalid';
      } else if (editing) {
        const raw = column.getRawValue ? column.getRawValue(row.data) : value;
        const initial = p.editInitial ?? (raw == null ? '' : String(raw instanceof Date ? raw.toISOString().slice(0, 10) : raw));
        content = def.editor ? (
          def.editor({ value, formatted: column.format(value, row.data), row: row.data, rowId: row.id, rowIndex: p.index, column, grid, initial, commit: p.onCommit, cancel: p.onCancel })
        ) : (
          <BuiltinEditor column={column} value={value} initial={initial} typed={p.editInitial != null} onCommit={p.onCommit} onCancel={p.onCancel} />
        );
        cls += ' hx-editing';
      } else {
        const formatted = column.format(value, row.data);
        if (def.tooltip) tip = (def.tooltip === true ? formatted : def.tooltip(value, row.data)) || undefined;
        content = def.cell
          ? def.cell({ value, formatted, row: row.data, rowId: row.id, rowIndex: p.index, column, grid })
          : def.meta?.sparkline && Array.isArray(value)
            ? <Sparkline values={value} />
            : def.type === 'boolean' && !def.valueFormatter
            ? <BoolCell checked={value === true} editable={grid.isEditable(row, column)} />
            : formatted;
        const cc = def.cellClass;
        if (cc) {
          const extra = typeof cc === 'function' ? cc(value, row.data) : cc;
          if (extra) cls += ' ' + extra;
        }
      }
    }
    if (!editing && (row.tree || p.detailToggleCol === column.id)) content = decorateCell(grid, row, column, content, p.detailToggleCol, p.detailOpen);

    return (
      <div
        key={column.id}
        role="gridcell"
        id={focused ? `${p.gridId}-cell-${p.index}-${ordIndex}` : undefined}
        className={cls}
        data-col={ordIndex}
        aria-colindex={ordIndex + 1}
        aria-selected={inRange || undefined}
        aria-busy={pending || undefined}
        aria-colspan={span && span.cols>1 ? span.cols : undefined}
        aria-rowspan={span && span.rows>1 ? span.rows : undefined}
        data-hx-tip={tip}
        aria-description={tip}
        style={{ left: slot.left, width: span?.width ?? slot.width, height:span?.height }}
      >
        {content}
        {ordIndex===p.fillCol && !editing && !rowField && <span className="hx-fill" aria-hidden="true" />}
      </div>
    );
  };

  const center: ReactNode[] = [];
  for (let j = p.colStart; j < p.colEnd; j++) center.push(renderCell(layout.center[j], leftCount + j));

  let cls = row.kind === 'group' && !row.tree ? 'hx-row hx-group-row' : 'hx-row';
  if (p.spans) cls += ' hx-span-row';
  if (p.selected) cls += ' hx-selected';
  if (p.odd) cls += ' hx-odd';
  if (row.kind === 'group' && row.total) cls += ' hx-total-row';
  if (p.focusCol >= 0) cls += ' hx-row-focused';
  if (p.rowEdit) cls += ' hx-row-editing';
  if (p.className) cls += ' ' + p.className;

  return (
    <div
      role="row"
      className={cls}
      data-row={p.index}
      aria-rowindex={p.index + 2 + (p.offset ?? 0)}
      aria-selected={p.selected || undefined}
      aria-expanded={row.tree ? (row.tree.hasChildren ? row.tree.expanded : undefined) : row.kind === 'group' && !row.total && row.colId !== '__hx_pivot_label' ? row.expanded : p.detailOpen}
      aria-level={p.hierarchical ? row.depth + 1 : undefined}
      style={{ transform: `translateY(${p.top}px)`, height: p.height, width: layout.totalWidth }}
    >
      {!labelColumn && groupControl}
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
    ra.kind === 'data' && rb.kind === 'data' ? ra.data === rb.data && ra.id === rb.id && ra.depth === rb.depth && sameTree(ra, rb) : ra === rb;
  return (
    sameData &&
    a.index === b.index && a.offset === b.offset &&
    a.extraRanges === b.extraRanges && a.formulaData === b.formulaData &&
    a.spans === b.spans && a.fillCol === b.fillCol &&
    a.top === b.top &&
    a.height === b.height &&
    a.layout === b.layout &&
    a.colStart === b.colStart &&
    a.colEnd === b.colEnd &&
    a.selected === b.selected && a.groupSelection === b.groupSelection &&
    !(b.groupSelection && rb.kind === 'group') &&
    a.hierarchical === b.hierarchical &&
    a.focusCol === b.focusCol &&
    a.rangeStart === b.rangeStart &&
    a.rangeEnd === b.rangeEnd &&
    a.editingCol === b.editingCol &&
    a.pending === b.pending &&
    a.rowEdit === b.rowEdit &&
    a.className === b.className &&
    a.odd === b.odd &&
    a.groupRowRenderer === b.groupRowRenderer &&
    a.detailToggleCol === b.detailToggleCol &&
    a.detailOpen === b.detailOpen &&
    (a.editingCol < 0 || (a.onCommit === b.onCommit && a.editInitial === b.editInitial))
  );
}

export const Row = memo(RowImpl, sameRow) as typeof RowImpl;
