import { memo, useId, useRef, useState, type ReactNode } from 'react';
import type { Column, ColumnLayout, ColumnSlot, Grid, SortItem } from '@helixgrid/core';
import type { HelixColumn } from './types';
import { ColumnMenu, Icons } from './ColumnMenu';
import { FilterPanel } from './FilterPanel';
import { Popover } from './Popover';
import { DragSession } from './dnd';

export interface HeaderProps<T> {
  grid: Grid<T>;
  layout: ColumnLayout<T>;
  colStart: number;
  colEnd: number;
  height: number;
  offset?: number;
  groupCount?: number;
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

const DRAG_THRESHOLD = 4;
const AUTOSCROLL_EDGE = 48;

/** Internal columns (e.g. the checkbox column) get no menu and can't be dragged. */
const isInternal = (id: string) => id.startsWith('__hx');

interface HeaderCellProps<T> {
  grid: Grid<T>;
  slot: ColumnSlot<T>;
  ordIndex: number;
  sort: SortItem[];
  filtered: boolean;
  /** Ids of every column in this cell's region, in display order. */
  regionIds: string[];
}

function HeaderCell<T>({ grid, slot, ordIndex, sort, filtered, regionIds }: HeaderCellProps<T>) {
  const column = slot.column as Column<T>;
  const def = column.def as HelixColumn<T>;
  const sortIdx = sort.findIndex((s) => s.colId === column.id);
  const dir = sortIdx >= 0 ? sort[sortIdx].dir : null;
  const resizing = useRef(false);
  const dragged = useRef(false);
  const menuBtn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState<null | 'menu' | 'filter'>(null);
  const [dragging, setDragging] = useState(false);
  const menuId = useId();
  const internal = isInternal(column.id);

  const close = (restoreFocus?: boolean) => {
    setOpen(null);
    if (!restoreFocus) return;
    const btn = menuBtn.current;
    if (btn?.isConnected) btn.focus({ preventScroll: true });
  };

  /* ---------- column reorder by drag ---------- */

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || internal || e.pointerType === 'touch') return;
    const target = e.target as HTMLElement;
    if (target.closest('.hx-resize-handle, .hx-col-menu-btn, button, input, [role="checkbox"]')) return;
    const cell = e.currentTarget;
    const region = cell.parentElement;
    const root = cell.closest<HTMLElement>('.hx-root');
    const viewport = cell.closest<HTMLElement>('.hx-viewport');
    if (!region || !root || !viewport) return;

    const colId = column.id;
    const ids = regionIds;
    const srcIdx = ids.indexOf(colId);
    const startX = e.clientX;
    const startY = e.clientY;
    const cellRect = cell.getBoundingClientRect();
    const grabX = startX - cellRect.left;
    let active = false;
    let ghost: HTMLDivElement | null = null;
    let line: HTMLDivElement | null = null;
    let last = { x: startX, y: startY };
    let beforeId: string | null | undefined; // undefined: no valid drop
    let raf = 0;
    // Drop targets outside the header (row group panel, tool panel zones).
    const external = new DragSession({ grid, colIds: [colId], label: column.header, source: 'header' });
    let overExternal = false;

    const visibleBounds = () => {
      const v = viewport.getBoundingClientRect();
      const header = region.parentElement;
      const left = header?.querySelector<HTMLElement>(':scope > .hx-region-left');
      const right = header?.querySelector<HTMLElement>(':scope > .hx-region-right');
      const vLeft = v.left + viewport.clientLeft;
      const vRight = vLeft + viewport.clientWidth;
      if (region.classList.contains('hx-region-center'))
        return { l: vLeft + (left?.offsetWidth ?? 0), r: vRight - (right?.offsetWidth ?? 0), top: v.top, h: viewport.clientHeight };
      const r = region.getBoundingClientRect();
      return { l: Math.max(r.left, vLeft), r: Math.min(r.right, vRight), top: v.top, h: viewport.clientHeight };
    };

