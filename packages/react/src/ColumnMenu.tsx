import { useText } from './locale';
import { useEffect, useRef, type ReactNode } from 'react';
import type { Column, Grid, PinSide, SortDirection } from '@helixgrid/core';

/* ---------------- icons (16px, 1.5 stroke) ---------------- */

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg className="hx-icon" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {children}
    </svg>
  );
}

export const Icons = {
  sortAsc: () => (
    <Icon>
      <path d="M5 12.5v-9M2.5 6 5 3.5 7.5 6M9.5 4.5h4M9.5 8h3M9.5 11.5h2" />
    </Icon>
  ),
  sortDesc: () => (
    <Icon>
      <path d="M5 3.5v9M2.5 10 5 12.5 7.5 10M9.5 4.5h2M9.5 8h3M9.5 11.5h4" />
    </Icon>
  ),
  clear: () => (
    <Icon>
      <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />
    </Icon>
  ),
  pinLeft: () => (
    <Icon>
      <path d="M2.75 2.5v11" />
      <rect x="5.5" y="3.5" width="8" height="9" rx="1.75" />
      <path d="M5.5 8h3" />
    </Icon>
  ),
  pinRight: () => (
    <Icon>
      <path d="M13.25 2.5v11" />
      <rect x="2.5" y="3.5" width="8" height="9" rx="1.75" />
      <path d="M10.5 8h-3" />
    </Icon>
  ),
  unpin: () => (
    <Icon>
      <rect x="2.5" y="3.5" width="11" height="9" rx="1.75" />
      <path d="M6.5 3.5v9M9.5 3.5v9" />
    </Icon>
  ),
  group: () => (
    <Icon>
      <path d="M2.5 3.5h11M4.5 8h9M6.5 12.5h7" />
      <path d="M2.5 3.5v9h1.5" />
    </Icon>
  ),
  autosize: () => (
    <Icon>
      <path d="M2.5 3v10M13.5 3v10M5 8h6M6.75 6.25 5 8l1.75 1.75M9.25 6.25 11 8l-1.75 1.75" />
    </Icon>
  ),
  hide: () => (
    <Icon>
      <path d="M2 8s2.25-4.25 6-4.25c1.2 0 2.24.43 3.1 1.03M14 8s-2.25 4.25-6 4.25c-1.2 0-2.24-.43-3.1-1.03" />
      <path d="M6.6 9.4a2 2 0 0 1 2.8-2.8M2.5 13.5l11-11" />
    </Icon>
  ),
  filter: () => (
    <Icon>
      <path d="M2.5 3.5h11L9.25 8.6v3.65l-2.5 1.25V8.6z" />
    </Icon>
  ),
  check: () => (
    <Icon>
      <path d="M3.5 8.25 6.5 11.25 12.5 5" />
    </Icon>
  ),
  dots: () => (
    <svg className="hx-icon" width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <circle cx="3.5" cy="8" r="1.15" />
      <circle cx="8" cy="8" r="1.15" />
      <circle cx="12.5" cy="8" r="1.15" />
    </svg>
  ),
};

/* ---------------- menu ---------------- */

interface ItemProps {
  icon?: ReactNode;
  label: string;
  onSelect: () => void;
  disabled?: boolean;
  checked?: boolean;
  role?: 'menuitem' | 'menuitemcheckbox' | 'menuitemradio';
  hint?: ReactNode;
}

function Item({ icon, label, onSelect, disabled, checked, role = 'menuitem', hint }: ItemProps) {
  const tr = useText();
  return (
    <button
      type="button"
      role={role}
      className="hx-menu-item"
      tabIndex={-1}
      disabled={disabled}
      aria-checked={role === 'menuitem' ? undefined : !!checked}
      data-checked={checked || undefined}
      onClick={onSelect}
      onPointerMove={(e) => {
        if (!disabled && document.activeElement !== e.currentTarget) e.currentTarget.focus({ preventScroll: true });
      }}
    >
      <span className="hx-menu-icon">{icon}</span>
      <span className="hx-menu-label">{tr(label)}</span>
      {hint ?? (checked ? <span className="hx-menu-check">{Icons.check()}</span> : null)}
    </button>
  );
}

const Separator = () => <div role="separator" className="hx-menu-sep" />;

export interface ColumnMenuProps<T> {
  grid: Grid<T>;
  column: Column<T>;
  /** Closes the menu. `restoreFocus` returns focus to the trigger. */
  onClose: (restoreFocus?: boolean) => void;
  onOpenFilter: () => void;
  onAutosize: () => void;
  labelledBy?: string;
  id?: string;
}

