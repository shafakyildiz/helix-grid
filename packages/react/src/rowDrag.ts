import type { DropPosition, Grid, RowId } from '@helixgrid/core';

const THRESHOLD = 3;
const EDGE = 36;

interface Drop {
  id: RowId;
  pos: DropPosition;
  /** Display row the indicator is drawn on. */
  index: number;
}

/** Where a drop at `y` (from the top of the rows) would go; null when it would change nothing. */
export function dropAt<T>(grid: Grid<T>, id: RowId, y: number): Drop | null {
  const model = grid.getRowModel();
  const heights = grid.getHeightIndex();
  let index = heights.indexAt(y);
  let row = model.get(index);
  if (!row) return null;
  const f = (y - heights.offset(index)) / heights.baseHeight(index);
  if (!grid.isTreeData()) {
    const from = model.indexOfId(id);
    const pos = f < 0.5 ? 'before' : 'after';
    if (index === from || index === from + (pos === 'before' ? 1 : -1)) return null;
    return { id: row.id, pos, index };
  }
  let pos: DropPosition = f < 0.25 ? 'before' : f > 0.75 ? 'after' : 'inside';
  if (pos === 'after' && row.tree?.expanded) {
    // Below an open parent means "first child".
    row = model.get(++index)!;
    pos = 'before';
  }
  return grid.planRowMove(id, row.id, pos) ? { id: row.id, pos, index } : null;
}

function rowLabel<T>(grid: Grid<T>, id: RowId): string {
  const model = grid.getRowModel();
  const row = model.get(model.indexOfId(id));
  if (row?.kind !== 'data') return '';
  if (row.tree?.key) return row.tree.key;
  const col = grid.getLayout(0).ordered.find((c) => !c.id.startsWith('__hx'));
  return col ? col.format(col.getValue(row.data), row.data) : '';
}

/**
 * Starts dragging a row from its handle. Works on the DOM directly (ghost,
 * indicator), so pointer moves never re-render the grid; the drop itself goes
 * through `grid.moveRow`. Escape cancels.
 */
export function startRowDrag<T>(grid: Grid<T>, id: RowId, e: React.PointerEvent): void {
  if (e.button !== 0) return;
  e.stopPropagation();
  e.preventDefault();
  const viewport = (e.currentTarget as HTMLElement).closest<HTMLElement>('.hx-viewport');
  const root = viewport?.closest<HTMLElement>('.hx-root');
  const rows = viewport?.querySelector<HTMLElement>('.hx-rows');
  if (!viewport || !root || !rows || !grid.canReorderRows()) return;

  const startX = e.clientX;
  const startY = e.clientY;
  let x = startX;
  let y = startY;
  let ghost: HTMLElement | null = null;
  let line: HTMLElement | null = null;
  let drop: Drop | null = null;
  let frame = 0;

  const update = () => {
    const box = root.getBoundingClientRect();
    ghost!.style.transform = `translate(${x - box.left + 12}px, ${y - box.top + 8}px)`;
    drop = dropAt(grid, id, y - rows.getBoundingClientRect().top);
    line!.hidden = !drop;
    if (!drop) return;
    const h = grid.getHeightIndex();
    const top = h.offset(drop.index);
    const height = h.baseHeight(drop.index);
    line!.dataset.pos = drop.pos;
    line!.style.width = `${viewport.clientWidth}px`;
    line!.style.height = drop.pos === 'inside' ? `${height}px` : '';
    line!.style.transform = `translate(${viewport.scrollLeft}px, ${drop.pos === 'after' ? top + height : top}px)`;
  };

  /** Scrolls while the pointer rests near the top or bottom edge. */
  const tick = () => {
    const box = viewport.getBoundingClientRect();
    const top = box.top + grid.headerHeight;
    const over = y < top + EDGE ? y - top - EDGE : y > box.bottom - EDGE ? y - box.bottom + EDGE : 0;
    if (over && box.height) {
      viewport.scrollTop += Math.max(-EDGE, Math.min(EDGE, over)) / 3;
      update();
    }
    frame = requestAnimationFrame(tick);
  };

  const begin = () => {
    ghost = document.createElement('div');
    ghost.className = 'hx-drag-ghost';
    ghost.textContent = rowLabel(grid, id) || 'Row';
    root.appendChild(ghost);
    line = document.createElement('div');
    line.className = 'hx-drop-indicator';
    rows.appendChild(line);
    root.dataset.rowDragging = '';
    frame = requestAnimationFrame(tick);
  };

  const onMove = (ev: PointerEvent) => {
    x = ev.clientX;
    y = ev.clientY;
    if (!ghost) {
      if (Math.abs(x - startX) + Math.abs(y - startY) < THRESHOLD) return;
      begin();
    }
    update();
  };
  const end = () => {
    cancelAnimationFrame(frame);
    ghost?.remove();
    line?.remove();
    delete root.dataset.rowDragging;
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', end);
    window.removeEventListener('keydown', onKey, true);
  };
  const onUp = () => {
    const d = drop;
    end();
    if (d) grid.moveRow(id, d.id, d.pos);
  };
  const onKey = (ev: KeyboardEvent) => {
    if (ev.key !== 'Escape') return;
    ev.preventDefault();
    ev.stopPropagation();
    end();
  };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', end);
  window.addEventListener('keydown', onKey, true);
}
