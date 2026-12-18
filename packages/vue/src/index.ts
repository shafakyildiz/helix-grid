import {
  Teleport, computed, defineComponent, h, onBeforeUnmount, onMounted, onUpdated,
  shallowReactive, type SetupContext, type VNodeChild,
} from 'vue';
import { createElement, useLayoutEffect, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { flushSync } from 'react-dom';
import {
  HelixGrid as Renderer, type HelixGridProps as RendererProps,
  type HelixColumn as RendererColumn, type Grid, type SideBarDef as RendererSideBar,
} from '@helixgrid/react';

export * from '@helixgrid/core';
export type { CellContext, HeaderContext, DetailContext, Density, EditNav, SideBarState } from '@helixgrid/react';

type VueRenderer<F> = F extends (ctx: infer C) => unknown ? (ctx: C) => VNodeChild : never;
type Renderers<C, K extends keyof C> = Omit<C, K> & { [P in K]?: VueRenderer<C[P]> };
export type HelixColumn<T = any> = Omit<Renderers<RendererColumn<T>, 'cell' | 'headerCell' | 'editor'>,'children'> & {children?: HelixColumn<T>[]};
export interface ToolPanelDef<T> {
  id: string;
  label: string;
  icon?: VNodeChild;
  render: (ctx: { grid: Grid<T> }) => VNodeChild;
}
export interface SideBarDef<T> extends Omit<RendererSideBar<T>, 'toolPanels'> {
  toolPanels?: ('columns' | 'filters' | ToolPanelDef<T>)[];
}
export type HelixGridProps<T> = Omit<Renderers<RendererProps<T>, 'detailRenderer' | 'groupRowRenderer'>,
  'columns' | 'autoGroupColumn' | 'defaultColumn' | 'sideBar' | 'emptyState' | 'loadingOverlay' | 'gridRef' |
  'style' | 'aria-label' | 'onRowClick' | 'onRowDoubleClick'> & {
  columns: HelixColumn<T>[];
  defaultColumn?: Partial<HelixColumn<T>>;
  autoGroupColumn?: Partial<HelixColumn<T>>;
  sideBar?: boolean | SideBarDef<T>;
  emptyState?: VNodeChild;
  /** Custom loading content; the `loading` slot does the same. */
  loadingOverlay?: VNodeChild;
  ariaLabel?: string;
  onGridReady?: (grid: Grid<T>) => void;
  onRowClick?: (row: T) => void;
  onRowDoubleClick?: (row: T) => void;
};

// Keep Vue content in the original component tree so slots inherit provide/inject,
// reactive dependencies and lifecycle even as rows recycle.
function createPortals() {
  let nextId = 0;
  const keys = new WeakMap<HTMLElement, number>();
  const targets = shallowReactive(new Map<HTMLElement, () => VNodeChild>());
  const Portals = defineComponent(() => () =>
    Array.from(targets, ([to, content]) => h(Teleport, { to, key: keys.get(to) }, [content()])));
  function Target({ content }: { content: () => VNodeChild }) {
    const ref = useRef<HTMLSpanElement>(null);
    useLayoutEffect(() => {
      const el = ref.current!;
      if (!keys.has(el)) keys.set(el, nextId++);
      targets.set(el, content);
      return () => { targets.delete(el); };
    }, [content]);
    return createElement('span', { ref, style: { display: 'contents' } });
  }
  function bridge<C>(fn?: (ctx: C) => VNodeChild) {
    return fn && ((ctx: C) => createElement(Target, { content: () => fn(ctx) }));
  }
  return { Portals, bridge };
}

export const HelixGrid = defineComponent(
  <T,>(props: HelixGridProps<T>, { expose, slots }: SetupContext) => {
    const { Portals, bridge } = createPortals();
    let root: Root;
    let host: HTMLElement;
    let grid: Grid<T> | null = null;
    expose({ get grid() { return grid; } });
    const gridRef = (instance: Grid<T> | null) => {
      grid = instance;
      if (instance) props.onGridReady?.(instance);
    };

    function column(col: HelixColumn<T>, useSlots = false): RendererColumn<T> {
      const { cell, headerCell, editor, children, ...base } = col;
      const result: RendererColumn<T> = base;
      if (children) result.children = children.map(child => column(child, useSlots));
      if (cell || (useSlots && slots.cell)) result.cell = bridge(cell ?? slots.cell);
      if (headerCell || (useSlots && slots.header)) result.headerCell = bridge(headerCell ?? slots.header);
      if (editor || (useSlots && slots.editor)) result.editor = bridge(editor ?? slots.editor);
      return result;
    }
    const columns = computed(() => props.columns.map(c => column(c, true)));
    const autoGroup = computed(() => props.autoGroupColumn && column(props.autoGroupColumn));
    const defaults = computed(() => props.defaultColumn && column(props.defaultColumn));
    function update() {
      const { sideBar, onRowClick, onRowDoubleClick, emptyState, loadingOverlay, ...rest } = props;
      // Vue's generic setup overload uses a prop-name array, so a bare flag
      // arrives as an empty string rather than a coerced Boolean.
      const flag = <V,>(value: V | '') => value === '' ? true : value;
      const options: RendererProps<T> = {
        ...rest, checkboxSelection: flag(props.checkboxSelection), striped: flag(props.striped),
        statusBar: flag(props.statusBar), fillHandle: flag(props.fillHandle), enableCellFlash: flag(props.enableCellFlash),
        rowNumbers: flag(props.rowNumbers), rowDragging: flag(props.rowDragging),
        pagination: flag(props.pagination), columnSelection: flag(props.columnSelection), loading: flag(props.loading), hideGroupedColumns: flag(props.hideGroupedColumns), floatingFilters: flag(props.floatingFilters),
        gridRef, columns: columns.value, autoGroupColumn: autoGroup.value,
        defaultColumn: defaults.value, 'aria-label': props.ariaLabel,
        onRowClick: onRowClick && (row => onRowClick(row)),
        onRowDoubleClick: onRowDoubleClick && (row => onRowDoubleClick(row)),
        detailRenderer: bridge(props.detailRenderer ?? slots.detail),
        groupRowRenderer: bridge(props.groupRowRenderer ?? slots.group),
        emptyState: slots.empty || emptyState != null
          ? bridge(() => slots.empty?.() ?? emptyState)!(undefined) : undefined,
        loadingOverlay: slots.loading || loadingOverlay != null
          ? bridge(() => slots.loading?.() ?? loadingOverlay)!(undefined) : undefined,
        sideBar: typeof sideBar === 'object' ? {
          ...sideBar,
          toolPanels: sideBar.toolPanels?.map(p => typeof p === 'string' ? p : {
            ...p, render: bridge(p.render)!,
            icon: p.icon == null ? undefined : bridge(() => p.icon)!(undefined),
          }),
        } : flag(sideBar),
      };
      flushSync(() => root.render(createElement(Renderer<T>, options)));
    }
    onMounted(() => {
      root = createRoot(host);
      update();
    });
    onUpdated(update);
    onBeforeUnmount(() => root?.unmount());
    return () => h('div', { style: { height: '100%', minHeight: 0 } }, [
      h('div', { ref: el => { host = el as HTMLElement; }, style: { height: '100%' } }),
      h(Portals),
    ]);
  },
  {
    name: 'HelixGrid',
    props: [
      'data', 'columns', 'getRowId', 'rowHeight', 'headerHeight', 'density', 'theme',
      'statusBar', 'fillHandle', 'enableCellFlash', 'pinnedTopRows', 'pinnedBottomRows', 'localeText',
      'checkboxSelection', 'rowSelection', 'defaultColumn', 'initialState', 'quickFilter', 'dataSource', 'pageSize', 'loadingMode',
      'clipboard', 'groupDisplayType', 'groupTotalRow', 'grandTotalRow', 'stickyGroupRows',
      'groupBy', 'groupSelection', 'groupDefaultExpanded', 'isGroupOpenByDefault',  'onCellValueChange', 'onCellValuesChange', 'onSelectionChange', 'onStateChange',
      'onRowClick', 'onRowDoubleClick', 'onGridReady', 'emptyState', 'rowClassName', 'className',
      'ariaLabel', 'overscan', 'striped', 'sideBar', 'rowGroupPanel', 'groupRowRenderer',
      'getRowHeight', 'treeData', 'autoGroupColumn', 'detailRenderer', 'detailHeight', 'isRowMaster',
      'masterDetailToggleColumn', 'rowNumbers', 'rowDragging', 'onRowOrderChange', 'onRowMove',
      'pagination', 'paginationPageSize', 'paginationPageSizeSelector', 'hideGroupedColumns', 'floatingFilters', 'exportOptions',
      'columnSelection', 'formulaFunctions', 'editType', 'loading', 'loadingAnimation', 'loadingOverlay', 'loadingText', 'loadingDelay',
    ],
  },
);