export function ColumnMenu<T>({ grid, column, onClose, onOpenFilter, onAutosize, labelledBy, id: domId }: ColumnMenuProps<T>) {
  const ref = useRef<HTMLDivElement>(null);
  const s = grid.state;
  const id = column.id;
  const sortItem = s.sort.find((x) => x.colId === id);
  const grouped = s.groupBy.includes(id);
  const filtered = id in s.filters;
  const pinned = column.pinned;
  const visibleCount = s.columns.filter((c) => !c.id.startsWith('__hx') && !(s.columnHidden[c.id] ?? c.hidden)).length;

  useEffect(() => {
    first(ref.current)?.focus({ preventScroll: true });
  }, []);

  const run = (fn: () => void) => () => {
    fn();
    onClose(true);
  };

  const sortBy = (dir: SortDirection) => {
    const cur = grid.state.sort;
    // Keep a multi-sort intact when this column is part of it; otherwise sort by it alone.
    grid.setSort(cur.some((x) => x.colId === id) ? cur.map((x) => (x.colId === id ? { colId: id, dir } : x)) : [{ colId: id, dir }]);
  };
  const pin = (side: PinSide | null) => grid.pinColumn(id, side);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const items = enabledItems(ref.current);
    const i = items.indexOf(document.activeElement as HTMLElement);
    let next: HTMLElement | undefined;
    switch (e.key) {
      case 'ArrowDown':
        next = items[(i + 1) % items.length];
        break;
      case 'ArrowUp':
        next = items[(i - 1 + items.length) % items.length];
        break;
      case 'Home':
      case 'PageUp':
        next = items[0];
        break;
      case 'End':
      case 'PageDown':
        next = items[items.length - 1];
        break;
      case 'Tab':
        e.preventDefault();
        onClose(true);
        return;
      default:
        if (e.key.length === 1 && /\S/.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey) {
          // Typeahead: jump to the next item starting with the typed letter.
          const k = e.key.toLowerCase();
          const order = [...items.slice(i + 1), ...items.slice(0, i + 1)];
          next = order.find((el) => el.textContent?.trim().toLowerCase().startsWith(k));
        }
    }
    if (next) {
      e.preventDefault();
      next.focus({ preventScroll: true });
    }
  };

  return (
    <div ref={ref} id={domId} role="menu" aria-labelledby={labelledBy} aria-orientation="vertical" className="hx-menu" onKeyDown={onKeyDown}>
      {column.sortable && (
        <>
          <Item role="menuitemradio" icon={Icons.sortAsc()} label="Sort ascending" checked={sortItem?.dir === 'asc'} onSelect={run(() => sortBy('asc'))} />
          <Item role="menuitemradio" icon={Icons.sortDesc()} label="Sort descending" checked={sortItem?.dir === 'desc'} onSelect={run(() => sortBy('desc'))} />
          <Item icon={Icons.clear()} label="Clear sort" disabled={!sortItem} onSelect={run(() => grid.setSort(grid.state.sort.filter((x) => x.colId !== id)))} />
          <Separator />
        </>
      )}
      <Item role="menuitemradio" icon={Icons.pinLeft()} label="Pin left" checked={pinned === 'left'} onSelect={run(() => pin('left'))} />
      <Item role="menuitemradio" icon={Icons.pinRight()} label="Pin right" checked={pinned === 'right'} onSelect={run(() => pin('right'))} />
      <Item icon={Icons.unpin()} label="Unpin" disabled={!pinned} onSelect={run(() => pin(null))} />
      <Separator />
      <Item
        role="menuitemcheckbox"
        icon={Icons.group()}
        label={`Group by ${column.header || 'column'}`}
        checked={grouped}
        onSelect={run(() => {
          const g = grid.state.groupBy;
          grid.setGroupBy(g.includes(id) ? g.filter((x) => x !== id) : [...g, id]);
        })}
      />
      <Separator />
      {column.resizable && <Item icon={Icons.autosize()} label="Autosize column" onSelect={run(onAutosize)} />}
      <Item icon={Icons.hide()} label="Hide column" disabled={visibleCount <= 1} onSelect={run(() => grid.setColumnHidden(id, true))} />
      {column.filterable && (
        <>
          <Separator />
          <Item
            icon={Icons.filter()}
            label="Filter…"
            hint={filtered ? <span className="hx-menu-dot" aria-label="Active" /> : undefined}
            onSelect={onOpenFilter}
          />
          {filtered && <Item icon={Icons.clear()} label="Clear filter" onSelect={run(() => grid.setFilter(id, null))} />}
        </>
      )}
    </div>
  );
}

function enabledItems(root: HTMLElement | null): HTMLElement[] {
  return root ? [...root.querySelectorAll<HTMLElement>('[role^="menuitem"]:not(:disabled)')] : [];
}

function first(root: HTMLElement | null): HTMLElement | undefined {
  return enabledItems(root)[0];
}
