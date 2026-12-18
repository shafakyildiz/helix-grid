# Rows: trees, details, heights, numbers, dragging

Keep the functions you pass here stable (module scope or `useCallback`). A new `getDataPath`, `getChildren` or `getRowHeight` on every render rebuilds the tree or re-measures every row.

## Tree data

Describe the hierarchy with a path per row:

```tsx
const treeData = { getDataPath: (f: File) => f.path, defaultExpanded: 1 };
const autoGroupColumn = { header: 'File', width: 280 };

<HelixGrid data={files} columns={columns} getRowId={(f) => f.id} treeData={treeData} autoGroupColumn={autoGroupColumn} />;
```

or with nested rows: `treeData={{ getChildren: (row) => row.children }}`.

| Option | Description |
|---|---|
| `getDataPath` | Path of each row, e.g. `['docs', 'a.md']`. Levels without a row of their own get a filler row. |
| `getChildren` | Children of a row. `data` holds the top level. |
| `defaultExpanded` | Levels that start open. `0` (default) closes all, `Infinity` opens all. |
| `includeChildrenOfMatches` | When filtering, also keep everything below a matching row or filler level. |

- The group column shows the last path segment. With `getChildren` it shows the first column's value unless `autoGroupColumn` sets `field` or `valueGetter`.
- Sorting works within each level. Filtering keeps the ancestors of matching rows.
- Aggregated columns show the total of the leaves below each parent, in place of the parent's own value. Leaves hidden by a filter do not count.
- `groupBy` is ignored.

Methods: `expandAll()`, `collapseAll()`, `expandToDepth(n)`, `toggleTreeRow(id)`, `setTreeRowExpanded(id, open)`, `isTreeRowExpanded(id)`.

In the group column, `→` opens a row, `←` closes it or goes to its parent, and `Enter` toggles it.

With `getChildren`, `sourceIndex` in edit events counts all nested rows, so apply edits by `rowId`. The grid does not write to nested data itself: without `onCellValueChange` or `onCellValuesChange`, edits are dropped.

## Master / detail

```tsx
<HelixGrid
  data={orders}
  columns={columns}
  getRowId={(o) => o.id}
  isRowMaster={(o) => o.lines.length > 0}
  detailHeight={240}
  detailRenderer={({ row }) => <HelixGrid data={row.lines} columns={lineColumns} />}
/>
```

The panel opens below the row, fills the visible width and does not scroll sideways. Without `detailHeight` it fits its content. A nested `HelixGrid` fills its parent, so give it a height: set `detailHeight`, or wrap it in an element with a fixed height.

The chevron sits in the first column, or in `masterDetailToggleColumn`. `Enter` on that cell toggles the panel unless the cell is editable. Methods: `toggleDetail(id)`, `setDetailExpanded(id, open)`, `isDetailExpanded(id)`.

Panels unmount when they scroll far out of view. Keep state that must survive outside the panel.

## Row heights

```tsx
const getRowHeight = (row: DisplayRow<Task>) => (row.kind === 'data' && row.data.notes ? 64 : 36);
```

It is called once for every row whenever the rows change, so keep it cheap. Grids without it use no extra memory.

## Row numbers

`rowNumbers` adds a pinned column with the position of each row as displayed.

## Row dragging

`rowDragging` adds a pinned handle column. `Escape` cancels a drag.

- **Flat data:** `onRowOrderChange(ids)` receives the ids of all rows in their new order. Without it the grid reorders its own copy. Dragging is off while rows are sorted or grouped. `Alt+↑` and `Alt+↓` move the focused row.
- **Tree data:** `onRowMove({ id, newParentId, index, newParentPath })`. Drop on the middle of a row to make it the parent, or near an edge to place the row beside it. `newParentId` is `null` at the top level, and `newParentPath` is set with `getDataPath`. Update your data in the handler; the grid does not change the tree itself. `index` is the position among the children currently shown, so it depends on the active sort and filter.

From code: `grid.moveRow(id, targetId, 'before' | 'after' | 'inside')`.

## Local group expansion

Pass `groupDefaultExpanded: 0` to start collapsed, a positive number to reveal that many levels, or `-1` to open every level (the default). For individual groups, supply a pure predicate instead. It receives the group ID, column ID, value, zero-based depth, count and aggregates.

```ts
const grid = new Grid({
  data, columns,
  isGroupOpenByDefault: group => group.depth === 0 && group.count < 100,
});
grid.setGroupBy(['region', 'city']);
grid.expandToDepth(1); // Reveal cities, keeping their individual records collapsed.
grid.expandAll();
grid.collapseAll();
```

Use `toggleGroup(id)` on a visible group to override its default. Bulk operations reset individual overrides and take precedence over the predicate until the grouping changes. Save these choices with `getState()` and restore with `setState()` on a grid configured with the same defaults. Server projections control expansion separately.

## Local totals

Set `groupTotalRow: 'bottom'` for a subtotal after each expanded group's children. Choose `'top'` to place it immediately below the group header. Set `grandTotalRow` to either position for an independent summary across all filtered records, including collapsed groups. Both options apply to non-empty, locally grouped data. Omit either option to disable that summary.

Summary rows have `kind: 'group'` and `total: 'group'` or `total: 'grand'`. They cannot expand. Configure column aggregations as usual. Grand averages use the individual records so different group sizes retain their correct weight.

### Group display and selection

Set `groupDisplayType` when creating the grid. The default `'groupRows'` uses a full-row group label. Choose `'singleColumn'` for indented labels in a dedicated column or `'multipleColumns'` for one label column per grouping level. Generated label columns are display-only. Tree data and pivot views use their own layouts.

Enable `stickyGroupRows` to keep a compact path of expanded ancestors above the scrolling body. Select groups using [descendant selection](./group-selection.md).
