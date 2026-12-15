import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Grid,
  MAX_SCROLL_HEIGHT,
  columnRange,
  rowRange,
  scrollScale,
  type CellPosition,
  type GridSnapshot,
  type RowId,
} from '@helixgrid/core';
import { Header } from './Header';
import { Row } from './Row';
import { useElementSize, useGridState } from './hooks';
import type { Density, HelixColumn, HelixGridProps } from './types';

const DENSITY: Record<Density, number> = { compact: 30, normal: 36, comfortable: 44 };
export const SELECT_COL_ID = '__hx_select';

function Checkbox({ checked, indeterminate, onChange, label }: { checked: boolean; indeterminate?: boolean; onChange: (e: React.MouseEvent) => void; label: string }) {
  return (
    <span
      role="checkbox"
      aria-checked={indeterminate ? 'mixed' : checked}
      aria-label={label}
      className="hx-checkbox"
      data-state={indeterminate ? 'mixed' : checked ? 'on' : 'off'}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        onChange(e);
      }}
    >
      <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden>
        {indeterminate ? (
          <path d="M2.5 6h7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        ) : (
          <path d="M2.5 6.2 5 8.6l4.5-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        )}
      </svg>
    </span>
  );
}

function selectionColumn<T>(): HelixColumn<T> {
  return {
    id: SELECT_COL_ID,
    header: '',
    width: 44,
    minWidth: 44,
    maxWidth: 44,
    pinned: 'left',
    sortable: false,
    resizable: false,
    filterable: false,
    align: 'center',
    valueGetter: () => null,
    headerCell: ({ grid }) => {
      const state = grid.getSelectAllState();
      return (
        <Checkbox
          label="Select all rows"
          checked={state === 'all'}
          indeterminate={state === 'some'}
          onChange={() => (state === 'all' ? grid.clearRowSelection() : grid.selectAll())}
        />
      );
    },
    cell: ({ grid, rowId }) => (
      <Checkbox label="Select row" checked={grid.isRowSelected(rowId)} onChange={(e) => grid.selectRow(rowId, e.shiftKey ? 'range' : 'toggle')} />
    ),
  };
}

