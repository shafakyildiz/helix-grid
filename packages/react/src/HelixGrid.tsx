import { StickyGroups } from './StickyGroups';
import { LoadingLayer, useDelayed } from './Loading';
import { Bands, FindBar, StatusBar, useChangedCells } from './Sheet';
import { TextContext } from './locale';
import { headerBands, createSpanIndex, containsCell, subtractRange } from '@helixgrid/core';
import { useId, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Grid,
  MAX_SCROLL_HEIGHT,
  TREE_COL_ID,
  columnRange,
  scrollScale,
  type CellPosition,
  type CellValueChange,
  type GridSnapshot,
  type RowId,
} from '@helixgrid/core';
import { ContextMenu } from './ContextMenu';
import { DataSourcePager } from './DataSourcePager';
import { Pagination, useTooltip } from './Pagination';
import { FloatingFilters } from './FloatingFilters';
import { Header } from './Header';
import { Row } from './Row';
import { RowGroupPanel } from './DropZones';
import { SideBar, sideBarPosition } from './SideBar';
import { editorKind } from './editors';
import { DetailRow, handleRowKey, rowDragColumn, rowNumberColumn } from './rowFeatures';
import { useElementSize, useGridState } from './hooks';
import type { Density, EditNav, HelixColumn, HelixGridProps } from './types';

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

  const { rowDragging = false, detailRenderer } = props;
  const rowNumberDigits = props.rowNumbers ? String(data.length).length : 0;
  const allColumns = useMemo(() => {
    const gutter: HelixColumn<T>[] = [];
    if (rowNumberDigits) gutter.push(rowNumberColumn<T>(rowNumberDigits));
    if (rowDragging) gutter.push(rowDragColumn);
    if (checkboxSelection) gutter.push(selectionColumn<T>());
    return gutter.length ? [...gutter, ...columns] : columns;
  }, [columns, checkboxSelection, rowNumberDigits, rowDragging]);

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
          ...(props.pagination && !props.dataSource ? { pageSize: props.paginationPageSize ?? 100 } : null),
        },
        hideGroupedColumns: props.hideGroupedColumns,
        formulaFunctions: props.formulaFunctions,
        editType: props.editType,
        defaultColumn: props.defaultColumn,
        treeData: props.treeData,
        groupSelection: props.groupSelection,
        groupDisplayType: props.groupDisplayType,
        groupTotalRow: props.groupTotalRow,
        grandTotalRow: props.grandTotalRow,
        groupDefaultExpanded: props.groupDefaultExpanded,
        isGroupOpenByDefault: props.isGroupOpenByDefault,
        autoGroupColumn: props.autoGroupColumn,
      }),
  );
  grid.remoteData = !!props.dataSource;
  grid.rowHeight = rowHeight;
  grid.headerHeight = headerHeight;
  grid.setGetRowId(getRowId);
  grid.hideGroupedColumns = !!props.hideGroupedColumns;
  grid.columnSelection = !!props.columnSelection;
  grid.formulaFunctions = props.formulaFunctions;
  grid.editType = props.editType ?? 'cell';
  grid.clipboard = props.clipboard;
  grid.callbacks.onCellValueChange = props.onCellValueChange;
  grid.callbacks.onCellValuesChange = props.onCellValuesChange;
  grid.callbacks.onStateChange = props.onStateChange;
  grid.callbacks.onRowOrderChange = props.onRowOrderChange;
  grid.callbacks.onRowMove = props.onRowMove;
  grid.getRowHeight = props.getRowHeight ?? null;
  grid.masterDetail = !!detailRenderer;
  grid.isRowMaster = props.isRowMaster ?? null;
  grid.detailHeight = props.detailHeight;
  useImperativeHandle(props.gridRef, () => grid, [grid]);

  // Sync props → engine before paint.
  useLayoutEffect(() => { if (!props.dataSource) grid.setData(data); }, [grid, data, props.dataSource]);
  useLayoutEffect(() => grid.setColumns(allColumns), [grid, allColumns]);
  useLayoutEffect(() => grid.setTreeData(props.treeData, props.autoGroupColumn), [grid, props.treeData, props.autoGroupColumn]);
  useLayoutEffect(() => {
    if (props.quickFilter != null) grid.setQuickFilter(props.quickFilter);
  }, [grid, props.quickFilter]);
  useLayoutEffect(() => {
    if (props.groupBy) grid.setGroupBy(props.groupBy);
  }, [grid, props.groupBy]);
  const paged = !!props.pagination && !props.dataSource;
  useLayoutEffect(() => grid.setPageSize(paged ? props.paginationPageSize ?? 100 : 0), [grid, paged, props.paginationPageSize]);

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

  const rootRef = useRef<HTMLDivElement>(null);
  const tooltip = useTooltip(rootRef);
  const viewportRef = useRef<HTMLDivElement>(null);
  const gridId = useId();
  const hierarchical = !!props.treeData || (s.groupBy.length > 0 && !s.pivotMode);
  // Virtualization can unmount the target without moving logical focus.
  useLayoutEffect(() => {
    const view = viewportRef.current;
    if (!view) return;
    const cell = s.focusedCell && view.querySelector<HTMLElement>('.hx-cell.hx-focused');
    if (cell) view.setAttribute('aria-activedescendant', cell.id);
    else view.removeAttribute('aria-activedescendant');
  });
  const sinkRef = useRef<HTMLTextAreaElement>(null);
  const rowsRef = useRef<HTMLDivElement>(null);
  const size = useElementSize(viewportRef);
  const layout = grid.getLayout(size.width);
  const model = grid.getRowModel();
  const rowCount = model.count;

  const bands = useMemo(()=>headerBands(layout),[layout]);
  const groups = bands.length;
  const groupHeight = groups * 28;
  const pinnedTop = props.pinnedTopRows?.length ?? 0;
  const pinnedBottom = props.pinnedBottomRows?.length ?? 0;
  const floating = props.floatingFilters ? 1 : 0;
  const floatingHeight = floating * Math.max(rowHeight, 32);
  const topHeight = groupHeight + headerHeight + floatingHeight + pinnedTop*rowHeight;
  const bodyViewport = Math.max(0, size.height - topHeight - pinnedBottom*rowHeight);
  const [finding,setFinding] = useState(false);
  useChangedCells(grid,rowsRef,layout,!!props.enableCellFlash);
  const heights = grid.getHeightIndex();
  const totalHeight = heights.total;
  const detailToggleCol = detailRenderer ? (props.masterDetailToggleColumn ?? layout.ordered.find((c) => !c.id.startsWith('__hx') || c.id === TREE_COL_ID)?.id) : undefined;
  const scale = scrollScale(totalHeight, bodyViewport);
  const domHeight = scale === 1 ? totalHeight : MAX_SCROLL_HEIGHT;

  /* ---------------- virtualization ---------------- */

  const scrollRef = useRef({ top: 0, left: 0 });
  const computeRanges = useCallback(() => {
    const { top, left } = scrollRef.current;
    const realTop = top * scale;
    const rr = heights.range(realTop, bodyViewport, overscan);
    const cr = columnRange(layout.center, left, size.width - layout.leftWidth - layout.rightWidth, 2);
    return { rs: rr.start, re: rr.end, cs: cr.start, ce: cr.end };
  }, [scale, bodyViewport, heights, overscan, layout, size.width]);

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
      const y = heights.offset(pos.row);
      const h = heights.baseHeight(pos.row);
      let nextReal = realTop;
      if (y < realTop) nextReal = y;
      else if (y + h > realTop + bodyViewport) nextReal = Math.min(y, y + h - bodyViewport);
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
    [scale, heights, bodyViewport, layout, size.width],
  );

  const lastFocus = useRef<CellPosition | null>(null);
  useLayoutEffect(() => {
    const target = s.selection?.end ?? s.focusedCell;
    if (target && (target.row !== lastFocus.current?.row || target.col !== lastFocus.current?.col)) {
      scrollCellIntoView(target);
    }
    lastFocus.current = target;
  }, [s.focusedCell, s.selection, scrollCellIntoView]);

  const [restoreScroll, setRestoreScroll] = useState<{top:number;left:number} | null>(null);
  useLayoutEffect(() => grid.bindViewport({
    read: () => ({top:viewportRef.current?.scrollTop ?? 0,left:viewportRef.current?.scrollLeft ?? 0}),
    restore: setRestoreScroll,
  }), [grid]);
  // Apply after layout and focus so the saved viewport wins over focus auto-scroll.
  useLayoutEffect(() => {
    const view = viewportRef.current;
    if (!restoreScroll || !view) return;
    view.scrollTop = restoreScroll.top;
    view.scrollLeft = restoreScroll.left;
    scrollRef.current = {top:view.scrollTop,left:view.scrollLeft};
    applyRanges();
    setRestoreScroll(null);
  }, [restoreScroll,applyRanges]);

  const [editError, setEditError] = useState('');
  const [editInitial, setEditInitial] = useState<string | null>(null);
  const wasEditing = useRef(false);
  useEffect(() => {
    if (wasEditing.current && !s.editing) {
      // Return focus to the grid unless the user moved it elsewhere (blur-commit).
      const a = document.activeElement;
      if (!a || a === document.body || rootRef.current?.contains(a)) focusViewport();
    }
    wasEditing.current = !!s.editing;
  }, [s.editing]);

  /** Data row + column at a position, with the built-in editor kind. */
  const cellAt = (pos: CellPosition) => {
    const row = grid.getRowModel().get(pos.row);
    const col = grid.getLayout(size.width).ordered[pos.col];
    if (!row || row.kind !== 'data' || !col) return null;
    const value = col.getValue(row.data);
    const custom = !!(col.def as HelixColumn<T>).editor;
    return { row, col, value, kind: custom ? null : editorKind(col.def, value), editable: grid.isEditable(row, col) };
  };

  const toggleBool = (pos: CellPosition) => {
    const c = cellAt(pos);
    if (c?.editable && c.kind === 'boolean') grid.setCellValue(pos, c.value !== true, size.width);
  };

  const startEdit = (pos: CellPosition, initial: string | null) => {
    const c = cellAt(pos);
    if (c?.kind === 'boolean') {
      if (initial == null) toggleBool(pos);
      return;
    }
    setEditError('');
    setEditInitial(initial);
    grid.startEditing(pos, size.width);
  };

  /** Briefly highlights changed cells that are rendered (after paste, undo, …). */
  const flashChanges = (changes: CellValueChange<T>[]) => {
    if (!changes.length) return;
    const keys = new Set<string>();
    for (const c of changes) keys.add(String(c.rowId) + '\u0001' + c.column.id);
    const width = size.width;
    // After React has committed the new data (controlled or not).
    requestAnimationFrame(() => {
      const host = rowsRef.current;
      if (!host) return;
      const m = grid.getRowModel();
      const cols = grid.getLayout(width).ordered;
      const hit: HTMLElement[] = [];
      for (const rowEl of host.querySelectorAll<HTMLElement>(':scope > [data-row]')) {
        const r = m.get(Number(rowEl.dataset.row));
        if (!r || r.kind !== 'data') continue;
        const prefix = String(r.id) + '\u0001';
        for (const cell of rowEl.querySelectorAll<HTMLElement>('.hx-cell[data-col]')) {
          const col = cols[Number(cell.dataset.col)];
          if (col && keys.has(prefix + col.id)) hit.push(cell);
        }
      }
      for (const el of hit) el.classList.remove('hx-flash');
      if (hit.length) void host.offsetWidth; // restart the animation
      for (const el of hit) {
        el.classList.add('hx-flash');
        el.addEventListener('animationend', () => el.classList.remove('hx-flash'), { once: true });
      }
    });
  };

  const [announcement, announce] = useState('');
  const [sourceLoading, setSourceLoading] = useState(false);
  const showLoading = useDelayed(props.loading ?? (props.dataSource != null && sourceLoading), props.loadingDelay ?? 0);
  const copySelection = () => {
    const text = grid.getSelectionText(size.width);
    void navigator.clipboard?.writeText(text).catch(() => {});
    flash(viewportRef.current);
  };

  /** Pastes from the `paste` event (no clipboard permission prompt). */
  const onPaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    if (e.target !== sinkRef.current && e.target !== viewportRef.current) return; // editors paste natively
    if (grid.state.editing) return;
    e.preventDefault();
    if (e.target === sinkRef.current) focusViewport();
    const text = e.clipboardData.getData('text/plain');
    if (text) {
      const changes = grid.pasteText(text, size.width);
      flashChanges(changes);
      announce(changes.length + ' ' + (props.localeText?.['cells pasted'] ?? 'cells pasted'));
    }
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (grid.state.editing || e.target === sinkRef.current || (e.target as HTMLElement).closest('.hx-header')) return;
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase()==='f') {
      e.preventDefault();
      setFinding(true);
      rootRef.current?.querySelector<HTMLInputElement>('.hx-find input')?.select();
      return;
    }
    const focus = s.focusedCell;
    if (handleRowKey(grid, e, focus, focus ? layout.ordered[focus.col] : undefined, detailToggleCol, rowDragging)) {
      e.preventDefault();
      return;
    }
    const page = (dir: 1 | -1) => {
      if (heights.uniform) return dir * Math.max(1, Math.floor(bodyViewport / rowHeight) - 1);
      const at = focus?.row ?? 0;
      const y = heights.offset(at) + dir * bodyViewport;
      const to = heights.indexAt(y) - (y > 0 && y < totalHeight ? dir : 0); // last fully visible row
      return dir * Math.max(1, dir * (to - at));
    };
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
        if (focus?.row === 0 && !mod && !e.shiftKey && !e.altKey) {
          const header = viewportRef.current?.querySelector<HTMLElement>(`.hx-header-cell[data-col="${focus.col}"]`);
          if (header) {
            e.preventDefault();
            header.focus({preventScroll:true});
            return;
          }
        }
        return move(mod ? -lastRow : -1, 0);
      case 'ArrowRight':
        return move(0, mod ? lastCol : 1);
      case 'ArrowLeft':
        return move(0, mod ? -lastCol : -1);
      case 'PageDown':
        return move(page(1), 0);
      case 'PageUp':
        return move(page(-1), 0);
      case 'Home':
        return move(mod ? -lastRow : 0, -lastCol);
      case 'End':
        return move(mod ? lastRow : 0, lastCol);
      case 'Tab':
        if (tabMove(grid, e.shiftKey, size.width)) e.preventDefault(); // else let focus leave the grid
        return;
      case 'Escape':
        if (focus) grid.setFocusedCell(focus);
        return;
    }
    if (mod && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === 'z' || (k === 'y' && !e.shiftKey)) {
        e.preventDefault();
        const redo = k === 'y' || e.shiftKey;
        flashChanges(redo ? grid.redo(size.width) : grid.undo(size.width));
        return;
      }
      if (k === 'v') {
        // Route the native paste into a hidden textarea: browsers (Safari in
        // particular) only fire `paste` reliably on editable targets.
        const sink = sinkRef.current;
        if (sink && focus) {
          sink.value = '';
          sink.focus({ preventScroll: true });
          setTimeout(() => {
            if (document.activeElement === sink) focusViewport();
          }, 0);
        }
        return;
      }
      if (k === 'd' && focus) {
        e.preventDefault();
        flashChanges(grid.fillDown(size.width));
        return;
      }
      if (k === 'x' && focus) {
        e.preventDefault();
        copySelection();
        grid.clearSelectedCells(size.width);
        return;
      }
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
      copySelection();
      return;
    }
    const cell = cellAt(focus);
    if (cell?.kind === 'boolean' && (e.key === ' ' || e.key === 'Enter' || e.key === 'F2') && !mod) {
      e.preventDefault();
      toggleBool(focus);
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
    if (e.key === 'Backspace' || e.key === 'Delete') {
      const sel = s.selection;
      const single = !sel || (sel.start.row === sel.end.row && sel.start.col === sel.end.col);
      // Backspace on one text/number cell edits it from empty; otherwise clear (undoable).
      if (single && e.key === 'Backspace' && cell?.editable && (cell.kind === 'text' || cell.kind === 'number' || cell.kind === null)) {
        e.preventDefault();
        startEdit(focus, '');
        return;
      }
      e.preventDefault();
      flashChanges(grid.clearSelectedCells(size.width));
      return;
    }
    if (e.key.length === 1 && !mod && !e.altKey && cell?.editable && cell.kind !== 'boolean') {
      e.preventDefault();
      startEdit(focus, e.key);
    }
  };

  /* ---------------- pointer: focus, range drag, row click ---------------- */

  const cellFromEvent = (e: { target: EventTarget | null }): CellPosition | null => {
    const t = e.target as HTMLElement;
    const cell = t.closest?.<HTMLElement>('[data-col]');
    const rowEl = t.closest?.<HTMLElement>('[data-row]');
    if (!cell || !rowEl || rowEl.closest('.hx-viewport') !== viewportRef.current) return null; // (nested grids)
    return { row: Number(rowEl.dataset.row), col: Number(cell.dataset.col) };
  };

  const stopDrag = useRef<(() => void) | null>(null);
  useEffect(() => () => stopDrag.current?.(), []);
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const pos = cellFromEvent(e);
    if (!pos) return;
    stopDrag.current?.();
    if (grid.state.editing) { focusViewport(); grid.stopEditing(); }
    const fill = (e.target as Element).closest('.hx-fill') && grid.state.selection;
    const add = e.ctrlKey || e.metaKey;
    const original = grid.getCellRanges();
    const remove = add && original.some(r=>containsCell(r,pos));
    focusViewport();
    let last = pos;
    const update = (p:CellPosition) => {
      last=p;
      if (fill) grid.store.set({selection:{start:fill.start,end:p}});
      else if (add) {
        const rect=Grid.normalizeRange({start:pos,end:p});
        grid.setCellRanges(remove ? original.flatMap(r=>subtractRange(r,rect)) : [...original,rect]);
      } else grid.setFocusedCell(p, true);
    };
    if (add || fill) update(pos);
    else grid.setFocusedCell(pos,e.shiftKey);
    const move = (ev: PointerEvent) => {
      const target = document.elementFromPoint(ev.clientX, ev.clientY);
      const p = target && cellFromEvent({target});
      if (p && (p.row!==last.row || p.col!==last.col)) update(p);
    };
    const cancel = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('blur', cancel);
      stopDrag.current=null;
      if (fill) grid.store.set({selection:fill});
    };
    const up = () => {
      cancel();
      if (fill) flashChanges(grid.fillRange(fill,last,size.width));
    };
    stopDrag.current=cancel;
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel',cancel);
    window.addEventListener('blur',cancel);
  };

  const onClick = (e: React.MouseEvent) => {
    const pos = cellFromEvent(e);
    if (!pos) return;
    const row = model.get(pos.row);
    if (row?.kind !== 'data') return;
    if ((e.target as HTMLElement).closest?.('.hx-bool')) {
      toggleBool(pos);
      return;
    }
    if (rowSelection && !checkboxSelection) {
      grid.selectRow(row.id, rowSelection === 'single' ? 'single' : e.shiftKey ? 'range' : e.metaKey || e.ctrlKey ? 'toggle' : 'single');
    }
    props.onRowClick?.(row.data, e);
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    if (grid.state.editing) return;
    const pos = cellFromEvent(e);
    if (!pos) return;
    const row = model.get(pos.row);
    if (row?.kind === 'data') {
      props.onRowDoubleClick?.(row.data, e);
      if (cellAt(pos)?.kind !== 'boolean') startEdit(pos, null); // booleans toggle on click
    }
  };

  const onCommit = useCallback(
    (text: string, nav?: EditNav) => {
      const pos = grid.state.editing;
      if (!pos) return;
      const result = grid.finishEdit(pos,text,size.width,nav === 'fill');
      setEditError(result.error ?? '');
      result.pending?.then(error => { if (error) setEditError(error); });
      if (result.blocked) {
        const editor = rootRef.current?.querySelector<HTMLElement>('.hx-editor');
        editor?.setAttribute('aria-invalid','true');
        editor?.focus({preventScroll:true});
        return false;
      }
      if (nav === 'fill') return;
      if (nav === 'down' || nav === 'up') grid.moveFocus(nav === 'down' ? 1 : -1, 0, false, size.width);
      else if (nav) tabMove(grid, nav === 'prev', size.width);
    },
    [grid, size.width],
  );
  const onCancel = useCallback(() => { setEditError(''); grid.stopEditing(); }, [grid]);

  // Full-row editing: one draft per edit, rebuilt when a different row starts editing.
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const editRow = props.editType === 'fullRow' && s.editing ? s.editing.row : -1;
  const editStart = s.editing;
  const draft = useMemo<Record<string, string>>(() => ({}), [editRow, editStart && editStart.col]);
  useEffect(() => { setRowErrors({}); }, [draft]);
  const rowEdit = useMemo(() => {
    if (editRow < 0 || !editStart) return undefined;
    const label = (id: string) => grid.getColumn(id)?.header ?? id;
    return {
      draft, errors: rowErrors, focusCol: editStart.col, initial: editInitial,
      commit: () => {
        if (grid.state.editing?.row !== editRow) return;
        const result = grid.finishRowEdit(editRow, { ...draft }, size.width);
        const messages = (errors: Record<string, string>) => Object.entries(errors).map(([id, e]) => (id ? label(id) + ': ' : '') + e).join(' · ');
        setRowErrors(result.errors);
        setEditError(messages(result.errors));
        result.pending?.then(errors => { if (errors) setEditError(messages(errors)); });
      },
      cancel: () => { setEditError(''); grid.stopEditing(); },
    };
  }, [grid, draft, rowErrors, editRow, editStart, editInitial, size.width]);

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
  // Ranges are recomputed in a layout effect; clamp so a shrinking layout
  // (hide/pin/fewer columns) never indexes past the end in this render.
  const { rs, re } = ranges;
  const ce = Math.min(ranges.ce, layout.center.length);
  const spanIndex=useMemo(()=>createSpanIndex(model,layout,heights),[model,layout,heights]);
  const spans=useMemo(()=>spanIndex?.(rs,re,ranges.cs,ce),[spanIndex,rs,re,ranges.cs,ce]);
  const cs = Math.min(spans?.from ?? ranges.cs, ce);
  const formulaData=layout.ordered.some(c=>c.def.formula) ? s.data : undefined;
  const anchors=spans ? [...spans.rows.keys()].filter(i=>i<rs) : [];
  for (let n = -anchors.length; n < Math.min(re,rowCount)-rs; n++) {
    const i = n<0 ? anchors[anchors.length+n] : rs+n;
    const row = model.get(i)!;
    const inRange = multiCell && i >= nr!.r0 && i <= nr!.r1;
    const editing = s.editing && s.editing.row === i ? s.editing.col : -1;
    rows.push(
      <Row
        key={row.kind === 'group' ? 'g' + row.id : 'r' + String(row.id)}
        grid={grid}
        row={row}
        index={i}
        top={heights.offset(i)}
        height={heights.baseHeight(i)}
        layout={layout}
        colStart={cs}
        colEnd={ce}
        selected={row.kind === 'data' && s.selectedRows.has(row.id as RowId)}
        gridId={gridId}
        hierarchical={hierarchical}
        groupSelection={props.groupSelection}
        focusCol={s.focusedCell && s.focusedCell.row === i ? s.focusedCell.col : -1}
        offset={groups+floating+pinnedTop}
        spans={spans?.rows.get(i)}
        formulaData={formulaData}
        extraRanges={s.selection ? s.extraRanges : undefined}
        fillCol={props.fillHandle && nr && nr.r1===i && row.kind==='data' ? nr.c1 : -1}
        rangeStart={inRange ? nr!.c0 : -1}
        rangeEnd={inRange ? nr!.c1 : -1}
        editingCol={editing}
        pending={row.kind === 'data' ? s.pendingEdits?.get(row.id) : undefined}
        rowEdit={i === editRow ? rowEdit : undefined}
        editInitial={editing >= 0 ? editInitial : null}
        onCommit={onCommit}
        onCancel={onCancel}
        odd={striped && i % 2 === 1}
        className={row.kind === 'data' ? props.rowClassName?.(row.data, i) : undefined}
        groupRowRenderer={props.groupRowRenderer as never}
        detailToggleCol={detailToggleCol}
        detailOpen={detailRenderer && grid.isMasterRow(row) ? s.expandedDetails.has(row.id) : undefined}
      />,
    );
    if (detailRenderer && row.kind === 'data' && s.expandedDetails.has(row.id) && grid.isMasterRow(row)) {
      rows.push(
        <DetailRow
          key={'d' + String(row.id)}
          grid={grid}
          data={row.data}
          rowId={row.id}
          index={i}
          top={heights.offset(i) + heights.baseHeight(i)}
          height={heights.extra(i)}
          width={layout.totalWidth}
          viewportWidth={size.width}
          auto={props.detailHeight === undefined}
          renderer={detailRenderer}
        />,
      );
    }
  }

  const themeAttr = theme === 'auto' ? undefined : theme;
  let rootCls = 'hx-root';
  if (props.className) rootCls += ' ' + props.className;

  return (
    <TextContext.Provider value={props.localeText}>
    <div ref={rootRef} className={rootCls} data-theme={themeAttr} data-density={density} data-sidebar={sideBarPosition(props.sideBar)} style={props.style}>
      <div className="hx-announce" aria-live="polite">{announcement}</div>
      {editError && <div className="hx-edit-error" role="alert">{editError}</div>}
      {finding && <FindBar grid={grid} width={size.width} close={()=>{ setFinding(false); focusViewport(); }} />}
      {props.rowGroupPanel && <RowGroupPanel grid={grid} mode={props.rowGroupPanel} />}
      <div
        ref={viewportRef}
        className="hx-viewport"
        role={hierarchical ? 'treegrid' : 'grid'}
        data-row-drag={rowDragging && !grid.canReorderRows() ? 'off' : undefined}
        aria-busy={showLoading || undefined}
        aria-label={props['aria-label']}
        aria-rowcount={rowCount + 1 + groups+floating+pinnedTop+pinnedBottom}
        aria-colcount={layout.ordered.length}
        aria-multiselectable={rowSelection === 'multiple' || undefined}
        tabIndex={0}
        onScroll={onScroll}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onClick={onClick}
        onDoubleClick={onDoubleClick}
        onPaste={onPaste}
        onFocus={(e) => {
          if (e.target === e.currentTarget && !s.focusedCell && rowCount > 0) grid.setFocusedCell({ row: 0, col: 0 });
        }}
        style={{ ['--hx-row-height' as string]: `${rowHeight}px`, ['--hx-header-height' as string]: `${headerHeight}px` }}
      >
        {bands.map((band,index)=>(
          <div key={index} className="hx-pin hx-band" role="row" aria-rowindex={index+1}
            style={{top:index*28,height:28,width:layout.totalWidth}}>
            {band.map(({side,width,cells})=>(
              <div key={side} className={'hx-region hx-region-'+side} style={{width}}>
                {cells.map(cell=><div key={cell.left} className="hx-cell" role="columnheader"
                  aria-colspan={cell.span} style={{left:cell.left,width:cell.width}}>{cell.label}</div>)}
              </div>
            ))}
          </div>
        ))}
        <Header
          groupCount={groups}
          offset={groupHeight}
          grid={grid}
          layout={layout}
          colStart={cs}
          colEnd={ce}
          height={headerHeight}
          sort={s.sort}
          filters={s.filters}
          selectionVersion={grid.getSelectAllState()}
        />
        {floating > 0 && (
          <FloatingFilters grid={grid} layout={layout} filters={s.filters} colStart={cs} colEnd={ce}
            top={groupHeight + headerHeight} height={floatingHeight} rowIndex={groups + 2} />
        )}
        {pinnedTop>0 && <div className="hx-pin" style={{top:headerHeight+groupHeight+floatingHeight,width:layout.totalWidth}}>
          <Bands layout={layout} height={rowHeight} rows={props.pinnedTopRows} offset={groups+floating+1}/>
        </div>}
        {props.stickyGroupRows && s.groupBy.length > 0 && !s.pivotMode && !grid.isTreeData() &&
          <StickyGroups grid={grid} viewport={viewportRef} top={topHeight} scale={scale} />}
        <textarea ref={sinkRef} className="hx-clipboard-sink" tabIndex={-1} aria-hidden defaultValue="" />
        <div className="hx-body" style={{ height: pinnedBottom ? Math.max(domHeight,bodyViewport) : domHeight, width: layout.totalWidth }}>
          <div ref={rowsRef} className="hx-rows">
            {rows}
          </div>
        </div>
        {pinnedBottom>0 && <div className="hx-pin hx-pin-bottom" style={{width:layout.totalWidth}}>
          <Bands layout={layout} height={rowHeight} rows={props.pinnedBottomRows} offset={groups+floating+1+pinnedTop+rowCount}/>
        </div>}
        {rowCount === 0 && size.height > 0 && !showLoading && (
          <div className="hx-empty" style={{ top: topHeight, bottom:pinnedBottom*rowHeight }}>
            {props.emptyState ?? (
              <>
                <EmptyIcon />
                <span>{props.localeText?.['No rows to show'] ?? 'No rows to show'}</span>
              </>
            )}
          </div>
        )}
      </div>
      <ContextMenu grid={grid} viewportRef={viewportRef} exportSettings={props.exportOptions} />
      {props.sideBar && <SideBar grid={grid} sideBar={props.sideBar} />}
      {props.dataSource && (
        <DataSourcePager grid={grid} source={props.dataSource} size={props.pageSize ?? 100}
          mode={props.loadingMode ?? 'pages'} viewport={viewportRef} onLoading={setSourceLoading} />
      )}
      {showLoading && (
        <LoadingLayer animation={props.loadingAnimation ?? 'skeleton'} layout={layout} viewport={viewportRef}
          top={topHeight} bottom={pinnedBottom * rowHeight} rowHeight={rowHeight}
          overlay={props.loadingOverlay} text={props.loadingText} />
      )}
      {paged && (
        <Pagination grid={grid} viewport={viewportRef}
          sizes={props.paginationPageSizeSelector === false ? [] : props.paginationPageSizeSelector ?? [20, 50, 100]} />
      )}
      {props.statusBar && <StatusBar grid={grid} layout={layout} />}
      {tooltip}
    </div>
    </TextContext.Provider>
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

/** Moves focus like Tab/Shift+Tab, wrapping rows. Returns false at the grid edge. */
function tabMove<T>(grid: Grid<T>, back: boolean, width: number): boolean {
  const focus = grid.state.focusedCell;
  if (!focus) return false;
  const lastCol = grid.getLayout(width).ordered.length - 1;
  const lastRow = grid.getRowCount() - 1;
  if (back ? focus.col === 0 && focus.row === 0 : focus.col === lastCol && focus.row === lastRow) return false;
  if (!back && focus.col === lastCol) grid.setFocusedCell({ row: focus.row + 1, col: 0 });
  else if (back && focus.col === 0) grid.setFocusedCell({ row: focus.row - 1, col: lastCol });
  else grid.moveFocus(0, back ? -1 : 1, false, width);
  return true;
}

function flash(el: HTMLElement | null) {
  if (!el) return;
  el.classList.remove('hx-copied');
  void el.offsetWidth;
  el.classList.add('hx-copied');
  setTimeout(() => el.classList.remove('hx-copied'), 450);
}
