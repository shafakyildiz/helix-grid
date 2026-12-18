import { Teleport, defineComponent, h, onBeforeUnmount, onMounted, onUpdated, ref, shallowReactive,
  type SetupContext, type Slot } from 'vue';
import { mountGrid, type DomOptions, type Grid, type NativeContext, type NativeRenderer } from '@helixgrid/dom';

export * from '@helixgrid/core';
export type { NativeContext } from '@helixgrid/dom';

export type HelixGridProps<T> = DomOptions<T> & { onGridReady?: (grid: Grid<T>) => void };

export const HelixGrid = defineComponent(
  <T,>(props: HelixGridProps<T>, { expose, slots }: SetupContext) => {
    const host = ref<HTMLDivElement>();
    let mounted: ReturnType<typeof mountGrid<T>> | undefined;
    expose({ get grid() { return mounted?.grid; } });

    // Keep slot component scopes inside this app and release teleports as rows recycle.
    let id = 0;
    const portals = shallowReactive(new Map<number, { host: HTMLElement; slot: Slot; ctx: NativeContext<T> }>());
    const Content = defineComponent(() => () => Array.from(portals, ([key, entry]) =>
      h(Teleport, { key, to:entry.host }, entry.slot(entry.ctx))));
    function outlet(slot?: Slot): NativeRenderer<T> | undefined {
      if (!slot) return;
      return (host, ctx) => {
        const key = id++;
        portals.set(key, {host, slot, ctx});
        return () => { portals.delete(key); };
      };
    }
    function options(): DomOptions<T> {
      const result = { ...props };
      for (const name of ['striped','rowDragging','checkboxSelection','rowNumbers','sideBar','statusBar','fillHandle','enableCellFlash','pagination','hideGroupedColumns','floatingFilters','columnSelection'] as const) {
        if ((result[name] as unknown) === '') result[name] = true;
      }
      return {
        ...result,
        headerCell: outlet(slots.header) ?? props.headerCell,
        emptyState: outlet(slots.empty) ?? props.emptyState,
        loadingOverlay: outlet(slots.loading) ?? props.loadingOverlay,
        loading: (props.loading as unknown) === '' ? true : props.loading,
        toolPanel: outlet(slots.panel) ?? props.toolPanel,
        detailRenderer: outlet(slots.detail) ?? props.detailRenderer,
        cell: outlet(slots.cell) ?? props.cell,
        editor: outlet(slots.editor) ?? props.editor,
      };
    }
    onMounted(() => {
      mounted = mountGrid(host.value!, options());
      props.onGridReady?.(mounted.grid);
    });
    onUpdated(() => mounted?.update(options()));
    onBeforeUnmount(() => mounted?.destroy());
    return () => h('div', {style:{height:'100%', minHeight:0}}, [
      h('div',{ref:host, style:{height:'100%'}}), h(Content),
    ]);
  },
  {
    name: 'HelixGrid',
    props: [
      'data','columns','getRowId','initialState','rowHeight','headerHeight','theme','quickFilter','rowSelection',
      'overscan','ariaLabel','onRowClick','onRowDoubleClick','onStateChange','onSelectionChange','onGridReady',
      'onCellValueChange','onCellValuesChange','onRowOrderChange','onRowMove','clipboard', 'groupDisplayType', 'groupTotalRow', 'grandTotalRow', 'stickyGroupRows',
      'groupBy', 'groupSelection', 'groupDefaultExpanded', 'isGroupOpenByDefault', 'treeData','autoGroupColumn',
      'defaultColumn','getRowHeight','striped','rowNumbers','rowDragging','checkboxSelection','sideBar','statusBar',
      'dataSource','pageSize','loadingMode','cell','editor','headerCell','emptyState','detailRenderer','detailHeight',
      'isRowMaster','toolPanel','fillHandle','pinnedTopRows','pinnedBottomRows','enableCellFlash','localeText',
      'pagination','paginationPageSize','paginationPageSizeSelector','hideGroupedColumns','floatingFilters','exportOptions',
      'columnSelection','formulaFunctions','editType','loading','loadingAnimation','loadingOverlay','loadingText',
    ],
  },
);
