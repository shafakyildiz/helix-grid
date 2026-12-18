import {
  ApplicationRef, ChangeDetectionStrategy, Component, ElementRef, EventEmitter, Input, Output,
  TemplateRef, booleanAttribute, inject, type EmbeddedViewRef, type OnChanges, type OnDestroy, type SimpleChanges,
} from '@angular/core';
import { createElement, useLayoutEffect, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { flushSync } from 'react-dom';
import {
  HelixGrid, type HelixGridProps, type HelixColumn as RenderColumn, type SideBarDef as RenderSideBar,
  type CellContext, type HeaderContext, type DetailContext,
} from '@helixgrid/react';
import type { CellValueChange, ColumnDef, Grid, GridState, GroupRow, RowId, RowMove } from '@helixgrid/core';

export * from '@helixgrid/core';
export type { CellContext, HeaderContext, DetailContext, Density, EditNav, SideBarState } from '@helixgrid/react';

type Template<C> = TemplateRef<{ $implicit: C }>;
export type EditorContext<T> = Parameters<NonNullable<RenderColumn<T>['editor']>>[0];
export interface HelixColumn<T> extends ColumnDef<T> {
  children?: HelixColumn<T>[];
  cell?: Template<CellContext<T>>;
  headerCell?: Template<HeaderContext<T>>;
  editor?: Template<EditorContext<T>>;
}

export interface ToolPanelDef<T> {
  id: string;
  label: string;
  icon?: string | Template<undefined>;
  render: Template<{ grid: Grid<T> }>;
}

export interface SideBarDef<T> extends Omit<RenderSideBar<T>, 'toolPanels'> {
  toolPanels?: ('columns' | 'filters' | ToolPanelDef<T>)[];
}

// Keep the embedded view alive across updates so editors retain focus and local state.
function Outlet<C>({ app, template, value }: { app: ApplicationRef; template: Template<C>; value: C }) {
  const host = useRef<HTMLSpanElement>(null);
  const view = useRef<EmbeddedViewRef<{ $implicit: C }> | null>(null);
  useLayoutEffect(() => {
    const el = host.current!;
    const embedded = template.createEmbeddedView({ $implicit: value });
    view.current = embedded;
    app.attachView(embedded);
    el.append(...embedded.rootNodes);
    return () => {
      view.current = null;
      embedded.destroy();
      el.replaceChildren();
    };
  }, [app, template]);
  useLayoutEffect(() => {
    view.current!.context.$implicit = value;
    view.current!.detectChanges();
  });
  return createElement('span', { ref: host, style: { display: 'contents' } });
}


/** Like `booleanAttribute`, but leaves an unset input `undefined`. */
function optionalBoolean(v: unknown): boolean | undefined {
  return v == null ? undefined : v === '' || (v !== false && v !== 'false');
}
@Component({
  selector: 'helix-grid',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display:block;height:100%;min-height:0' },
  template: '',
})
export class HelixGridComponent<T> implements OnChanges, OnDestroy {
  @Input({ required: true }) data!: readonly T[];
  @Input({ required: true }) columns!: HelixColumn<T>[];
  @Input() defaultColumn?: Partial<HelixColumn<T>>;
  @Input() autoGroupColumn?: Partial<HelixColumn<T>>;
  @Input() emptyState?: string | Template<undefined>;
  @Input() groupRowRenderer?: Template<GroupRow>;
  @Input() detailRenderer?: Template<DetailContext<T>>;
  @Input() sideBar?: boolean | SideBarDef<T>;
  @Input() ariaLabel = 'Data grid';
  @Input() gridStyle?: HelixGridProps<T>['style'];
  @Input() getRowId?: HelixGridProps<T>['getRowId'];
  @Input() rowHeight?: HelixGridProps<T>['rowHeight'];
  @Input() headerHeight?: HelixGridProps<T>['headerHeight'];
  @Input() density?: HelixGridProps<T>['density'];
  @Input() theme?: HelixGridProps<T>['theme'];
  @Input({ transform: booleanAttribute }) checkboxSelection = false;
  @Input() rowSelection?: HelixGridProps<T>['rowSelection'];
  @Input() initialState?: HelixGridProps<T>['initialState'];
  @Input({ transform: booleanAttribute }) statusBar = false;
  @Input({ transform: booleanAttribute }) fillHandle = false;
  @Input({ transform: booleanAttribute }) enableCellFlash = false;
  @Input() pinnedTopRows?: readonly T[];
  @Input() pinnedBottomRows?: readonly T[];
  @Input() localeText?: Record<string,string>;
  @Input() dataSource?: HelixGridProps<T>['dataSource'];
  @Input() pageSize?: number;
  @Input() loadingMode?: HelixGridProps<T>['loadingMode'];
  @Input() quickFilter?: HelixGridProps<T>['quickFilter'];
  @Input() groupDefaultExpanded?: HelixGridProps<T>['groupDefaultExpanded'];
  @Input() isGroupOpenByDefault?: HelixGridProps<T>['isGroupOpenByDefault'];
  @Input() groupSelection?: HelixGridProps<T>['groupSelection'];
  @Input() groupDisplayType?: HelixGridProps<T>['groupDisplayType'];
  @Input() groupTotalRow?: HelixGridProps<T>['groupTotalRow'];
  @Input() grandTotalRow?: HelixGridProps<T>['grandTotalRow'];
  @Input() stickyGroupRows?: HelixGridProps<T>['stickyGroupRows'];
  @Input() clipboard?: HelixGridProps<T>['clipboard'];
  @Input() groupBy?: HelixGridProps<T>['groupBy'];
  @Input() rowClassName?: HelixGridProps<T>['rowClassName'];
  @Input() className?: HelixGridProps<T>['className'];
  @Input() overscan?: HelixGridProps<T>['overscan'];
  @Input({ transform: booleanAttribute }) striped = false;
  @Input({ transform: booleanAttribute }) pagination = false;
  @Input() paginationPageSize?: HelixGridProps<T>['paginationPageSize'];
  @Input() paginationPageSizeSelector?: HelixGridProps<T>['paginationPageSizeSelector'];
  @Input({ transform: booleanAttribute }) hideGroupedColumns = false;
  @Input({ transform: booleanAttribute }) floatingFilters = false;
  @Input() exportOptions?: HelixGridProps<T>['exportOptions'];
  @Input({ transform: optionalBoolean }) loading?: boolean;
  @Input({ transform: optionalBoolean }) columnSelection?: boolean;
  @Input() formulaFunctions?: HelixGridProps<T>['formulaFunctions'];
  @Input() editType?: HelixGridProps<T>['editType'];
  @Input() loadingAnimation?: HelixGridProps<T>['loadingAnimation'];
  @Input() loadingOverlay?: string | Template<undefined>;
  @Input() loadingText?: string;
  @Input() loadingDelay?: number;
  @Input() rowGroupPanel?: HelixGridProps<T>['rowGroupPanel'];
  @Input() getRowHeight?: HelixGridProps<T>['getRowHeight'];
  @Input() treeData?: HelixGridProps<T>['treeData'];
  @Input() detailHeight?: HelixGridProps<T>['detailHeight'];
  @Input() isRowMaster?: HelixGridProps<T>['isRowMaster'];
  @Input() masterDetailToggleColumn?: HelixGridProps<T>['masterDetailToggleColumn'];
  @Input({ transform: booleanAttribute }) rowNumbers = false;
  @Input({ transform: booleanAttribute }) rowDragging = false;
  @Output() readonly gridReady = new EventEmitter<Grid<T>>();
  @Output() readonly rowClick = new EventEmitter<T>();
  @Output() readonly rowDoubleClick = new EventEmitter<T>();
  @Output() readonly cellValueChange = new EventEmitter<CellValueChange<T>>();
  @Output() readonly cellValuesChange = new EventEmitter<CellValueChange<T>[]>();
  @Output() readonly stateChange = new EventEmitter<GridState>();
  @Output() readonly selectionChange = new EventEmitter<RowId[]>();
  @Output() readonly rowOrderChange = new EventEmitter<RowId[]>();
  @Output() readonly rowMove = new EventEmitter<RowMove>();

  grid!: Grid<T>;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly app = inject(ApplicationRef);
  private root?: Root;
  private renderedColumns!: RenderColumn<T>[];
  private autoGroup?: Partial<RenderColumn<T>>;
  private readonly ready = (grid: Grid<T> | null) => {
    if (grid && this.grid !== grid) {
      this.grid = grid;
      this.gridReady.emit(grid);
    }
  };

  private outlet<C>(template: Template<C>, value: C) {
    return createElement(Outlet<C>, { app: this.app, template, value });
  }

  private renderColumn({ cell, headerCell, editor, children, ...column }: HelixColumn<T>): RenderColumn<T> {
    return {
      ...column,
      children: children?.map(child => this.renderColumn(child)),
      ...(cell && { cell: ctx => this.outlet(cell, ctx) }),
      ...(headerCell && { headerCell: ctx => this.outlet(headerCell, ctx) }),
      ...(editor && { editor: ctx => this.outlet(editor, ctx) }),
    };
  }

  private panels(): HelixGridProps<T>['sideBar'] {
    const bar = this.sideBar;
    if (!bar || typeof bar === 'boolean') return bar;
    return {
      ...bar,
      toolPanels: bar.toolPanels?.map(panel => typeof panel === 'string' ? panel : {
        ...panel,
        icon: !panel.icon || typeof panel.icon === 'string' ? panel.icon : this.outlet(panel.icon, undefined),
        render: ctx => this.outlet(panel.render, ctx),
      }),
    };
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (typeof window === 'undefined') return;
    this.root ??= createRoot(this.host.nativeElement);
    if (changes['columns']) this.renderedColumns = this.columns.map(col => this.renderColumn(col));
    if (changes['autoGroupColumn']) this.autoGroup = this.autoGroupColumn && this.renderColumn(this.autoGroupColumn);
    const { detailRenderer, groupRowRenderer, emptyState } = this;
    const props: HelixGridProps<T> = {
      data: this.data, columns: this.renderedColumns, getRowId: this.getRowId,
      rowHeight: this.rowHeight, headerHeight: this.headerHeight, density: this.density, theme: this.theme,
      checkboxSelection: this.checkboxSelection, rowSelection: this.rowSelection, initialState: this.initialState,
      statusBar:this.statusBar, fillHandle:this.fillHandle, enableCellFlash:this.enableCellFlash,
      pinnedTopRows:this.pinnedTopRows, pinnedBottomRows:this.pinnedBottomRows, localeText:this.localeText,
      dataSource: this.dataSource, pageSize: this.pageSize, loadingMode: this.loadingMode,
      quickFilter: this.quickFilter, clipboard: this.clipboard, groupBy: this.groupBy,
      groupDisplayType: this.groupDisplayType, groupTotalRow: this.groupTotalRow, grandTotalRow: this.grandTotalRow, stickyGroupRows: this.stickyGroupRows,
      groupDefaultExpanded: this.groupDefaultExpanded, isGroupOpenByDefault: this.isGroupOpenByDefault, groupSelection: this.groupSelection, rowClassName: this.rowClassName,
      className: this.className, style: this.gridStyle, 'aria-label': this.ariaLabel,
      overscan: this.overscan, striped: this.striped, rowGroupPanel: this.rowGroupPanel,
      getRowHeight: this.getRowHeight, treeData: this.treeData, detailHeight: this.detailHeight,
      isRowMaster: this.isRowMaster, masterDetailToggleColumn: this.masterDetailToggleColumn,
      rowNumbers: this.rowNumbers, rowDragging: this.rowDragging,
      pagination: this.pagination, paginationPageSize: this.paginationPageSize,
      paginationPageSizeSelector: this.paginationPageSizeSelector, hideGroupedColumns: this.hideGroupedColumns, floatingFilters: this.floatingFilters, exportOptions: this.exportOptions,
      columnSelection: this.columnSelection, formulaFunctions: this.formulaFunctions, editType: this.editType, loading: this.loading, loadingAnimation: this.loadingAnimation, loadingText: this.loadingText, loadingDelay: this.loadingDelay,
      loadingOverlay: !this.loadingOverlay || typeof this.loadingOverlay === 'string' ? this.loadingOverlay : this.outlet(this.loadingOverlay, undefined),
      defaultColumn: this.defaultColumn && this.renderColumn(this.defaultColumn),
      autoGroupColumn: this.autoGroup, sideBar: this.panels(),
      detailRenderer: detailRenderer && (ctx => this.outlet(detailRenderer, ctx)),
      groupRowRenderer: groupRowRenderer && (row => this.outlet(groupRowRenderer, row)),
      emptyState: !emptyState || typeof emptyState === 'string' ? emptyState : this.outlet(emptyState, undefined),
      gridRef: this.ready,
      onRowClick: row => this.rowClick.emit(row),
      onRowDoubleClick: row => this.rowDoubleClick.emit(row),
      onCellValueChange: this.cellValueChange.observed ? change => this.cellValueChange.emit(change) : undefined,
      onCellValuesChange: this.cellValuesChange.observed ? changes => this.cellValuesChange.emit(changes) : undefined,
      onSelectionChange: ids => this.selectionChange.emit(ids),
      onStateChange: state => this.stateChange.emit(state),
      onRowOrderChange: this.rowOrderChange.observed ? ids => this.rowOrderChange.emit(ids) : undefined,
      onRowMove: this.rowMove.observed ? move => this.rowMove.emit(move) : undefined,
    };
    flushSync(() => this.root!.render(createElement(HelixGrid<T>, props)));
  }

  ngOnDestroy(): void {
    this.root?.unmount();
    if (this.grid) this.grid.callbacks = {};
  }
}
