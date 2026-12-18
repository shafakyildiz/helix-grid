import {
  ApplicationRef, ChangeDetectionStrategy, Component, ElementRef, EventEmitter, Input, Output,
  TemplateRef, booleanAttribute, inject, type OnChanges, type OnDestroy,
} from '@angular/core';
import { mountGrid, type DomOptions, type NativeContext, type NativeRenderer } from '@helixgrid/dom';
import type { CellValueChange, ColumnDef, Grid, GridState, RowId, RowMove } from '@helixgrid/core';
export * from '@helixgrid/core';
export type { NativeContext } from '@helixgrid/dom';

type Template<T> = TemplateRef<{ $implicit: NativeContext<T> }>;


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
  @Input({ required: true }) columns!: ColumnDef<T>[];
  @Input() defaultColumn?: DomOptions<T>['defaultColumn'];
  @Input() autoGroupColumn?: DomOptions<T>['autoGroupColumn'];
  @Input() ariaLabel?: DomOptions<T>['ariaLabel'];
  @Input() getRowId?: DomOptions<T>['getRowId'];
  @Input() rowHeight?: DomOptions<T>['rowHeight'];
  @Input() headerHeight?: DomOptions<T>['headerHeight'];
  @Input() theme?: DomOptions<T>['theme'];
  @Input() rowSelection?: DomOptions<T>['rowSelection'];
  @Input() initialState?: DomOptions<T>['initialState'];
  @Input() dataSource?: DomOptions<T>['dataSource'];
  @Input() pageSize?: DomOptions<T>['pageSize'];
  @Input() loadingMode?: DomOptions<T>['loadingMode'];
  @Input() quickFilter?: DomOptions<T>['quickFilter'];
  @Input() groupDefaultExpanded?: DomOptions<T>['groupDefaultExpanded'];
  @Input() isGroupOpenByDefault?: DomOptions<T>['isGroupOpenByDefault'];
  @Input() groupSelection?: DomOptions<T>['groupSelection'];
  @Input() groupDisplayType?: DomOptions<T>['groupDisplayType'];
  @Input() groupTotalRow?: DomOptions<T>['groupTotalRow'];
  @Input() grandTotalRow?: DomOptions<T>['grandTotalRow'];
  @Input() stickyGroupRows?: DomOptions<T>['stickyGroupRows'];
  @Input() clipboard?: DomOptions<T>['clipboard'];
  @Input() groupBy?: DomOptions<T>['groupBy'];
  @Input() overscan?: DomOptions<T>['overscan'];
  @Input() getRowHeight?: DomOptions<T>['getRowHeight'];
  @Input() treeData?: DomOptions<T>['treeData'];
  @Input() detailHeight?: DomOptions<T>['detailHeight'];
  @Input() isRowMaster?: DomOptions<T>['isRowMaster'];
  @Input() pinnedTopRows?: DomOptions<T>['pinnedTopRows'];
  @Input() pinnedBottomRows?: DomOptions<T>['pinnedBottomRows'];
  @Input() localeText?: DomOptions<T>['localeText'];
  @Input({ transform: booleanAttribute }) checkboxSelection = false;
  @Input({ transform: booleanAttribute }) striped = false;
  @Input({ transform: booleanAttribute }) rowNumbers = false;
  @Input({ transform: booleanAttribute }) rowDragging = false;
  @Input({ transform: booleanAttribute }) sideBar = false;
  @Input({ transform: booleanAttribute }) statusBar = false;
  @Input({ transform: booleanAttribute }) fillHandle = false;
  @Input({ transform: booleanAttribute }) enableCellFlash = false;
  @Input({ transform: booleanAttribute }) pagination = false;
  @Input() paginationPageSize?: DomOptions<T>['paginationPageSize'];
  @Input() paginationPageSizeSelector?: DomOptions<T>['paginationPageSizeSelector'];
  @Input({ transform: booleanAttribute }) hideGroupedColumns = false;
  @Input({ transform: booleanAttribute }) floatingFilters = false;
  @Input() exportOptions?: DomOptions<T>['exportOptions'];
  @Input({ transform: optionalBoolean }) loading?: boolean;
  @Input({ transform: optionalBoolean }) columnSelection?: boolean;
  @Input() formulaFunctions?: DomOptions<T>['formulaFunctions'];
  @Input() editType?: DomOptions<T>['editType'];
  @Input() loadingAnimation?: DomOptions<T>['loadingAnimation'];
  @Input() loadingOverlay?: Template<T>;
  @Input() loadingText?: string;
  @Input() cell?: Template<T>;
  @Input() headerCell?: Template<T>;
  @Input() editor?: Template<T>;
  @Input() emptyState?: Template<T>;
  @Input() toolPanel?: Template<T>;
  @Input() detailRenderer?: Template<T>;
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
  private mounted?: ReturnType<typeof mountGrid<T>>;

  private outlet(template?: Template<T>): NativeRenderer<T> | undefined {
    if (!template) return;
    return (host, context) => {
      const view = template.createEmbeddedView({ $implicit:context });
      this.app.attachView(view);
      host.append(...view.rootNodes);
      view.detectChanges();
      return () => view.destroy();
    };
  }

  ngOnChanges() {
    if (typeof window === 'undefined') return;
    const options: DomOptions<T> = {
      data: this.data, columns: this.columns,
      defaultColumn: this.defaultColumn,
      autoGroupColumn: this.autoGroupColumn,
      ariaLabel: this.ariaLabel,
      getRowId: this.getRowId,
      rowHeight: this.rowHeight,
      headerHeight: this.headerHeight,
      theme: this.theme,
      rowSelection: this.rowSelection,
      initialState: this.initialState,
      dataSource: this.dataSource,
      pageSize: this.pageSize,
      loadingMode: this.loadingMode,
      quickFilter: this.quickFilter,
      clipboard: this.clipboard, groupBy: this.groupBy,
      groupDisplayType: this.groupDisplayType, groupTotalRow: this.groupTotalRow, grandTotalRow: this.grandTotalRow, stickyGroupRows: this.stickyGroupRows,
      groupDefaultExpanded: this.groupDefaultExpanded, isGroupOpenByDefault: this.isGroupOpenByDefault, groupSelection: this.groupSelection,
      overscan: this.overscan,
      getRowHeight: this.getRowHeight,
      treeData: this.treeData,
      detailHeight: this.detailHeight,
      isRowMaster: this.isRowMaster,
      pinnedTopRows: this.pinnedTopRows,
      pinnedBottomRows: this.pinnedBottomRows,
      localeText: this.localeText,
      checkboxSelection: this.checkboxSelection,
      striped: this.striped,
      rowNumbers: this.rowNumbers,
      rowDragging: this.rowDragging,
      sideBar: this.sideBar,
      statusBar: this.statusBar,
      fillHandle: this.fillHandle,
      enableCellFlash: this.enableCellFlash,
      pagination: this.pagination,
      paginationPageSize: this.paginationPageSize,
      paginationPageSizeSelector: this.paginationPageSizeSelector,
      hideGroupedColumns: this.hideGroupedColumns,
      floatingFilters: this.floatingFilters,
      exportOptions: this.exportOptions,
      loading: this.loading,
      columnSelection: this.columnSelection,
      formulaFunctions: this.formulaFunctions,
      editType: this.editType,
      loadingAnimation: this.loadingAnimation,
      loadingText: this.loadingText,
      loadingOverlay: this.outlet(this.loadingOverlay),
      cell: this.outlet(this.cell),
      headerCell: this.outlet(this.headerCell),
      editor: this.outlet(this.editor),
      emptyState: this.outlet(this.emptyState),
      toolPanel: this.outlet(this.toolPanel),
      detailRenderer: this.outlet(this.detailRenderer),
      onRowClick: row => this.rowClick.emit(row),
      onRowDoubleClick: row => this.rowDoubleClick.emit(row),
      onCellValueChange: this.cellValueChange.observed ? change => this.cellValueChange.emit(change) : undefined,
      onCellValuesChange: this.cellValuesChange.observed ? changes => this.cellValuesChange.emit(changes) : undefined,
      onSelectionChange: ids => this.selectionChange.emit(ids),
      onStateChange: state => this.stateChange.emit(state),
      onRowOrderChange: this.rowOrderChange.observed ? ids => this.rowOrderChange.emit(ids) : undefined,
      onRowMove: this.rowMove.observed ? move => this.rowMove.emit(move) : undefined,
    };
    if (this.mounted) this.mounted.update(options);
    else {
      this.mounted = mountGrid(this.host.nativeElement, options);
      this.grid = this.mounted.grid;
      this.gridReady.emit(this.grid);
    }
  }

  ngOnDestroy() { this.mounted?.destroy(); }
}