    const computeTarget = () => {
      const b = visibleBounds();
      const x = last.x;
      beforeId = undefined;
      if (overExternal || x < b.l || x > b.r) return hideLine();
      const cells = [...region.querySelectorAll<HTMLElement>(':scope > .hx-header-cell')]
        .map((el) => ({ el, id: el.dataset.colId!, r: el.getBoundingClientRect() }))
        .filter((c) => !isInternal(c.id))
        .sort((a, b2) => a.r.left - b2.r.left);
      if (!cells.length) return hideLine();
      let hit = cells.find((c) => x >= c.r.left && x < c.r.right);
      if (!hit) hit = x < cells[0].r.left ? cells[0] : cells[cells.length - 1];
      const before = x < hit.r.left + hit.r.width / 2;
      const hitIdx = ids.indexOf(hit.id);
      const next: string | null = before ? hit.id : (ids[hitIdx + 1] ?? null);
      // Dropping right before or right after itself is a no-op.
      if (next === colId || next === (ids[srcIdx + 1] ?? null)) return hideLine();
      beforeId = next;
      const lineX = Math.min(Math.max(before ? hit.r.left : hit.r.right, b.l + 1), b.r - 1);
      if (line) {
        line.style.transform = `translate3d(${Math.round(lineX - 1)}px, ${Math.round(b.top)}px, 0)`;
        line.style.height = `${b.h}px`;
        line.dataset.visible = '';
      }
    };
    const hideLine = () => {
      if (line) delete line.dataset.visible;
    };

    const autoScroll = () => {
      raf = 0;
      if (!active || !region.classList.contains('hx-region-center')) return;
      const b = visibleBounds();
      let dx = 0;
      if (last.x < b.l + AUTOSCROLL_EDGE) dx = -Math.ceil((b.l + AUTOSCROLL_EDGE - last.x) / 4);
      else if (last.x > b.r - AUTOSCROLL_EDGE) dx = Math.ceil((last.x - (b.r - AUTOSCROLL_EDGE)) / 4);
      if (!dx) return;
      const before = viewport.scrollLeft;
      viewport.scrollLeft += Math.max(-24, Math.min(24, dx));
      if (viewport.scrollLeft !== before) computeTarget();
      raf = requestAnimationFrame(autoScroll);
    };

    const start = () => {
      active = true;
      dragged.current = true;
      setDragging(true);
      document.documentElement.classList.add('hx-col-dragging');
      ghost = document.createElement('div');
      ghost.className = 'hx-col-ghost';
      ghost.textContent = column.header;
      ghost.style.width = `${Math.min(cellRect.width, 240)}px`;
      ghost.style.height = `${cellRect.height}px`;
      line = document.createElement('div');
      line.className = 'hx-drop-line';
      root.append(line, ghost);
    };

