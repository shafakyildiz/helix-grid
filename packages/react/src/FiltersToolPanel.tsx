import { useText } from './locale';
import { AdvancedFilterPanel } from './AdvancedFilterPanel';
import { memo, useId, useMemo, useRef, useState } from 'react';
import { columnOrderOf, isInternalColumn, type Column, type ColumnFilter, type Grid } from '@helixgrid/core';
import { FilterPanel } from './FilterPanel';
import { useGridState } from './hooks';
import { PanelIcons, PanelSearch } from './panelIcons';

function FiltersToolPanelImpl<T>({ grid }: { grid: Grid<T> }) {
  const tr = useText();
  const columns = useGridState(grid, (s) => s.columns);
  const order = useGridState(grid, (s) => s.columnOrder);
  const filters = useGridState(grid, (s) => s.filters);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());

  const filterable = useMemo(() => {
    const byId = new Map(columns.map((c) => [c.id, c]));
    return columnOrderOf({ columns, columnOrder: order })
      .map((id) => byId.get(id)!)
      .filter((c) => c.filterable && !isInternalColumn(c.id));
  }, [columns, order]);
  const q = query.trim().toLowerCase();
  const shown = q ? filterable.filter((c) => c.header.toLowerCase().includes(q)) : filterable;
  const active = Object.keys(filters).length;

  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <>
      <div className="hx-tp-head">
        <PanelSearch value={query} onChange={setQuery} placeholder={tr('Search filters…')} />
      </div>
      <div className="hx-tp-bar">
        <span>{active ? `${active} active` : tr('No active filters')}</span>
        <button type="button" className="hx-btn-ghost" disabled={!active} onClick={() => grid.setFilterState({})}>
          {tr('Clear all')}
        </button>
      </div>
      <div className="hx-tp-list">
        <AdvancedFilterPanel grid={grid} columns={filterable} filter={filters.__hx_advanced?.kind === "advanced" ? filters.__hx_advanced : undefined} />
        {shown.map((c) => (
          <FilterItem key={c.id} grid={grid} column={c} filter={filters[c.id]} open={open.has(c.id)} onToggle={() => toggle(c.id)} />
        ))}
        {shown.length === 0 && <div className="hx-tp-empty">{tr('No matching columns')}</div>}
      </div>
    </>
  );
}

interface FilterItemProps<T> {
  grid: Grid<T>;
  column: Column<T>;
  filter: ColumnFilter | undefined;
  open: boolean;
  onToggle: () => void;
}

function FilterItem<T>({ grid, column, filter, open, onToggle }: FilterItemProps<T>) {
  const tr = useText();
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  // FilterPanel reads its initial state once. Remount it when the filter was
  // changed elsewhere (clear all, header menu, setState), not by itself.
  const own = useRef<ColumnFilter | undefined>(filter);
  const [seen, setSeen] = useState({ filter, epoch: 0 });
  if (seen.filter !== filter) setSeen({ filter, epoch: seen.epoch + (own.current === filter ? 0 : 1) });

  return (
    <div className="hx-tp-filter" data-open={open || undefined}>
      <button ref={button} type="button" id={id} className="hx-tp-row hx-tp-filter-row" aria-expanded={open} onClick={onToggle}>
        <span className="hx-tp-chevron" data-open={open || undefined}>
          {PanelIcons.chevron()}
        </span>
        <span className="hx-tp-label">{column.header}</span>
        {filter && <i className="hx-tab-dot" role="img" aria-label={tr('Active')} />}
      </button>
      {open && (
        <div className="hx-tp-filter-body">
          <FilterPanel
            key={seen.epoch}
            grid={grid}
            column={column}
            inline
            labelledBy={id}
            onApply={(f) => {
              own.current = f ?? undefined;
            }}
            onClose={() => {
              onToggle();
              button.current?.focus();
            }}
          />
        </div>
      )}
    </div>
  );
}

/** Every filterable column with its filter editor inline. */
export const FiltersToolPanel = memo(FiltersToolPanelImpl) as typeof FiltersToolPanelImpl;
