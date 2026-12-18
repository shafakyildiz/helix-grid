# Spreadsheet interactions

Pass a column tree to create stacked headers. Only the leaves participate in sorting and editing. Groups split at pinned boundaries. For a single level, adjacent leaves can share a `headerGroup` string.

```ts
const columns = [
  { field: 'product', pinned: 'left' },
  { header: 'Order', children: [
    { header: 'Inputs', children: [
      { field: 'qty', type: 'number', editable: true },
      { field: 'price', type: 'number', editable: true }
    ] },
    { id: 'total', formula: '=[qty]*[price]' }
  ] }
];
```

Use `rowSpan` or `colSpan` on a leaf for a merged display. Supply a positive integer or a function of the row. Merging changes presentation and leaves the underlying data intact. Use `pinnedTopRows` and `pinnedBottomRows` for separate read-only summaries.

- Drag to select cells. Hold Ctrl or Cmd to add or remove ranges. Read and restore selections with `getCellRanges()` and `setCellRanges()`.
- Set `columnSelection` to select a whole column by clicking its header. Shift-click selects every column up to the clicked one, and Ctrl-click or Cmd-click adds a column. Header clicks then no longer sort: sort with Enter on a focused header, the column menu or `setSort`. Call `grid.selectColumn(index, 'replace' | 'extend' | 'add')` to do the same from code.
- Enable `fillHandle` and drag the selection corner to extend values into editable cells. Relative formula references shift with the fill direction. Use `$A$1` to lock a reference. See [formulas and filters](./expressions.md).
- Press Ctrl+F or Cmd+F in the grid to find a value. Enter advances, Shift+Enter goes back and Escape closes search.
- Enable `statusBar` for selection statistics. Above 100,000 selected cells the grid skips numeric aggregation to keep large selections responsive.
- Enable `enableCellFlash` to highlight changed values. Supply a label dictionary such as `localeText={{ Rows: 'Satırlar', Sum: 'Toplam' }}` in React.

## Validate and fill an edit

Use `validate: (value, row) => Number(value) < 0 ? 'Enter a positive amount' : null` on an editable column. Return a message to reject the parsed value. The default `invalidEditMode: 'revert'` keeps the old value. Choose `'block'` to correct an invalid keyboard submission in the editor. Escape cancels.

`validate` may return a promise, for checks that need a server:

```ts
{ field: 'email', editable: true, validate: async (value) => (await isTaken(value)) ? 'Already in use' : null }
```

The editor closes at once and the cell shows a small spinner and `aria-busy` while the check runs. The value is written only when the promise resolves without a message. Otherwise the message appears in the grid's error line and the old value stays. The edit is dropped if the row changes while the check runs, so a late answer never overwrites newer data. `grid.isCellPending(rowId, colId)` and `state.pendingEdits` tell which cells are waiting. Paste, fill and Ctrl+Enter skip cells whose validator returns a promise.

Select a range, edit a cell and press Ctrl+Enter or Cmd+Enter to apply the text across selected ranges. Each column parses the text independently. Read-only cells and invalid targets are skipped. Undo reverses the batch in one step.

## Batch editing

Call `grid.startBatchEdit()` on local flat records to stage edits, including paste and fill. The grid displays a draft, while the original rows and edit callbacks stay unchanged. Use `getPendingChanges()` to inspect staged edits in order. Commit the current input with Enter before calling `commitBatchEdit()`. The changes form one history step. `cancelBatchEdit()` discards the draft. Undo and redo resume after the batch closes.

Replacing the data supersedes the draft. Keep the data reference stable during editing and finish the batch before replacing or reordering rows. Server pages and nested child arrays are unsupported.
