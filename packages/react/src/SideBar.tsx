import { useText } from './locale';
import { useId, useRef, useState, type ReactNode } from 'react';
import type { Grid } from '@helixgrid/core';
import { ColumnsToolPanel } from './ColumnsToolPanel';
import { FiltersToolPanel } from './FiltersToolPanel';
import { useGridState } from './hooks';
import { PanelIcons } from './panelIcons';

export interface ToolPanelDef<T = any> {
  /** Unique id, used by `defaultToolPanel`. */
  id: string;
  label: string;
  /** 16px icon. */
  icon?: ReactNode;
  render: (ctx: { grid: Grid<T> }) => ReactNode;
}

/** Side bar UI state, e.g. to persist next to `grid.getState()`. */
export interface SideBarState {
  openPanel: string | null;
  width: number;
}

export interface SideBarDef<T = any> {
  /** Panels in tab order. Default `['columns', 'filters']`. */
  toolPanels?: ('columns' | 'filters' | ToolPanelDef<T>)[];
  /** Id of the panel that is open initially. Closed when omitted. */
  defaultToolPanel?: string | null;
  position?: 'left' | 'right';
  /** Initial panel width in px. Default 272. */
  width?: number;
  /** Called when a panel opens or closes, and when a resize ends. */
  onChange?: (state: SideBarState) => void;
}

const MIN_WIDTH = 200;
const MAX_WIDTH = 600;
const clampWidth = (w: number) => Math.round(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, w)));

export const sideBarPosition = (sideBar: boolean | SideBarDef | undefined): 'left' | 'right' | undefined =>
  sideBar ? ((sideBar === true ? undefined : sideBar.position) ?? 'right') : undefined;

const BUILT_IN: Record<'columns' | 'filters', ToolPanelDef> = {
  columns: { id: 'columns', label: 'Columns', icon: PanelIcons.columns(), render: ({ grid }) => <ColumnsToolPanel grid={grid} /> },
  filters: { id: 'filters', label: 'Filters', icon: PanelIcons.filter(), render: ({ grid }) => <FiltersToolPanel grid={grid} /> },
};

export function SideBar<T>({ grid, sideBar }: { grid: Grid<T>; sideBar: true | SideBarDef<T> }) {
  const tr = useText();
  const def: SideBarDef<T> = sideBar === true ? {} : sideBar;
  const position = sideBarPosition(sideBar)!;
  const panels: ToolPanelDef<T>[] = (def.toolPanels ?? ['columns', 'filters']).map((p) => (typeof p === 'string' ? { ...BUILT_IN[p], label: tr(BUILT_IN[p].label) } : p));
  const [wanted, setWanted] = useState<string | null>(def.defaultToolPanel ?? null);
  const open = panels.some((p) => p.id === wanted) ? wanted : null;
  const [width, setWidth] = useState(() => clampWidth(def.width ?? 272));
  const [resizing, setResizing] = useState(false);
  // Panels mount on first open and stay mounted, so search and expansion survive.
  const [visited, setVisited] = useState<ReadonlySet<string>>(() => new Set(wanted ? [wanted] : []));
  const hasFilters = useGridState(grid, (s) => Object.keys(s.filters).length > 0);
  const tabsRef = useRef<HTMLDivElement>(null);
  const uid = useId();

  const toggle = (id: string) => {
    const next = open === id ? null : id;
    setWanted(next);
    if (next && !visited.has(next)) setVisited(new Set(visited).add(next));
    def.onChange?.({ openPanel: next, width });
  };

  const resizeTo = (w: number, done: boolean) => {
    const next = clampWidth(w);
    setWidth(next);
    if (done) def.onChange?.({ openPanel: open, width: next });
  };

  const onResizeStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const startX = e.clientX;
    let w = width;
    setResizing(true);
    document.documentElement.classList.add('hx-resizing');
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      w = width + (position === 'right' ? -dx : dx);
      resizeTo(w, false);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      document.documentElement.classList.remove('hx-resizing');
      setResizing(false);
      resizeTo(w, true);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  const onTabKey = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const tabs = [...tabsRef.current!.querySelectorAll<HTMLElement>('button')];
    const i = tabs.indexOf(document.activeElement as HTMLElement);
    e.preventDefault();
    tabs[(i + (e.key === 'ArrowDown' ? 1 : -1) + tabs.length) % tabs.length]?.focus();
  };

  return (
    <div className="hx-sidebar" data-open={open ? true : undefined} data-resizing={resizing || undefined}>
      <div className="hx-sidebar-panel" style={{ width: open ? width : 0 }} inert={!open}>
        <div className="hx-sidebar-inner" style={{ width }}>
          {panels
            .filter((p) => p.id === open || visited.has(p.id))
            .map((p) => (
              <section key={p.id} id={`${uid}-${p.id}`} className="hx-tool-panel" aria-label={p.label} hidden={p.id !== open}>
                {p.render({ grid })}
              </section>
            ))}
        </div>
        <div
          className="hx-sidebar-resize"
          role="separator"
          aria-orientation="vertical"
          aria-label={tr('Resize side bar')}
          aria-valuenow={width}
          aria-valuemin={MIN_WIDTH}
          aria-valuemax={MAX_WIDTH}
          tabIndex={0}
          onPointerDown={onResizeStart}
          onKeyDown={(e) => {
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
            e.preventDefault();
            resizeTo(width + ((e.key === 'ArrowLeft') === (position === 'right') ? 16 : -16), true);
          }}
        />
      </div>
      <div ref={tabsRef} className="hx-sidebar-tabs" role="toolbar" aria-label={tr('Tool panels')} aria-orientation="vertical" onKeyDown={onTabKey}>
        {panels.map((p) => (
          <button
            key={p.id}
            type="button"
            className="hx-sidebar-tab"
            aria-expanded={open === p.id}
            aria-controls={visited.has(p.id) ? `${uid}-${p.id}` : undefined}
            onClick={() => toggle(p.id)}
          >
            {p.icon ?? PanelIcons.panel()}
            <span>{p.label}</span>
            {p.id === 'filters' && hasFilters && <i className="hx-tab-dot" role="img" aria-label={tr('Filters active')} />}
          </button>
        ))}
      </div>
    </div>
  );
}