export function HelixGrid<T>(props: HelixGridProps<T>) {
  const {
    data,
    columns,
    getRowId,
    density = 'normal',
    theme = 'light',
    checkboxSelection = false,
    rowSelection = checkboxSelection ? 'multiple' : false,
    overscan = 8,
    striped = false,
  } = props;
  const rowHeight = props.rowHeight ?? DENSITY[density];
  const headerHeight = props.headerHeight ?? Math.max(rowHeight + 4, 36);

  const allColumns = useMemo(() => (checkboxSelection ? [selectionColumn<T>(), ...columns] : columns), [columns, checkboxSelection]);

  const [grid] = useState(
    () =>
      new Grid<T>({
        data,
        columns: allColumns,
        getRowId,
        rowHeight,
        headerHeight,
        initialState: {
          ...props.initialState,
          ...(props.quickFilter != null ? { quickFilter: props.quickFilter } : null),
          ...(props.groupBy ? { groupBy: props.groupBy } : null),
        },
        defaultColumn: props.defaultColumn,
      }),
  );
  grid.rowHeight = rowHeight;
  grid.headerHeight = headerHeight;
  grid.setGetRowId(getRowId);
  grid.callbacks.onCellValueChange = props.onCellValueChange;
  grid.callbacks.onStateChange = props.onStateChange;
  useImperativeHandle(props.gridRef, () => grid, [grid]);

  // Sync props → engine before paint.
  useLayoutEffect(() => grid.setData(data), [grid, data]);
  useLayoutEffect(() => grid.setColumns(allColumns), [grid, allColumns]);
  useLayoutEffect(() => {
    if (props.quickFilter != null) grid.setQuickFilter(props.quickFilter);
  }, [grid, props.quickFilter]);
  useLayoutEffect(() => {
    if (props.groupBy) grid.setGroupBy(props.groupBy);
  }, [grid, props.groupBy]);

  const onSelectionChange = props.onSelectionChange;
  useEffect(() => {
    if (!onSelectionChange) return;
    let prev = grid.state.selectedRows;
    return grid.store.subscribe(() => {
      const next = grid.state.selectedRows;
      if (next !== prev) {
        prev = next;
        onSelectionChange([...next]);
      }
    });
  }, [grid, onSelectionChange]);

  const s: GridSnapshot<T> = useGridState(grid, (x) => x);

  const viewportRef = useRef<HTMLDivElement>(null);
  const rowsRef = useRef<HTMLDivElement>(null);
  const size = useElementSize(viewportRef);
  const layout = grid.getLayout(size.width);
  const model = grid.getRowModel();
  const rowCount = model.count;

  const bodyViewport = Math.max(0, size.height - headerHeight);
  const totalHeight = rowCount * rowHeight;
  const scale = scrollScale(totalHeight, bodyViewport);
  const domHeight = scale === 1 ? totalHeight : MAX_SCROLL_HEIGHT;

  /* ---------------- virtualization ---------------- */

  const scrollRef = useRef({ top: 0, left: 0 });
  const computeRanges = useCallback(() => {
    const { top, left } = scrollRef.current;
    const realTop = top * scale;
    const rr = rowRange(realTop, bodyViewport, rowHeight, rowCount, overscan);
    const cr = columnRange(layout.center, left, size.width - layout.leftWidth - layout.rightWidth, 2);
    return { rs: rr.start, re: rr.end, cs: cr.start, ce: cr.end };
  }, [scale, bodyViewport, rowHeight, rowCount, overscan, layout, size.width]);

  const [ranges, setRanges] = useState(computeRanges);
  const applyRanges = useCallback(() => {
    const next = computeRanges();
    setRanges((r) => (r.rs === next.rs && r.re === next.re && r.cs === next.cs && r.ce === next.ce ? r : next));
    const el = rowsRef.current;
    if (el) el.style.transform = scale === 1 ? '' : `translateY(${scrollRef.current.top * (1 - scale)}px)`;
  }, [computeRanges, scale]);

  useLayoutEffect(applyRanges, [applyRanges]);

  const onScroll = useCallback(
    (e: React.UIEvent<HTMLDivElement>) => {
      const el = e.currentTarget;
      scrollRef.current = { top: el.scrollTop, left: el.scrollLeft };
      el.toggleAttribute('data-scrolled-x', el.scrollLeft > 0);
      el.toggleAttribute('data-scroll-end-x', el.scrollLeft + el.clientWidth >= el.scrollWidth - 1);
      applyRanges();
    },
    [applyRanges],
  );

  /* ---------------- focus & keyboard ---------------- */

  const focusViewport = () => viewportRef.current?.focus({ preventScroll: true });

  const scrollCellIntoView = useCallback(
    (pos: CellPosition) => {
      const el = viewportRef.current;
      if (!el) return;
      const realTop = el.scrollTop * scale;
      const y = pos.row * rowHeight;
      let nextReal = realTop;
      if (y < realTop) nextReal = y;
      else if (y + rowHeight > realTop + bodyViewport) nextReal = y + rowHeight - bodyViewport;
      if (nextReal !== realTop) el.scrollTop = nextReal / scale;

      const lc = layout.left.length;
      const ci = pos.col - lc;
      if (ci >= 0 && ci < layout.center.length) {
        const slot = layout.center[ci];
        const visW = size.width - layout.leftWidth - layout.rightWidth;
        if (slot.left < el.scrollLeft) el.scrollLeft = slot.left;
        else if (slot.left + slot.width > el.scrollLeft + visW) el.scrollLeft = slot.left + slot.width - visW;
      }
    },
    [scale, rowHeight, bodyViewport, layout, size.width],
  );

  const lastFocus = useRef<CellPosition | null>(null);
  useLayoutEffect(() => {
    const target = s.selection?.end ?? s.focusedCell;
    if (target && (target.row !== lastFocus.current?.row || target.col !== lastFocus.current?.col)) {
      scrollCellIntoView(target);
    }
    lastFocus.current = target;
  }, [s.focusedCell, s.selection, scrollCellIntoView]);

  const [editInitial, setEditInitial] = useState<string | null>(null);
  const wasEditing = useRef(false);
  useEffect(() => {
    if (wasEditing.current && !s.editing) focusViewport();
    wasEditing.current = !!s.editing;
  }, [s.editing]);

  const startEdit = (pos: CellPosition, initial: string | null) => {
    setEditInitial(initial);
    grid.startEditing(pos, size.width);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (s.editing) return;
    const mod = e.metaKey || e.ctrlKey;
    const focus = s.focusedCell;
    const pageRows = Math.max(1, Math.floor(bodyViewport / rowHeight) - 1);
    const lastRow = rowCount - 1;
    const lastCol = layout.ordered.length - 1;
    const move = (dr: number, dc: number) => {
      e.preventDefault();
      grid.moveFocus(dr, dc, e.shiftKey, size.width);
    };
    switch (e.key) {
      case 'ArrowDown':
        return move(mod ? lastRow : 1, 0);
      case 'ArrowUp':
        return move(mod ? -lastRow : -1, 0);
      case 'ArrowRight':
        return move(0, mod ? lastCol : 1);
      case 'ArrowLeft':
        return move(0, mod ? -lastCol : -1);
      case 'PageDown':
        return move(pageRows, 0);
      case 'PageUp':
        return move(-pageRows, 0);
      case 'Home':
        return move(mod ? -lastRow : 0, -lastCol);
      case 'End':
        return move(mod ? lastRow : 0, lastCol);
      case 'Tab': {
        if (!focus) return;
        const atEnd = e.shiftKey ? focus.col === 0 && focus.row === 0 : focus.col === lastCol && focus.row === lastRow;
        if (atEnd) return; // let focus leave the grid
        e.preventDefault();
        const wrapNext = !e.shiftKey && focus.col === lastCol;
        const wrapPrev = e.shiftKey && focus.col === 0;
        if (wrapNext) grid.setFocusedCell({ row: focus.row + 1, col: 0 });
        else if (wrapPrev) grid.setFocusedCell({ row: focus.row - 1, col: lastCol });
        else grid.moveFocus(0, e.shiftKey ? -1 : 1, false, size.width);
        return;
      }
      case 'Escape':
        if (focus) grid.setFocusedCell(focus);
        return;
    }
    if (!focus) {
      if (e.key.startsWith('Arrow')) grid.setFocusedCell({ row: 0, col: 0 });
      return;
    }
    const row = model.get(focus.row);
    if (mod && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      grid.setFocusedCell({ row: 0, col: 0 });
      grid.setFocusedCell({ row: lastRow, col: lastCol }, true);
      grid.store.set({ focusedCell: focus });
      return;
    }
    if (mod && e.key.toLowerCase() === 'c') {
      e.preventDefault();
      const text = grid.getSelectionText(size.width);
      void navigator.clipboard?.writeText(text).catch(() => {});
      flash(viewportRef.current);
      return;
    }
    if (e.key === ' ' && rowSelection && row?.kind === 'data') {
      e.preventDefault();
      grid.selectRow(row.id, rowSelection === 'single' ? 'single' : e.shiftKey ? 'range' : 'toggle');
      return;
    }
    if (e.key === 'Enter' || e.key === 'F2') {
      e.preventDefault();
      if (row?.kind === 'group') grid.toggleGroup(row.id);
      else startEdit(focus, null);
      return;
    }
    if ((e.key === 'Backspace' || e.key === 'Delete') && row?.kind === 'data') {
      const col = layout.ordered[focus.col];
      if (col && grid.isEditable(row, col)) {
        e.preventDefault();
        startEdit(focus, '');
      }
      return;
    }
    if (e.key.length === 1 && !mod && !e.altKey && row?.kind === 'data') {
      const col = layout.ordered[focus.col];
      if (col && grid.isEditable(row, col)) {
        e.preventDefault();
        startEdit(focus, e.key);
      }
    }
  };

  /* ---------------- pointer: focus, range drag, row click ---------------- */

  const cellFromEvent = (e: { target: EventTarget | null }): CellPosition | null => {
    const t = e.target as HTMLElement;
    const cell = t.closest?.<HTMLElement>('[data-col]');
    const rowEl = t.closest?.<HTMLElement>('[data-row]');
    if (!cell || !rowEl) return null;
    return { row: Number(rowEl.dataset.row), col: Number(cell.dataset.col) };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const pos = cellFromEvent(e);
    if (!pos) return;
    if (s.editing) grid.stopEditing();
    focusViewport();
    grid.setFocusedCell(pos, e.shiftKey);
    const viewport = viewportRef.current!;
    const move = (ev: PointerEvent) => {
      const el = document.elementFromPoint(ev.clientX, ev.clientY);
      const p = el && viewport.contains(el) ? cellFromEvent({ target: el }) : null;
      if (p) {
        const sel = grid.state.selection;
        if (!sel || sel.end.row !== p.row || sel.end.col !== p.col) grid.store.set({ selection: { start: sel?.start ?? pos, end: p } });
      }
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const onClick = (e: React.MouseEvent) => {
    const pos = cellFromEvent(e);
    if (!pos) return;
    const row = model.get(pos.row);
    if (row?.kind !== 'data') return;
    if (rowSelection && !checkboxSelection) {
      grid.selectRow(row.id, rowSelection === 'single' ? 'single' : e.shiftKey ? 'range' : e.metaKey || e.ctrlKey ? 'toggle' : 'single');
    }
    props.onRowClick?.(row.data, e);
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    const pos = cellFromEvent(e);
    if (!pos) return;
    const row = model.get(pos.row);
    if (row?.kind === 'data') {
      props.onRowDoubleClick?.(row.data, e);
      startEdit(pos, null);
    }
  };

  const onCommit = useCallback(
    (text: string) => {
      const pos = grid.state.editing;
      if (pos) grid.commitEdit(pos, text, size.width);
    },
    [grid, size.width],
  );
  const onCancel = useCallback(() => grid.stopEditing(), [grid]);

  /* ---------------- render ---------------- */

  const sel = s.selection;
  const nr = sel
    ? {
        r0: Math.min(sel.start.row, sel.end.row),
        r1: Math.max(sel.start.row, sel.end.row),
        c0: Math.min(sel.start.col, sel.end.col),
        c1: Math.max(sel.start.col, sel.end.col),
      }
    : null;
  const multiCell = nr && (nr.r0 !== nr.r1 || nr.c0 !== nr.c1);

  const rows: ReactNode[] = [];
  const { rs, re, cs, ce } = ranges;
  for (let i = rs; i < Math.min(re, rowCount); i++) {
    const row = model.get(i)!;
    const inRange = multiCell && i >= nr!.r0 && i <= nr!.r1;
    const editing = s.editing && s.editing.row === i ? s.editing.col : -1;
    rows.push(
      <Row
        key={row.kind === 'group' ? 'g' + row.id : 'r' + String(row.id)}
        grid={grid}
        row={row}
        index={i}
        top={i * rowHeight}
        height={rowHeight}
        layout={layout}
        colStart={cs}
        colEnd={ce}
        selected={row.kind === 'data' && s.selectedRows.has(row.id as RowId)}
        focusCol={s.focusedCell && s.focusedCell.row === i ? s.focusedCell.col : -1}
        rangeStart={inRange ? nr!.c0 : -1}
        rangeEnd={inRange ? nr!.c1 : -1}
        editingCol={editing}
        editInitial={editing >= 0 ? editInitial : null}
        onCommit={onCommit}
        onCancel={onCancel}
        odd={striped && i % 2 === 1}
        className={row.kind === 'data' ? props.rowClassName?.(row.data, i) : undefined}
        groupRowRenderer={props.groupRowRenderer as never}
      />,
    );
  }

  const themeAttr = theme === 'auto' ? undefined : theme;
  let rootCls = 'hx-root';
  if (props.className) rootCls += ' ' + props.className;

  return (
    <div className={rootCls} data-theme={themeAttr} data-density={density} style={props.style}>
      <div
        ref={viewportRef}
        className="hx-viewport"
        role="grid"
        aria-label={props['aria-label']}
        aria-rowcount={rowCount + 1}
        aria-colcount={layout.ordered.length}
        aria-multiselectable={rowSelection === 'multiple' || undefined}
        tabIndex={0}
        onScroll={onScroll}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onClick={onClick}
        onDoubleClick={onDoubleClick}
        onFocus={(e) => {
          if (e.target === e.currentTarget && !s.focusedCell && rowCount > 0) grid.setFocusedCell({ row: 0, col: 0 });
        }}
        style={{ ['--hx-row-height' as string]: `${rowHeight}px`, ['--hx-header-height' as string]: `${headerHeight}px` }}
      >
        <Header
          grid={grid}
          layout={layout}
          colStart={cs}
          colEnd={ce}
          height={headerHeight}
          sort={s.sort}
          filters={s.filters}
          selectionVersion={s.selectedRows}
        />
        <div className="hx-body" style={{ height: domHeight, width: layout.totalWidth }}>
          <div ref={rowsRef} className="hx-rows">
            {rows}
          </div>
        </div>
        {rowCount === 0 && size.height > 0 && (
          <div className="hx-empty" style={{ top: headerHeight }}>
            {props.emptyState ?? (
              <>
                <EmptyIcon />
                <span>No rows to show</span>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function EmptyIcon() {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
      <rect x="3" y="4" width="18" height="16" rx="2.5" />
      <path d="M3 9h18M9 9v11" />
    </svg>
  );
}

function flash(el: HTMLElement | null) {
  if (!el) return;
  el.classList.remove('hx-copied');
  void el.offsetWidth;
  el.classList.add('hx-copied');
  setTimeout(() => el.classList.remove('hx-copied'), 450);
}