    const onMove = (ev: PointerEvent) => {
      last = { x: ev.clientX, y: ev.clientY };
      if (!active) {
        if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < DRAG_THRESHOLD) return;
        start();
      }
      ev.preventDefault();
      const gx = Math.min(ev.clientX - grabX, ev.clientX - 12);
      ghost!.style.transform = `translate3d(${Math.round(gx)}px, ${Math.round(cellRect.top + (ev.clientY - startY) * 0.25)}px, 0)`;
      overExternal = external.move(ev.clientX, ev.clientY);
      ghost!.toggleAttribute('data-over', overExternal);
      computeTarget();
      if (!raf) raf = requestAnimationFrame(autoScroll);
    };

    const finish = (commit: boolean) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('blur', onCancel);
      if (raf) cancelAnimationFrame(raf);
      if (!active) return;
      active = false;
      document.documentElement.classList.remove('hx-col-dragging');
      ghost?.remove();
      line?.remove();
      setDragging(false);
      const droppedExternal = external.end(commit, last.x, last.y);
      if (commit && !droppedExternal && beforeId !== undefined) grid.moveColumn(colId, beforeId);
      // Swallow the click that follows the drag so it doesn't sort.
      setTimeout(() => (dragged.current = false));
    };
    const onUp = () => finish(true);
    const onCancel = () => finish(false);
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape' || !active) return;
      ev.preventDefault();
      ev.stopPropagation();
      finish(false);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('blur', onCancel);
  };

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
    if (resizing.current || dragged.current) return;
    if (grid.columnSelection && !internal) {
      grid.selectColumn(ordIndex, e.shiftKey ? 'extend' : e.metaKey || e.ctrlKey ? 'add' : 'replace');
      return;
    }
    if (!column.sortable) return;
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
        {filtered && (
          <span
            className="hx-filter-dot"
            role="img"
            aria-label="Filtered"
            title="Filtered — click to edit"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              if (!column.filterable) return;
              e.stopPropagation();
              setOpen('filter');
            }}
          />
        )}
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
  if (!internal) cls += ' hx-draggable';
  if (dragging) cls += ' hx-drag-source';

  const menuButton = !internal && (
    <button
      ref={menuBtn}
      id={menuId + '-btn'}
      type="button"
      className="hx-col-menu-btn"
      aria-label={`${column.header} column options`}
      aria-haspopup="menu"
      aria-expanded={open === 'menu'}
      aria-controls={open ? menuId : undefined}
      data-open={open ? true : undefined}
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        setOpen((o) => (o ? null : 'menu'));
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          setOpen('menu');
        } else if (e.key !== 'Tab') e.stopPropagation();
      }}
    >
      {Icons.dots()}
    </button>
  );

  return (
    <div
      role="columnheader"
      tabIndex={-1}
      data-hx-tip={column.def.headerTooltip || undefined}
      aria-description={column.def.headerTooltip || undefined}
      onKeyDown={e => {
        if (e.target !== e.currentTarget) return;
        e.stopPropagation();
        const dir = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
        const view = e.currentTarget.closest<HTMLElement>('.hx-viewport');
        if (e.key === 'ArrowDown' || e.key === 'Escape') {
          if (grid.getRowCount()) grid.setFocusedCell({row:0,col:ordIndex});
          view?.focus({preventScroll:true});
        } else if (e.key === ' ' && column.id === '__hx_select') {
          if (grid.getSelectAllState() === 'all') grid.clearRowSelection();
          else grid.selectAll();
        } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && column.filterable && !internal) {
          setOpen('filter');
        } else if (e.key === 'Enter' && column.sortable) {
          grid.toggleSort(column.id,e.shiftKey);
        } else if (dir && e.altKey && column.resizable) {
          grid.setColumnWidth(column.id,slot.width + dir * 10);
        } else if (dir && e.shiftKey && !internal) {
          const index = regionIds.indexOf(column.id);
          const adjacent = regionIds[index + dir];
          if (adjacent && !isInternal(adjacent))
            grid.moveColumn(column.id, dir < 0 ? adjacent : regionIds[index + 2] ?? null);
        } else if (dir) {
          view?.querySelector<HTMLElement>(`.hx-header-cell[data-col="${ordIndex + dir}"]`)?.focus();
        } else return;
        e.preventDefault();
      }}
      className={cls}
      data-col={ordIndex}
      data-col-id={column.id}
      aria-colindex={ordIndex + 1}
      aria-sort={dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : undefined}
      data-filtered={filtered || undefined}
      data-menu-open={open ? true : undefined}
      style={{ left: slot.left, width: slot.width }}
      onClick={onClick}
      onPointerDown={onPointerDown}
    >
      {content}
      {menuButton}
      {open && menuBtn.current && (
        <Popover key={open} anchor={menuBtn.current} align="end" onClose={(reason) => close(reason === 'escape')} className={open === 'menu' ? 'hx-popover-menu' : 'hx-popover-filter'}>
          {open === 'menu' ? (
            <ColumnMenu
              grid={grid}
              column={column}
              id={menuId}
              labelledBy={menuId + '-btn'}
              onClose={close}
              onOpenFilter={() => setOpen('filter')}
              onAutosize={() => autoSize(grid, column, menuBtn.current?.closest<HTMLElement>('.hx-root'))}
            />
          ) : (
            <FilterPanel grid={grid} column={column} id={menuId} labelledBy={menuId + '-btn'} onClose={close} />
          )}
        </Popover>
      )}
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
  const ids = (slots: ColumnSlot<T>[]) => slots.map((s) => s.column.id);
  const leftIds = ids(layout.left);
  const centerIds = ids(layout.center);
  const rightIds = ids(layout.right);
  const cell = (slot: ColumnSlot<T>, i: number, regionIds: string[]) => (
    <HeaderCell
      key={slot.column.id}
      grid={p.grid}
      slot={slot}
      ordIndex={i}
      sort={p.sort}
      filtered={slot.column.id in p.filters}
      regionIds={regionIds}
    />
  );
  const center: ReactNode[] = [];
  // Ranges can lag one render behind a column hide/pin, so clamp.
  const end = Math.min(p.colEnd, centerCount);
  for (let j = p.colStart; j < end; j++) center.push(cell(layout.center[j], leftCount + j, centerIds));
  return (
    <div className="hx-header" role="row" aria-rowindex={(p.groupCount ?? 0)+1} style={{ top:p.offset, height: p.height, width: layout.totalWidth }}>
      {leftCount > 0 && (
        <div className="hx-region hx-region-left" style={{ width: layout.leftWidth }}>
          {layout.left.map((s, i) => cell(s, i, leftIds))}
        </div>
      )}
      <div className="hx-region hx-region-center" style={{ width: layout.centerWidth }}>
        {center}
      </div>
      {layout.right.length > 0 && (
        <div className="hx-region hx-region-right" style={{ width: layout.rightWidth }}>
          {layout.right.map((s, i) => cell(s, leftCount + centerCount + i, rightIds))}
        </div>
      )}
    </div>
  );
}

export const Header = memo(HeaderImpl) as typeof HeaderImpl;
