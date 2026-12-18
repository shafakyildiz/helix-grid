# Clipboard and file export

Right-click a body cell or focus a cell and press **Shift+F10**. Use the arrow keys to choose an action and **Escape** to return to the grid. A click inside a selected rectangle preserves it. Copy, paste, clear and fill down operate on the selection. Clipboard access requires browser permission in a secure context.

**Export CSV** and **Export Excel** download the current view, including rows outside the virtual window. In a remote or paged view, the grid can export only the data currently in its model. Use the asynchronous API below for all filtered records.

## Export from code

Get a grid instance with React's `gridRef`, Vue's `@grid-ready` or Angular's `(gridReady)`. Use the same functions from any framework package or directly from core.

```ts
import { exportCsv, exportExcel, type Grid } from '@helixgrid/core';

function salesFiles(grid: Grid<{ name: string; price: number }>) {
  const csv = exportCsv(grid, { delimiter: ';', formatted: true });
  const workbook = exportExcel(grid, {
    selectedOnly: true,
    columnIds: ['name', 'price'],
    sheetName: 'Selected sales',
  });
  return { csv, workbook };
}
```

Both formats follow visible column order and filtered, sorted display order. Ordinary groups contribute their expanded data rows. A pivot exports the generated labels and measures. Hidden columns, checkboxes, drag handles and row numbers are omitted.

| Option | Default | Effect |
| --- | --- | --- |
| `selectedOnly` | `false` | Restrict output to selected row IDs. This differs from a rectangular cell selection. |
| `columnIds` | All visible data columns | Keep only these visible column IDs. At least one column must remain. |
| `includeHeaders` | `true` | Write the column labels first. Excel freezes this row and styles it. |
| `formatted` | `false` | Use display strings for ordinary data cells instead of raw values. |
| `delimiter` | Comma | CSV also accepts a semicolon or tab. |
| `sheetName` | Grid | Excel sanitizes unsupported characters and limits names to 31 characters. |

CSV returns a string with quoted fields and CRLF line endings. Formula-like strings receive a leading apostrophe. Downloads include a UTF-8 byte order mark. `exportExcel` returns a single-sheet XLSX file as a `Uint8Array`. Numbers, booleans and UTC dates retain their types. Text is stored as inline strings and never as executable formulas. Excel limits are 1,048,576 rows including the header, 16,384 columns and 32,767 characters per cell. Exports run synchronously, so prefer smaller selections for interactive downloads.

## Multiple worksheets

Pass independent grids and options to `exportWorkbook`. Duplicate sheet names receive a numeric suffix. Each worksheet follows its own filtering, sorting, selection and column order. Computed formula values are exported as results.

```ts
import { exportWorkbook } from '@helixgrid/core';

const bytes = exportWorkbook([
  { grid: orders, sheetName: 'Orders' },
  { grid: customers, sheetName: 'Customers', selectedOnly: true },
]);
```

## Export all filtered source records

Use the asynchronous functions for flat, paged or server data. They request source records independent of the displayed page and leave the live grid unchanged.

```ts
import { exportRemoteCsv, exportRemoteExcel, drillThroughRemote } from '@helixgrid/core';

const controller = new AbortController();
const options = {
  maxRows: 50_000,
  pageSize: 1_000,
  signal: controller.signal,
  onProgress: (loaded: number, total?: number) => console.log(loaded, total),
};
const csv = await exportRemoteCsv(grid, source, options);
const workbook = await exportRemoteExcel(grid, source, { ...options, sheetName: 'Orders' });
// For a server pivot, use IDs from the displayed pivot row and generated column.
const records = await drillThroughRemote(grid, source, pivotRowId, pivotColumnId, options);
```

The request includes the current query and `records: 'all'` for export, or `records: { rowId, columnId }` for pivot drill-through. The reference server supports both. Your endpoint must check permissions and return ordinary records with no display projection. Always apply a deterministic order and preserve the same dataset across requests. Return an opaque `snapshot` string on every page and verify the token forwarded on subsequent requests. Without a token, changes that preserve the same total cannot be detected unless the source calls its invalidation listener.

The required positive `maxRows` rejects oversized results instead of silently truncating them. Unknown totals may require a one-record probe. A query change, source invalidation, changed snapshot or inconsistent total cancels the operation. Call `controller.abort()` to stop loading. The final serializer is synchronous and uses memory proportional to the result. For larger reports, stream the export on your backend.

### Clipboard options

Set `clipboard` on the grid to customize TSV copy and paste. Header labels use the same quoting rules as cell values. Each copied range has its own header when enabled.

```ts
const clipboard = {
  includeHeaders: true,
  copyCell: (text: string) => text.trim(),
  beforePaste: (matrix: string[][]) => matrix.length > 10000 ? null : matrix,
  pasteCell: (text: string) => text === 'SKIP' ? null : text.trim(),
}
```

The cell hooks also receive the column and row. `beforePaste` receives the starting cell as its second argument. Returning null there cancels the entire paste. Returning null from `pasteCell` skips a single target. The grid only writes to existing editable rows.
