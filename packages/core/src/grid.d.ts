import { RowModel } from './rowModel';
import { Store } from './store';
import type { CellPosition, CellRange, Column, ColumnDef, ColumnFilter, ColumnLayout, DisplayRow, GridOptions, GridState, PinSide, RowId, SortDirection, SortItem } from './types';
export interface GridSnapshot<T> extends GridState {
    data: readonly T[];
    columns: Column<T>[];
}
export interface CellValueChange<T> {
    row: T;
    rowId: RowId;
    sourceIndex: number;
    column: Column<T>;
    oldValue: unknown;
    newValue: unknown;
    /** The row with the change applied (immutable update). */
    newRow: T;
}
export interface GridCallbacks<T> {
    onCellValueChange?: (change: CellValueChange<T>) => void;
    onStateChange?: (state: GridState) => void;
}
export declare const initialGridState: () => GridState;
/**
 * Framework-agnostic grid engine. Holds state in a single store and derives
 * the row model and column layout lazily through memoized pipeline stages:
 * filter → sort → group. Each stage recomputes only when its inputs change.
 */
export declare class Grid<T = any> {
    readonly store: Store<GridSnapshot<T>>;
    rowHeight: number;
    headerHeight: number;
    callbacks: GridCallbacks<T>;
    private getRowId;
    private defaultColumn;
    private columnDefs;
    private quickTextCache;
    private quickTextColumns;
    constructor(options: GridOptions<T>);
    get state(): GridSnapshot<T>;
    getState(): GridState;
    setData(data: readonly T[]): void;
    setColumns(defs: ColumnDef<T>[]): void;
    setGetRowId(fn: ((row: T, index: number) => RowId) | undefined): void;
    private quickText;
    private filtered;
    private sorted;
    private model;
    getRowModel(): RowModel<T>;
    private layoutMemo;
    getLayout(viewportWidth: number): ColumnLayout<T>;
    getColumn(id: string): Column<T> | undefined;
    getRowCount(): number;
    getSortDirection(colId: string): SortDirection | null;
    /** Cycles asc → desc → none. With `multi`, adds to the existing sort. */
    toggleSort(colId: string, multi?: boolean): void;
    setSort(sort: SortItem[]): void;
    setFilter(colId: string, filter: ColumnFilter | null): void;
    setQuickFilter(text: string): void;
    /** Distinct values of a column, for set filters. Capped for safety. */
    getDistinctValues(colId: string, limit?: number): unknown[];
    setGroupBy(groupBy: string[]): void;
    toggleGroup(groupId: string): void;
    setColumnWidth(colId: string, width: number): void;
    pinColumn(colId: string, side: PinSide | null): void;
    setColumnHidden(colId: string, hidden: boolean): void;
    /** Moves a column before `beforeId` (or to the end when null). */
    moveColumn(colId: string, beforeId: string | null): void;
    private currentOrder;
    isRowSelected(id: RowId): boolean;
    /** `toggle` flips one row, `single` replaces the selection, `range` extends from the anchor. */
    selectRow(id: RowId, mode?: 'toggle' | 'single' | 'range'): void;
    private selectionAnchor;
    selectAll(): void;
    clearRowSelection(): void;
    /** 'all' | 'some' | 'none' for the header checkbox. */
    getSelectAllState(): 'all' | 'some' | 'none';
    getSelectedRows(): T[];
    setFocusedCell(pos: CellPosition | null, extend?: boolean): void;
    moveFocus(dRow: number, dCol: number, extend?: boolean, viewportWidth?: number): void;
    private clampCell;
    static normalizeRange(r: CellRange): CellRange;
    /** Copies the selected range as TSV (Excel/Sheets compatible). */
    getSelectionText(viewportWidth?: number): string;
    isEditable(row: DisplayRow<T>, col: Column<T>): boolean;
    startEditing(pos: CellPosition, viewportWidth?: number): boolean;
    stopEditing(): void;
    /**
     * Applies a parsed value to a cell. The grid does not own the data: it
     * emits `onCellValueChange` with an immutably updated row. When no
     * handler is registered, it replaces the row in its own data array.
     */
    commitEdit(pos: CellPosition, text: string, viewportWidth?: number): void;
}
export declare function createGrid<T>(options: GridOptions<T>): Grid<T>;
//# sourceMappingURL=grid.d.ts.map