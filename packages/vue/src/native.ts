import { defineComponent, h, onBeforeUnmount, onMounted, ref, shallowRef, watch, type SetupContext } from 'vue';
import {
  Grid, MAX_SCROLL_HEIGHT, columnRange, scrollScale,
  type ColumnSlot, type DisplayRow, type GridOptions, type GridState,
} from '@helixgrid/core';

export type { ColumnDef, GridState, RowId } from '@helixgrid/core';

export interface HelixGridProps<T> extends Pick<GridOptions<T>, 'data' | 'columns' | 'getRowId' | 'initialState' | 'rowHeight' | 'headerHeight'> {
  theme?: 'light' | 'dark' | 'auto';
  quickFilter?: string;
  rowSelection?: false | 'single' | 'multiple';
  overscan?: number;
  ariaLabel?: string;
  onRowClick?: (row: T) => void;
  onStateChange?: (state: GridState) => void;
}

const px = (value: number) => value + 'px';

export const HelixGrid = defineComponent(
  <T,>(props: HelixGridProps<T>, { expose, slots }: SetupContext) => {
    const grid = new Grid<T>(props);
    expose({ grid });
    const snapshot = shallowRef(grid.state);
    const unsubscribe = grid.store.subscribe(() => {
      snapshot.value = grid.state;
      props.onStateChange?.(grid.getGridState());
    });
    watch(() => props.data, data => grid.setData(data));
    watch(() => props.columns, columns => grid.setColumns(columns));
    watch(() => props.quickFilter, (text, previous) => {
      if (text != null || previous != null) grid.setQuickFilter(text ?? '');
    }, { immediate: true });

    const viewport = ref<HTMLElement>();
    const width = ref(0);
    const height = ref(0);
    const top = ref(0);
    const left = ref(0);
    let observer: ResizeObserver | undefined;
    function measure() {
      width.value = viewport.value!.clientWidth;
      height.value = viewport.value!.clientHeight;
    }
    onMounted(() => {
      measure();
      if (typeof ResizeObserver !== 'undefined') {
        observer = new ResizeObserver(measure);
        observer.observe(viewport.value!);
      }
    });
    onBeforeUnmount(() => {
      unsubscribe();
      observer?.disconnect();
    });

    return () => {
      const state = snapshot.value;
      grid.setGetRowId(props.getRowId);
      grid.rowHeight = props.rowHeight ?? 36;
      grid.headerHeight = props.headerHeight ?? 40;
      const layout = grid.getLayout(width.value);
      const model = grid.getRowModel();
      const heights = grid.getHeightIndex();
      const bodyHeight = Math.max(0, height.value - grid.headerHeight);
      const scale = scrollScale(heights.total, bodyHeight);
      const domHeight = Math.min(MAX_SCROLL_HEIGHT, heights.total);
      const y = Math.min(top.value, Math.max(0, domHeight - bodyHeight));
      const range = heights.range(y * scale, bodyHeight, props.overscan ?? 8);
      const center = columnRange(layout.center, left.value, width.value - layout.leftWidth - layout.rightWidth, 2);
      const regions = [
        ['left', layout.leftWidth, layout.left],
        ['center', layout.centerWidth, layout.center.slice(center.start, center.end)],
        ['right', layout.rightWidth, layout.right],
      ] as const;

      const indices = new Map(layout.ordered.map((column, index) => [column, index + 1]));
      function cell({ column, width, left }: ColumnSlot<T>, row?: DisplayRow<T>) {
        const align = column.align === 'center' ? 'hx-centered' : column.align === 'right' ? 'hx-right' : '';
        const common = { 'aria-colindex': indices.get(column), key: column.id, style: { width: px(width), left: px(left) } };
        if (!row) {
          const dir = state.sort.find(s => s.colId === column.id)?.dir;
          const sort = (event: MouseEvent | KeyboardEvent) => {
            if (column.sortable) grid.toggleSort(column.id, event.shiftKey);
          };
          return h('div', {
            ...common, role: 'columnheader', tabindex: column.sortable ? 0 : undefined,
            class: ['hx-header-cell', align, { 'hx-sortable': column.sortable, 'hx-sorted': dir }],
            'aria-sort': dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : undefined,
            onClick: sort,
            onKeydown(event: KeyboardEvent) {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                sort(event);
              }
            },
          }, [h('span', { class: 'hx-header-label' }, column.header), dir ? (dir === 'asc' ? '↑' : '↓') : '']);
        }
        const attrs = { ...common, class: ['hx-cell', align], role: 'gridcell' };
        if (row.kind === 'group') {
          return h('div', attrs, column === layout.ordered[0] ? [
            h('button', {
              type: 'button', 'aria-expanded': row.expanded, onClick: () => grid.toggleGroup(row.id),
            }, (row.expanded ? '− ' : '+ ') + String(row.value) + ' (' + row.count + ')'),
          ] : String(row.aggregates[column.id] ?? ''));
        }
        const value = column.getValue(row.data);
        const formatted = column.format(value, row.data);
        return h('div', attrs, slots.cell?.({ row: row.data, column, value, formatted, grid }) ?? formatted);
      }

      function renderRegions(row?: DisplayRow<T>) {
        return regions.map(([side, size, columns]) => h('div', {
          key: side, class: 'hx-region hx-region-' + side, style: { width: px(size) },
        }, columns.map(slot => cell(slot, row))));
      }

      const rowWidth = px(layout.totalWidth);
      const rows = [];
      for (let i = range.start; i < range.end; i++) {
        const row = model.get(i)!;
        const selected = grid.isRowSelected(row.id);
        rows.push(h('div', {
          key: row.id, role: 'row', 'aria-rowindex': i + 2,
          'aria-selected': props.rowSelection ? selected : undefined,
          class: ['hx-row', { 'hx-selected': selected }],
          style: { width: rowWidth, height: px(heights.baseHeight(i)), top: px(heights.offset(i) + y * (1 - scale)) },
          onClick(event: MouseEvent) {
            if (row.kind !== 'data') return;
            if (props.rowSelection) grid.selectRow(row.id, props.rowSelection === 'single' ? 'single' : event.shiftKey ? 'range' : 'toggle');
            props.onRowClick?.(row.data);
          },
        }, renderRegions(row)));
      }
      return h('div', { class: 'hx-root', 'data-theme': props.theme === 'auto' ? undefined : props.theme ?? 'light' }, [
        h('div', {
          class: 'hx-viewport', ref: viewport, role: 'grid', tabindex: 0,
          'aria-label': props.ariaLabel, 'aria-rowcount': model.count + 1, 'aria-colcount': layout.ordered.length,
          onScroll() {
            top.value = viewport.value!.scrollTop;
            left.value = viewport.value!.scrollLeft;
          },
        }, [
          h('div', { class: 'hx-header', role: 'row', style: { width: rowWidth, height: px(grid.headerHeight) } }, renderRegions()),
          h('div', { class: 'hx-body', style: { width: rowWidth, height: px(domHeight) } }, rows),
          model.count ? null : h('div', { class: 'hx-empty', style: { top: px(grid.headerHeight) } }, slots.empty?.() ?? 'No rows'),
        ]),
      ]);
    };
  },
  {
    name: 'HelixGrid',
    props: ['data', 'columns', 'getRowId', 'initialState', 'rowHeight', 'headerHeight', 'theme', 'quickFilter',
      'rowSelection', 'overscan', 'ariaLabel', 'onRowClick', 'onStateChange'],
  },
);
