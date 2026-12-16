/**
 * Tiny pointer-based drag and drop for columns. Drop targets (the row group
 * panel, tool panel zones, the columns list) register themselves; any drag
 * source — a header cell, a list row, a zone chip — hit-tests them by rect.
 * Rect hit-testing (instead of elementFromPoint) keeps it working under
 * ghosts and in tests.
 */
import type { ColumnZone, Grid } from '@helixgrid/core';

export interface ColumnDragItem {
  /** Drops are only accepted by targets of the same grid. */
  grid: Grid<any>;
  /** Columns being dragged (a group drags all its leaves). */
  colIds: string[];
  label: string;
  /** Where the drag started. */
  source: 'header' | 'list' | ColumnZone;
}

export interface DropTarget {
  grid: Grid<any>;
  el: HTMLElement;
  /** Returns true when the item can drop here at (x, y); update the indicator. */
  over(item: ColumnDragItem, x: number, y: number): boolean;
  leave(): void;
  drop(item: ColumnDragItem, x: number, y: number): void;
}

const targets = new Set<DropTarget>();

export function registerDropTarget(t: DropTarget): () => void {
  targets.add(t);
  return () => {
    targets.delete(t);
  };
}

function targetAt(grid: Grid<any>, x: number, y: number): DropTarget | null {
  let best: DropTarget | null = null;
  let bestArea = Infinity;
  for (const t of targets) {
    if (t.grid !== grid || !t.el.isConnected) continue;
    const r = t.el.getBoundingClientRect();
    if (x < r.left || x > r.right || y < r.top || y > r.bottom) continue;
    const area = r.width * r.height;
    // Smallest wins, so nested targets (a zone inside a panel) take priority.
    if (area < bestArea) {
      best = t;
      bestArea = area;
    }
  }
  return best;
}

/**
 * Tracks the drop target under the pointer for one drag. Used directly by
 * the header (which draws its own ghost) and by `beginColumnDrag`.
 */
export class DragSession {
  private current: DropTarget | null = null;
  private accepted = false;
  constructor(readonly item: ColumnDragItem) {}

  /** Returns true when the pointer is over a target that accepts the item. */
  move(x: number, y: number): boolean {
    const t = targetAt(this.item.grid, x, y);
    if (t !== this.current) {
      this.current?.leave();
      this.current = t;
    }
    this.accepted = !!t && t.over(this.item, x, y);
    return this.accepted;
  }

  /** Ends the drag. Returns true when it dropped on a target. */
  end(commit: boolean, x: number, y: number): boolean {
    const t = this.current;
    const ok = commit && !!t && this.accepted;
    t?.leave();
    this.current = null;
    if (ok) t!.drop(this.item, x, y);
    return ok;
  }
}

const DRAG_THRESHOLD = 4;

export interface BeginDragOptions {
  /** Dropped outside every target (e.g. remove a chip dragged out of its zone). */
  onDropOutside?: () => void;
  /** Ghost hint shown while outside any target, e.g. "Remove". */
  outsideHint?: string;
}

/**
 * Starts a drag from a pointerdown once the pointer moves past a small
 * threshold. A plain click passes through untouched.
 */
export function beginColumnDrag(e: React.PointerEvent<HTMLElement>, item: ColumnDragItem, opts: BeginDragOptions = {}): void {
  if (e.button !== 0) return;
  const startX = e.clientX;
  const startY = e.clientY;
  const host = e.currentTarget.closest<HTMLElement>('.hx-root') ?? document.body;
  const session = new DragSession(item);
  let active = false;
  let ghost: HTMLDivElement | null = null;
  let last = { x: startX, y: startY };

  const start = () => {
    active = true;
    document.documentElement.classList.add('hx-col-dragging');
    ghost = document.createElement('div');
    ghost.className = 'hx-col-ghost hx-dnd-ghost';
    const label = document.createElement('span');
    label.textContent = item.label;
    ghost.append(label);
    if (opts.outsideHint) ghost.dataset.hint = opts.outsideHint;
    host.append(ghost);
  };

  const onMove = (ev: PointerEvent) => {
    last = { x: ev.clientX, y: ev.clientY };
    if (!active) {
      if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < DRAG_THRESHOLD) return;
      start();
    }
    ev.preventDefault();
    const over = session.move(ev.clientX, ev.clientY);
    if (ghost) {
      ghost.style.transform = `translate3d(${Math.round(ev.clientX + 10)}px, ${Math.round(ev.clientY + 8)}px, 0)`;
      ghost.toggleAttribute('data-over', over);
    }
  };

  const finish = (commit: boolean) => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    window.removeEventListener('keydown', onKey, true);
    if (!active) return;
    active = false;
    document.documentElement.classList.remove('hx-col-dragging');
    ghost?.remove();
    const dropped = session.end(commit, last.x, last.y);
    if (commit && !dropped) opts.onDropOutside?.();
    // Swallow the click that follows a drag.
    const swallow = (ev: MouseEvent) => {
      ev.stopPropagation();
      ev.preventDefault();
    };
    window.addEventListener('click', swallow, { capture: true, once: true });
    setTimeout(() => window.removeEventListener('click', swallow, true));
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
}

/** Index to insert at along a list of item elements (by their midpoints). */
export function insertIndex(items: HTMLElement[], x: number, y: number, axis: 'x' | 'y'): number {
  for (let i = 0; i < items.length; i++) {
    const r = items[i].getBoundingClientRect();
    if (axis === 'x') {
      // Wrapped rows: an item on a later line than the pointer is "after".
      if (y < r.top) return i;
      if (y <= r.bottom && x < r.left + r.width / 2) return i;
    } else if (y < r.top + r.height / 2) return i;
  }
  return items.length;
}
