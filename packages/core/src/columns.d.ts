import type { Column, ColumnDef, ColumnLayout, GridState } from './types';
export declare const DEFAULT_COL_WIDTH = 160;
export declare const DEFAULT_MIN_WIDTH = 48;
export declare function getPath(obj: unknown, path: string): unknown;
export declare function setPath<T>(obj: T, path: string, value: unknown): T;
export declare function resolveColumns<T>(defs: ColumnDef<T>[], defaults?: Partial<ColumnDef<T>>): Column<T>[];
export declare function humanize(id: string): string;
export declare function clamp(v: number, min: number, max: number): number;
/**
 * Applies user state (order, width, pin, hidden) and flex sizing, then
 * splits columns into left / center / right regions with offsets.
 */
export declare function computeLayout<T>(columns: Column<T>[], state: Pick<GridState, 'columnOrder' | 'columnWidths' | 'columnPinned' | 'columnHidden'>, viewportWidth: number): ColumnLayout<T>;
//# sourceMappingURL=columns.d.ts.map