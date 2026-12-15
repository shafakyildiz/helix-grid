import type { BuiltInAggregate, AggregateFn, Column, ColumnFilter, DisplayRow, FilterModel, GroupRow, RowId, SortItem } from './types';
export declare function compileFilter(filter: ColumnFilter): (value: unknown) => boolean;
export declare function filterRows<T>(data: readonly T[], columns: Column<T>[], filters: FilterModel, quickFilter: string, quickText: (row: T) => string): Int32Array;
/**
 * Sorts row indices. Values are extracted once per row into flat arrays
 * (numbers into Float64Array) so the comparator never calls getters.
 * Nulls always sort last regardless of direction. The sort is stable.
 */
export declare function sortRows<T>(data: readonly T[], indices: Int32Array, columns: Column<T>[], sort: SortItem[]): Int32Array;
export declare const AGGREGATES: Record<BuiltInAggregate, AggregateFn>;
/** Flat display list. Numbers are source indices of data rows. */
export type DisplayEntry = number | GroupRow;
export declare function groupRows<T>(data: readonly T[], indices: Int32Array, columns: Column<T>[], groupBy: string[], collapsed: ReadonlySet<string>): DisplayEntry[];
/**
 * Read-only view of the rows to display. Data rows are materialized
 * lazily so a million-row grid does not allocate a million objects.
 */
export declare class RowModel<T> {
    private readonly data;
    private readonly getId;
    private readonly flat;
    private readonly entries;
    private readonly leafDepth;
    readonly count: number;
    private idToIndex;
    constructor(data: readonly T[], getId: (row: T, index: number) => RowId, flat: Int32Array | null, entries: DisplayEntry[] | null, leafDepth: number);
    get(i: number): DisplayRow<T> | undefined;
    /** Source data index for a display index, or -1 for group rows. */
    sourceIndex(i: number): number;
    indexOfId(id: RowId): number;
    /** Ids of all data rows (excluding groups) in display order. */
    dataIds(): RowId[];
    private dataRow;
}
//# sourceMappingURL=rowModel.d.ts.map