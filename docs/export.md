# Clipboard and file export

Right-click a body cell or focus a cell and press **Shift+F10**. The native packages also show **CSV**, **XLSX** and **PDF** buttons in their toolbar. Use the arrow keys to choose an action and **Escape** to return to the grid. A click inside a selected rectangle preserves it. Copy, paste, clear and fill down operate on the selection. Clipboard access requires browser permission in a secure context.

**Export CSV**, **Export Excel** and **Export PDF** download the current view, including rows outside the virtual window. In a remote or paged view, the grid can export only the data currently in its model. Use the asynchronous API below for all filtered records.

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
| `groupRows` | `false` (PDF: `true`) | Write group and total rows. The label and leaf count go in the first column, aggregates in their own columns. |
| `columnGroups` | `true` (CSV defaults to `false`) | Write column group headers above the column headers. Excel merges them. CSV writes each group label in its first column and leaves the other cells in its span empty. Setting `includeHeaders: false` omits both CSV header types. |
| `title` | | Excel and PDF: a title above the table. |
| `autoFilter` | `true` | Excel: filter buttons on the header row. |

CSV returns a string with quoted fields and CRLF line endings. Formula-like strings receive a leading apostrophe. Downloads include a UTF-8 byte order mark. `exportExcel` returns a single-sheet XLSX file as a `Uint8Array`. Numbers, booleans and UTC dates retain their types. Text is stored as inline strings and never as executable formulas; only calculated columns and `excelHyperlink` cells become formulas ([Formulas and links](#formulas-and-links)). Excel limits are 1,048,576 rows including the header, 16,384 columns and 32,767 characters per cell. Exports run synchronously, so prefer smaller selections for interactive downloads.

## Excel workbooks

Workbooks follow the grid's layout:

- Column widths match the grid.
- The header rows are frozen, and so are columns pinned to the left.
- The header row has filter buttons. Pass `autoFilter: false` to leave them out.
- Column groups become merged header cells above the column headers.
- With `groupRows: true`, group and total rows are written in bold and outlined, so Excel can collapse each group with the buttons in the margin. Groups collapsed in the grid are exported without their rows.
- `title` adds a merged title row above the table.

Set `excelFormat` on a column to give its numbers and dates an Excel number format. Cells keep their raw values, so sums and sorting still work in Excel.

```ts
const columns = [
  { field: 'mrr', type: 'number', excelFormat: '$#,##0' },
  { field: 'joined', type: 'date', excelFormat: 'dd.mm.yyyy' },
];
exportExcel(grid, { title: 'Customers', groupRows: true });
```

### Formulas and links

Calculated columns are written as live Excel formulas, with the grid's result stored alongside, so the file shows values even before Excel recalculates. References are rewritten for the sheet: `=[qty]*[price]` in the third row becomes `=A4*B4`, and A1 references follow their rows through sorting and filtering. A cell is written as its value instead when:

- a referenced cell or column is not in the export, such as a filtered-out row or a column left out with `columnIds`,
- a range no longer covers adjacent cells in the same order, for example after sorting,
- the formula uses a custom function from `formulaFunctions`, or
- its result is an error such as `#DIV/0!`.

Pass `formulas: false` to write values only. CSV and PDF always write values.

Set `excelHyperlink` on a column to make its cells links:

```ts
{ field: 'company', excelHyperlink: (value, row) => row.website }
```

The cell keeps its text and gets the blue, underlined link style. Only `http`, `https` and `mailto` addresses up to 255 characters are linked; other cells are written as plain text.

## PDF documents

`exportPdf(grid, options)` returns a PDF file as a `Uint8Array`. It needs no extra packages and works in the browser and in Node.

```ts
import { exportPdf } from '@helixgrid/core';

const bytes = exportPdf(grid, {
  title: 'Müşteriler — Şubat',
  orientation: 'auto',
  paperSize: 'a4',
  labels: { page: 'Sayfa', of: '/' },
});
```

- The table fills the printable width. Columns keep their relative grid widths, but none gets narrower than 32 pt. Text that does not fit ends with "…".
- The header rows repeat on every page. Every page has a footer with the title and "Page 1 of 9".
- Rows are shaded alternately. Group and total rows are shaded and bold, and nesting is indented. A group label runs across the empty cells after it. Pass `groupRows: false` to print data rows only.
- Cells print their display text (`valueFormatter`), and numbers keep the column's alignment.
- The standard Helvetica fonts print every Latin script, including Turkish, German, French, Polish and Nordic letters. Characters outside these fonts, such as CJK, Cyrillic or `₺`, print as `?`. The document title supports any script.

| Option | Default | Effect |
| --- | --- | --- |
| `orientation` | `'auto'` | `'auto'` uses landscape when the columns are wider than a portrait page. |
| `paperSize` | `'a4'` | `'a4'`, `'letter'`, or `[width, height]` in points. |
| `fontSize` | `8` | Body text size in points. Row height follows it. |
| `margin` | `36` | Page margin in points. |
| `striped` | `true` | Alternate row shading. |
| `accentColor` | `'#4338ca'` | Header fill color. |
| `footer` | the title | Footer text on the left of every page. |
| `labels` | `{ page: 'Page', of: 'of' }` | Footer words, for translation. |
| `maxRows` | `50000` | Throws a `RangeError` before writing more rows, since a large PDF takes seconds and many megabytes. |

`selectedOnly`, `columnIds`, `includeHeaders`, `groupRows`, `columnGroups` and `title` work as for the other formats. A thousand rows take under 100 ms.

## Export settings for the menu

The `exportOptions` prop (`exportOptions` input in Angular) sets the file name and the options used by the built-in menu items:

```tsx
<HelixGrid
  data={rows}
  columns={columns}
  exportOptions={{
    fileName: 'customers',
    excel: { sheetName: 'Customers', groupRows: true },
    pdf: { title: 'Customers', orientation: 'landscape' },
  }}
/>
```

## Custom formats

`exportTable(grid, options)` returns the columns, column group bands and rows that the built-in writers use. Each row has its `kind` (`data`, `group` or `total`), nesting `depth`, raw `values` and display `texts`. Use it to write other formats with the same filtering, sorting and grouping.

## Multiple worksheets

Pass independent grids and options to `exportWorkbook`. Duplicate sheet names receive a numeric suffix. Each worksheet follows its own filtering, sorting, selection and column order. Calculated columns are exported as formulas where their references stay inside the same sheet.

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
import { exportRemoteCsv, exportRemoteExcel, exportRemotePdf, drillThroughRemote } from '@helixgrid/core';

const controller = new AbortController();
const options = {
  maxRows: 50_000,
  pageSize: 1_000,
  signal: controller.signal,
  onProgress: (loaded: number, total?: number) => console.log(loaded, total),
};
const csv = await exportRemoteCsv(grid, source, options);
const workbook = await exportRemoteExcel(grid, source, { ...options, sheetName: 'Orders' });
const pdf = await exportRemotePdf(grid, source, { ...options, title: 'Orders' });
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
