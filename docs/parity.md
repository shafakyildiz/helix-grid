# AG Grid Enterprise parity study

This historical checklist predates the spreadsheet, server model and native renderer changes. It is not a live compatibility report.

A clean-room list of user-visible behaviors, written from the public documentation on www.ag-grid.com only. No AG Grid source code or package contents were read. Option names are given so a reviewer can find the matching doc page; Helix does not need to copy them.

**Helix status**

- **Done**: present on local `main` at `e694fb0`, checked against the code and docs. That commit already contains agent E's merge.
- **Partial**: some of it is on `main`; the cell says what is missing.
- **In progress**: inside the stated scope of a concurrent agent. This is a scope match, not a check of that agent's branch. Use the row as a review item.
- **Missing**: not on `main` and not in any agent's stated scope.

**AG Grid column**

- **Yes**: the docs describe it.
- **Undocumented**: the pages read do not say. The row is kept because Helix has to choose a behavior.

Agent scopes: **A** tree data, master/detail, variable row heights, row numbers, row dragging. **B** pivot, column groups, pinned rows. **C** Excel and CSV export, context menu, status bar. **D** server-side and infinite row models, transactions, cell flash. **E** side bar tool panels, row group panel, state persistence (merged). **F** charts, sparklines. **G** fill handle, find, advanced and multi filter, rich editors, formulas. **H** vanilla DOM renderer, Vue, Angular.

## 1. Range selection

| Behavior | AG Grid | Helix status |
|---|---|---|
| Drag across cells selects a rectangle and replaces earlier ranges | Yes | Done |
| Shift+click extends from the focused cell | Yes | Done |
| Shift+Arrow extends by one cell | Yes | Done |
| Ctrl/Cmd+Shift+Arrow extends to the edge in that direction | Yes | Done (`moveFocus` with extend) |
| Ctrl/Cmd+drag adds a second range and keeps the first | Yes | Missing: state holds one `CellRange` |
| Ctrl/Cmd+drag starting inside a range subtracts cells, splitting it into rectangles if needed | Yes | Missing |
| Ctrl/Cmd+click deselects one cell in a range | Yes | Missing |
| Option to allow only one range | Yes, off by default | Missing (needs multi-range first) |
| Click a column header to select the column; Ctrl adds or removes, Shift extends; sorting then moves to Alt+click | Yes, off by default | Missing |
| Highlight headers of columns touched by a range | Yes, off by default | Missing |
| Range crossing pinned and unpinned columns stays contiguous in display order | Yes | Done |
| Range crossing pinned rows | Yes | In progress (B), verify |
| Row-number click selects the whole row as a range | Yes | In progress (A) |
| Plain range handle to resize a range without filling | Yes | Missing (G covers the fill handle) |
| Ctrl+Enter while editing writes the value to every editable cell in the range | Yes | Missing |
| Delete clears editable cells in the range | Yes, writes `null` | Done (goes through the column parser) |
| Start and end events around a range delete | Yes | Missing (one batched `onCellValuesChange`) |
| Ranges are part of saved state | Yes | Missing: `getState()` leaves out focus and ranges |

## 2. Fill handle

| Behavior | AG Grid | Helix status |
|---|---|---|
| One cell dragged: copies the value | Yes | In progress (G) |
| One numeric cell with Alt/Option: increments by 1 per cell, decrements when dragged up or left | Yes | In progress (G) |
| Several numbers: continues the linear trend | Yes | In progress (G) |
| Several numbers with Alt/Option: repeats the values instead | Yes | In progress (G) |
| Text or mixed values: repeats the source sequence in order | Yes | In progress (G) |
| Dates: extend by day or by the source step | Undocumented | In progress (G), decide and document |
| Shrinking the range clears the cells left out | Yes, on by default, can be turned off | In progress (G) |
| Cleared cells get `null`, or the parser receives an empty string | Yes | In progress (G) |
| Direction can be limited to horizontal or vertical; default is both | Yes | In progress (G) |
| Double-click the handle fills down (right when horizontal only) | Yes, on by default | In progress (G) |
| Non-editable cells are skipped | Yes | In progress (G) |
| Opt out per column | Yes | In progress (G) |
| Custom fill callback that can set a value, skip a cell or use the default | Yes | In progress (G) |
| Fill start and end events | Yes | In progress (G) |
| Filling across group rows | Undocumented | In progress (G): skip them, as paste does |
| A fill is one undo step | Undocumented on this page | In progress (G): must be one batch |
| Handle with several ranges | Undocumented | Decide once multi-range exists |

## 3. Clipboard

| Behavior | AG Grid | Helix status |
|---|---|---|
| Ctrl/Cmd+C copies the range, or the focused cell, as TSV | Yes | Done |
| Several ranges are stacked vertically in the copy | Yes | Missing (needs multi-range) |
| Copy whole selected rows instead of the range | Yes, opt-in | Missing |
| Copy with column headers | Yes, opt-in | Missing as a core option; C may add it to the menu |
| Copy with group headers | Yes | Missing |
| Copied text uses the formatter; pasted text uses the parser | Yes | Done |
| Cut copies, then clears | Yes | Done |
| Turn off cut or paste for the grid, or paste for a column or cell | Yes | Missing (only `editable`) |
| Paste starts at the focused cell and spreads right and down | Yes | Done |
| A block that divides the target range evenly repeats to fill it | Yes | Done |
| A block that does not divide evenly pastes once from the range start | Yes | Done |
| Rows past the last row are dropped | Yes | Done |
| Append new rows from a paste through a hook | Yes | Missing |
| Non-editable cells are never changed | Yes | Done |
| Pasting over group rows | Undocumented | Done: the group row is skipped and its clipboard line is consumed |
| Pasting into pinned rows | Undocumented | In progress (B), decide |
| Per-cell and whole-block transform hooks, including cancel | Yes | Missing |
| Trailing empty line from Excel is ignored | Yes | Done |
| Custom delimiter, default tab | Yes | Missing |
| Replace the clipboard write, for embedded hosts | Yes | Missing (`getSelectionText` helps) |
| Cut and paste start/end events | Yes | Partial: one batched change callback |
| Plain browser text selection mode | Yes | Missing |
| Read-only edit mode: edits raise a request and the grid leaves data alone | Yes | Done in effect when `onCellValueChange` is set |

## 4. Row grouping

| Behavior | AG Grid | Helix status |
|---|---|---|
| Group by several columns, in a set order | Yes | Done (`groupBy`) |
| Groups start collapsed | Yes, default | Different: Helix starts expanded |
| Expand down to a level, or all, at start | Yes | Missing |
| Callback deciding which groups start open; match on full route, since keys repeat under different parents | Yes | Missing |
| Expand all, collapse all, reset to defaults | Yes | Missing in the API |
| Expand one node and, optionally, its ancestors | Yes | Missing (`toggleGroup` only) |
| Single group column holding every level | Yes, default display | Missing |
| One group column per level | Yes | Missing |
| Full-width group rows | Yes | Partial: group rows show a label plus per-column aggregates |
| Group column settings: header, width, leaf-row field | Yes | Missing |
| Hide child count, indentation, or double-click/Enter expansion | Yes | Partial through `groupRowRenderer` |
| Replace only the label and keep chevron, count and checkbox | Yes | Partial: the renderer replaces label and count |
| Row checkbox inside the group column | Yes | Missing |
| Selecting a group selects its descendants, with a mixed state | Yes | Missing |
| Expanded group header sticks to the top while its children scroll | Yes, on by default | Missing |
| Expanding does not scroll the grid | Yes | Done |
| Null, undefined and empty string share one "(Blanks)" group, placed last | Yes | Missing: each value makes its own `(empty)` group, in first-row order |
| Show blank-key rows without a group (unbalanced) | Yes, off by default | Missing |
| Hide a group with one child, at any level or only at leaf level; decided before filtering | Yes, off by default | Missing |
| Key function for object values | Yes | Missing: objects bucket by identity |
| Group dates by year, month and other parts | Yes | Missing (workaround: derived columns) |
| A group disappears when all its children are filtered out | Yes | Done |
| Filter on the group column, including a tree-style list | Yes | Missing |
| Groups sort by their own column, using its comparator | Yes | Done in effect: sort the grouped column |
| Sorting another column also reorders the groups | Yes, default | Done (first-row order) |
| Keep group order while sorting leaf columns or filtering | Yes, off by default | Missing |
| Separate comparator for the group column, with node access | Yes | Missing |
| Set the initial group order, before filters and aggregates | Yes | Missing |
| Mixed-sort icon when grouped columns sort in different directions | Yes | Missing (no group column) |
| Expansion survives data updates | Undocumented on pages read | Done: collapsed ids are kept on `setData` |

## 5. Group and grand totals

| Behavior | AG Grid | Helix status |
|---|---|---|
| Total row for each group, at top or bottom | Yes, off by default | Missing |
| Callback choosing top, bottom or none per group | Yes | Missing |
| Grand total at top, bottom, or pinned to either edge | Yes, off by default | Missing; B's pinned rows could host it |
| Grand total also works with no grouping | Yes (documented for server-side flat grids) | Missing |
| Grand total hides when there are no rows, unless told to stay | Yes | Missing |
| Group header values blank when the total row shows them; option to keep both | Yes | Missing |
| Total rows stick to the viewport edge while scrolling; can be turned off per type | Yes, on by default | Missing |
| Label is "Total"; a getter can change it, and the root has level -1 | Yes | Missing |
| Custom label does not reach export, copy or find without hooks | Yes (known limit) | Helix can do better: use one label source |

## 6. Aggregation

| Behavior | AG Grid | Helix status |
|---|---|---|
| sum, min, max, count, avg, first, last | Yes | Done |
| Custom function per column | Yes | Done (receives values only) |
| Named registry of functions, changeable at runtime | Yes | Missing |
| min and max on dates; sum and avg on bigint | Yes | Partial: dates work in min and max; bigint is ignored by sum |
| Aggregates follow filters by default; option to ignore filters | Yes | Partial: follows filters, no option |
| Filter on aggregated group values; a passing group keeps all descendants, and aggregates then ignore filters | Yes, off by default | Missing |
| User picks the function from the column menu or tool panel; list can be limited; default is sum | Yes | Partial: panel picker and `allowedAggFuncs` are done; not in the column menu |
| Header shows the function name, can be hidden | Yes | Missing |
| Change a column's function at runtime | Yes | Done (`setValueColumns`) |
| Show values as percent of total and similar, display only | Yes, off by default | Missing |
| Aggregate using more than one column | Yes | Missing |
| Root-level aggregate available without a total row | Yes | Missing |
| Editing a group's aggregate distributes the value to its rows | Yes, opt-in | Missing: group rows are never editable |
| Re-aggregate only what changed | Yes, opt-in by column | In progress (D) with transactions, verify |

## 7. Row group panel

| Behavior | AG Grid | Helix status |
|---|---|---|
| Panel above the grid: always, only when grouping, or never | Yes | Done (`rowGroupPanel`) |
| Drag a header in to group by it; only columns marked as groupable | Yes | Done, but every column is groupable by default; AG Grid is opt-in |
| One pill per grouped column; reorder by menu or drag | Yes | Done by drag and Alt+Arrow; no menu |
| Pill menu: move, sort, remove; opens by click, right-click, Alt+Down, Shift+F10 | Yes | Missing: chips have a remove button only |
| Delete on a focused pill removes it | Yes | Done |
| Click or Enter on a pill cycles its sort; can be disabled | Yes | Missing |
| Grouping a column hides it and ungrouping shows it again; each half can be disabled | Yes, on by default | Missing: the grouped column stays visible |
| Dragging a column out of the grid hides it; can be disabled | Yes, on by default | Missing (not hidden; a reasonable choice, document it) |
| Lock the first N grouped columns, or all of them | Yes | Missing |

## 8. Pivoting

| Behavior | AG Grid | Helix status |
|---|---|---|
| Pivot mode switch, separate from having pivot columns | Yes | Partial: state and switch are done; the engine is in progress (B) |
| Pivot mode with no pivot column still groups and aggregates, hides other columns and blocks drill-down to leaf rows | Yes | In progress (B) |
| One result column per distinct pivot value combination and value column | Yes | In progress (B) |
| Result columns inherit settings from their value column | Yes | In progress (B) |
| Hooks to adjust generated columns and groups | Yes | In progress (B) |
| Cap on generated columns: generation stops, the view clears, an event fires | Yes | In progress (B), important for safety |
| Filter on result columns hides rows but does not re-aggregate parents or totals; no set filter there | Yes | In progress (B), verify |
| Pivot groups are alphabetical by default; comparator, descending and generation order are options | Yes | In progress (B) |
| New pivot values are appended so user column order holds; strict order is an option | Yes | In progress (B) |
| Filtering a pivot value removes its group; clearing the filter adds it back at the end | Yes | In progress (B) |
| Several pivot columns make expandable groups; default expansion depth, -1 for all | Yes | In progress (B) |
| Option to keep all pivot groups expanded and not expandable | Yes | In progress (B) |
| Single value column: option to drop the repeated header row | Yes | In progress (B) |
| Collapsed pivot groups show a total column, hidden when expanded | Yes, default | In progress (B) |
| Row total columns before or after the pivot columns | Yes | In progress (B) |
| Pivot dates by year, month and other parts | Yes | Missing (same gap as date grouping) |
| Pivot panel: always or only when pivoting; pills with sort and menu | Yes | Partial: a pivot zone in the Columns panel is done; no panel above the grid; the engine is B's |
| Pivoting with tree data is not supported | Yes (documented limit) | In progress (A and B): define the behavior |
| Pivot settings are part of saved state | Yes | Done for the fields on `main`; B's options still to add |

## 9. Tree data

| Behavior | AG Grid | Helix status |
|---|---|---|
| Data as full paths | Yes | In progress (A) |
| Data as nested children | Yes, without transaction updates | In progress (A) |
| Data as id plus parent id | Yes | In progress (A) |
| Filler groups for path segments with no row of their own | Yes | In progress (A) |
| Duplicate paths, orphans and cycles in parent ids | Undocumented on pages read | In progress (A): must not hang or drop rows silently |
| A matching group shows its whole subtree; option to exclude children | Yes, subtree shown by default | In progress (A) |
| Filler groups can match a filter | Yes | In progress (A) |
| Ancestors of a match stay visible | Yes | In progress (A) |
| Aggregates on tree groups follow filters by default | Yes | In progress (A), verify |
| Tree-style set filter list | Yes | Missing (see set filter) |
| Drag to reorder or change parent | Yes | In progress (A) |
| Dropping a node into its own subtree is blocked | Yes | In progress (A), must test |
| Hover over a collapsed parent opens it; hover over a leaf makes it a parent; default delay 500 ms | Yes | In progress (A) |
| Drag all selected rows together, across levels | Yes, opt-in | In progress (A) |
| Callback can reject or change a drop, and the drag label shows it | Yes | In progress (A) |
| Escape cancels the drag | Yes | In progress (A) |
| Expansion state follows a moved folder | Yes | In progress (A) |
| Selecting a parent selects its descendants | Yes | Missing unless A adds it (same gap as groups) |

## 10. Master/detail

| Behavior | AG Grid | Helix status |
|---|---|---|
| Detail row default height is 300 px and does not depend on the data | Yes | In progress (A) |
| One fixed height, height per row, or height fitted to content | Yes | In progress (A) |
| Auto height has a 150 px minimum body and no maximum; it renders every detail row, so long details need a cap | Yes | In progress (A) |
| Custom detail panel instead of a grid | Yes | In progress (A) |
| When the master row changes: update rows (default), rebuild, or do nothing | Yes | In progress (A) |
| The default refresh keeps scroll and columns; selection also survives with row ids | Yes | In progress (A) |
| Detail spans the full width and ignores horizontal scroll; option to scroll with the grid | Yes | In progress (A) |
| Master and detail sort and filter on their own | Yes | In progress (A) |
| With row grouping, only leaf rows can be masters | Yes | In progress (A) |
| With tree data, groups can be masters too, but filler groups cannot | Yes | In progress (A) |
| A range in the master does not cover detail cells | Yes | In progress (A), verify copy skips detail rows |
| Callback decides which rows are masters; re-checked after a transaction, so a row can gain or lose its detail | Yes; every row is a master by default | In progress (A) |
| Default expansion depth for masters, plus a per-row callback | Yes | In progress (A) |
| Expanded detail grids keep their state after scrolling out of view | Undocumented on pages read | In progress (A), decide |

## 11. Server-side row model

| Behavior | AG Grid | Helix status |
|---|---|---|
| Rows load in blocks; the request carries range, sort, filter, group, pivot and aggregate details | Yes | In progress (D) |
| Range start is inclusive, end exclusive | Yes | In progress (D) |
| Each request settles once, as success or failure; later calls are ignored with a warning | Yes | In progress (D) |
| Total row count may stay unknown until the last block | Yes | In progress (D) |
| Default block size is 100 | Yes (stated on the sorting page) | In progress (D) |
| Cap on cached blocks; an evicted block is requested again | Yes | In progress (D) |
| Cap on concurrent requests | Yes | In progress (D) |
| Debounce loading so fast scrolling skips blocks in between | Yes | In progress (D) |
| Set an initial row count so the grid can open at a given row | Yes | In progress (D) |
| Push rows in without the datasource | Yes | In progress (D) |
| Failed loads can be retried | Yes (separate page, not read) | In progress (D), verify |
| Row ids are required for selection, transactions and refresh | Yes | In progress (D) |
| Server sorts by default; client sort is opt-in and needs every row of the group loaded | Yes | In progress (D) |
| Sorting a plain column refreshes only leaf levels; sorting an aggregate refreshes every level | Yes | In progress (D) |
| Selection survives sort and filter, including rows never loaded | Yes | In progress (D) |
| Select all is stored as a flag plus exceptions | Yes | In progress (D): the `selectedRows` id set cannot express this |
| Hierarchical group selection state | Yes | In progress (D), verify |
| Transactions target a group by route; moving a row is a remove plus an add | Yes | In progress (D) |
| Adds are skipped, and reported, on a duplicate id, an index past the end, or an unknown row count | Yes | In progress (D) |
| Updates and removes for unloaded rows are ignored | Yes, silently | In progress (D) |

## 12. Infinite row model

| Behavior | AG Grid | Helix status |
|---|---|---|
| Defaults: block size 100, 2 concurrent requests, 1 overflow row, 1 initial row, no block limit | Yes | In progress (D) |
| Least recently viewed blocks are evicted, never the visible ones | Yes | In progress (D) |
| Sort or filter changes reset the data and go to the server | Yes | In progress (D) |
| No grouping, aggregation or select-all | Yes (documented limits) | In progress (D): fail clearly |
| Without row ids, selection is by index and clears on sort or filter; with ids it persists | Yes | In progress (D) |
| Refresh keeps old rows until new ones arrive; purge blanks them | Yes | In progress (D) |
| Set the row count by hand; ask whether the last row is known | Yes | In progress (D) |
| Replacing the datasource resets the cache | Yes | In progress (D) |
| Responses that arrive after a reset | Undocumented | In progress (D): must be dropped |

## 13. Transactions and async transactions

| Behavior | AG Grid | Helix status |
|---|---|---|
| Add, update and remove in one call; optional insert index | Yes | In progress (D) |
| Match by row id, or by object reference without ids | Yes | In progress (D) |
| Result lists affected rows; unknown rows are left out | Yes | In progress (D) |
| Changing a grouped value moves the row to another group | Yes | In progress (D) |
| Only affected groups are recomputed | Yes | In progress (D) |
| Option to delay re-sort and re-filter after updates, so an edited row does not jump | Yes, off by default | Missing unless D adds it |
| Async updates are batched, 50 ms by default | Yes | In progress (D) |
| Async callback per transaction, flush now, one event per batch | Yes | In progress (D) |
| Pending batch when the grid is destroyed | Undocumented; apps must stop their timers | In progress (D): cancel it |
| Transactions and undo history | Undocumented | In progress (D), decide |

## 14. Cell flashing

| Behavior | AG Grid | Helix status |
|---|---|---|
| Flash on value change, opt-in per column | Yes | In progress (D) |
| Flash for 500 ms, then fade for 1000 ms; both can be changed | Yes | In progress (D) |
| Flash rows, columns or their intersection on demand | Yes | In progress (D) |
| Changes caused by filtering do not flash by default | Yes | In progress (D) |
| Cell showing the change as an up or down delta, for about 2 s | Yes | Missing unless D adds it |
| Cell sliding the old value out | Yes | Missing unless D adds it |
| Respect reduced-motion settings | Undocumented | In progress (D), verify |

## 15. CSV export

| Behavior | AG Grid | Helix status |
|---|---|---|
| Download a file or return a string; default name `export.csv` | Yes | In progress (C) |
| Exports filtered and sorted rows and visible columns by default; option for all columns | Yes | In progress (C) |
| Formatters apply by default; cell renderers do not | Yes | In progress (C) |
| Values are quoted by default and inner quotes doubled | Yes | In progress (C) |
| Custom separator | Yes, default comma | In progress (C) |
| Collapsed groups still export all their rows | Yes | In progress (C), easy to miss |
| Group rows export as a path of parents; can be relabeled or skipped | Yes | In progress (C) |
| Column group headers and pinned rows are included by default and can be skipped | Yes | In progress (C), needs B |
| Export only selected rows | Yes | In progress (C) |
| Skip rows; transform cells and headers; add content before, after or below rows | Yes | In progress (C) |
| Protect against formula injection | Yes, off by default | In progress (C), must review |
| Protection leaves plain numbers such as `-5` alone | Yes | In progress (C) |
| Export start and end events; a switch to block export | Yes | In progress (C) |

## 16. Excel export

| Behavior | AG Grid | Helix status |
|---|---|---|
| Real `.xlsx` with no extra library | Yes | In progress (C) |
| Follows the current sort, filter, groups, visible columns and column group layout | Yes | In progress (C) |
| Column widths follow the screen, 75 px minimum, can be overridden | Yes | In progress (C) |
| Cell types carry over so numbers and dates are usable | Yes | In progress (C) |
| Merged cells for column group headers | Yes | In progress (C), needs B |
| Cell styles export only when configured | Yes | In progress (C) |
| Several sheets, including one per detail grid | Yes | In progress (C), verify |
| Formulas, notes, images, hyperlinks, Excel tables, page setup, protection | Yes | Partly in progress (C): agree a first-version list |
| Frozen rows and columns | Yes | In progress (C), verify |

## 17. Context menu

| Behavior | AG Grid | Helix status |
|---|---|---|
| Right-click a cell opens the grid menu; Ctrl+click shows the browser menu unless overridden | Yes | In progress (C), check Mac, where Ctrl+click is a right-click |
| Default items: copy variants, paste, export submenu, chart range when charts exist | Yes | In progress (C) |
| Cut, auto-size all, expand or contract all and reset columns exist but are not shown by default | Yes | In progress (C); expand/collapse all has no API yet |
| Expand and contract all appear only when grouping; unpin only on pinned rows | Yes | In progress (C) |
| Custom items per grid or per column; the column wins; a callback receives the defaults and may be async | Yes | In progress (C) |
| Submenus, separators, disabled items, icons, shortcut text, checkable items | Yes | In progress (C) |
| Paste is disabled on non-editable cells and fails where the Clipboard API is blocked | Yes | In progress (C), show a clear fallback |
| Open and close from code; event on visibility change | Yes | In progress (C) |
| Menu is not clipped by a small grid | Yes, needs a different popup parent | In progress (C), verify |
| Open from the keyboard (Shift+F10 or Menu key) and by long press | Undocumented on this page | In progress (C), needed for accessibility |
| Right-click outside the current range moves focus first | Undocumented | In progress (C), decide |

## 18. Status bar

| Behavior | AG Grid | Helix status |
|---|---|---|
| Panels: total rows, filtered rows, total and filtered, selected rows, range aggregates | Yes | In progress (C) |
| Range aggregates: count, sum, min, max, avg; the set can be limited | Yes | In progress (C) |
| Text is counted but never converted to a number | Yes | In progress (C) |
| Panels align left, center or right; default right | Yes | In progress (C) |
| Custom panels, reachable by key | Yes | In progress (C) |
| Takes no space when no panel is visible | Yes | In progress (C) |
| Value formatter per panel | Yes | In progress (C) |
| Overlapping ranges count each cell once | Undocumented | Decide once multi-range exists |

## 19. Side bar and tool panels

| Behavior | AG Grid | Helix status |
|---|---|---|
| Off by default; a simple switch shows Columns and Filters | Yes | Done |
| Left or right side; starts hidden; hide the tab buttons; set which panel opens | Yes | Partial: side and default panel are done; no hide-bar or hide-tabs option |
| Resize by drag or keyboard (10 px steps); minimum width 100 px | Yes | Done (16 px steps, 200 to 600 px) |
| Custom panels; panel placed outside the grid | Yes | Partial: custom panels are done; outside placement is missing |
| Open, close and query panels from code; events for visibility and size | Yes | Partial: `onChange` only, no way to open a panel from code |
| Columns panel: show or hide, search, select all, expand all, nested by column group | Yes | Done; group headers need B |
| Columns panel: pivot switch and zones for row groups, values and pivot | Yes | Done in the UI; pivot output needs B |
| Columns only enter zones their definition allows | Yes | Done, but allowed by default |
| Drag a column from the panel onto the grid | Yes, option | Missing: list drags drop on zones and the list only |
| Staged changes with Apply, Cancel and Reset | Yes, optional | Missing |
| Filters panel: one collapsible filter per filterable column, active marker, search | Yes | Done |
| The filter in the panel and in the header menu share state | Yes | Done (shares grid state) |
| Panel order follows grid order; can be detached or custom | Yes | Partial: follows the grid; no custom layout |

## 20. Set filter

`main` has a searchable checklist, offered when a column has 200 distinct values or fewer. No agent has the set filter in its stated scope.

| Behavior | AG Grid | Helix status |
|---|---|---|
| Checklist with search and select all | Yes | Partial: only up to 200 distinct values |
| Works for large value lists | Yes | Missing: needs a virtualized list |
| Everything selected by default; option to start with nothing selected | Yes | Partial: default is done; option missing |
| Null, undefined, empty text and empty arrays share one "(Blanks)" entry | Yes | Missing: null, undefined and empty text are separate entries |
| Case-insensitive by default | Yes | Missing: values match by identity |
| Search narrows the list without filtering rows | Yes | Done |
| Enter in the search selects the matches and applies them at once | Yes | Missing: Enter closes the panel |
| Option to filter rows while searching | Yes, off by default | Missing |
| Accent-insensitive search through a text formatter | Yes | Missing |
| Other columns' filters hide values that are no longer available | Yes | Missing: the list is built from all data |
| Array cells give one entry per item | Yes | Missing |
| Objects need a key function; labels can be formatted | Yes | Missing |
| Custom value order | Yes | Missing |
| Values supplied by the app, sync or async; reload on open | Yes | Missing; D's row models need it |
| New values: selected when the filter is inactive, unselected when it is active | Yes | Done in effect: an inactive filter is no filter; an active one lists chosen values |
| Edits refresh the list but do not re-filter; transactions do both | Yes | Different: Helix re-filters after any data change |
| Option to keep values that left the data, up to 1,000 | Yes, off by default | Missing |
| Tree-style list for dates, groups and tree data | Yes | Missing; dates have no value list at all |
| Windows mode: apply button, no empty selection, Enter applies and closes | Yes | Missing |
| Mac mode: applies after 500 ms, no buttons, no empty selection | Yes | Missing |
| Apply, Clear, Reset and Cancel buttons | Yes, optional | Missing |

## 21. Multi filter

| Behavior | AG Grid | Helix status |
|---|---|---|
| Several filters on one column; default is the type's simple filter plus a set filter | Yes | In progress (G) |
| Shown inline (default), as a submenu or as an accordion | Yes | In progress (G) |
| Model keeps one entry per child, in order, empty when inactive | Yes | In progress (G) |
| How the children combine | Not stated on the page read | In progress (G): use AND and document it |
| Floating filter shows the last active child | Yes | Missing: Helix has no floating filters |

## 22. Advanced filter

| Behavior | AG Grid | Helix status |
|---|---|---|
| One typed expression with suggestions for columns, operators and values | Yes | In progress (G) |
| AND, OR and parentheses | Yes | In progress (G) |
| Operators depend on the column type | Yes | In progress (G) |
| Enter or Apply runs it; invalid text does not apply | Yes | In progress (G) |
| Visual builder with nested groups and drag to reorder | Yes | In progress (G) |
| Column filters are off while it is enabled | Yes | In progress (G) |
| Model can be read, set and given as initial state | Yes | In progress (G); `getState` needs the field |
| Input can sit outside the grid | Yes | In progress (G), verify |
| Works with the server-side model | Yes | In progress (D and G), verify the model reaches the request |
| Hidden columns in the expression | Not covered on the page read | In progress (G), decide |

## 23. Find

| Behavior | AG Grid | Helix status |
|---|---|---|
| Matches the formatted text, or the raw value without a formatter | Yes | In progress (G) |
| Next, previous, go to match N (from 1), clear, match count, change event | Yes | In progress (G) |
| Case-sensitive option | Yes | In progress (G) |
| Searches rows after filter and sort; skips hidden columns | Yes | In progress (G) |
| Finds matches inside collapsed groups and opens them when reached | Yes | In progress (G), easy to miss |
| Detail content only when asked | Yes | In progress (G), needs A |
| Custom text per column, or exclude a column | Yes | In progress (G) |
| Announces the active match to screen readers | Yes, with the built-in input | In progress (G) |
| Client-side rows only | Yes (documented limit) | In progress (G) |

## 24. Integrated charts

| Behavior | AG Grid | Helix status |
|---|---|---|
| Chart from the selected range through the context menu | Yes | In progress (F), needs C |
| Pivot chart of the whole grid, in pivot mode | Yes | In progress (F), needs B |
| Chart ranges are highlighted and can be resized to change the data | Yes | In progress (F) |
| Columns act as category or series; inferred when not set | Yes | In progress (F) |
| Chart updates when data changes; can be unlinked | Yes | In progress (F) |
| Opens in a movable, resizable window, or in the app's own container | Yes | In progress (F) |
| Change type, theme, data and formatting in side panels | Yes | In progress (F), agree the first-version list |
| Download as image | Yes | In progress (F), verify |
| Create and update charts from code, with an aggregate function | Yes | In progress (F) |
| Cross-filter charts: click filters the grid, Ctrl/Cmd adds, background clears | Yes, but no longer actively developed | Low value; skip unless asked |
| Save and restore chart models; a destroyed chart can be restored from its model | Yes | In progress (F), not part of `getState()` |
| Charts follow grid sort and filter | Yes | In progress (F) |

## 25. Sparklines

| Behavior | AG Grid | Helix status |
|---|---|---|
| Line, area, column and bar inside a cell | Yes | In progress (F) |
| Data as numbers, `[x, y]` pairs, or objects with chosen keys | Yes | In progress (F) |
| Invalid Y leaves a gap; invalid X drops the point with no gap | Yes | In progress (F), must test |
| Tooltips and highlighted points | Yes | In progress (F) |
| Text alternative for screen readers, and sensible export of array cells | Undocumented on pages read | In progress (F and C), decide |

## 26. Column groups

| Behavior | AG Grid | Helix status |
|---|---|---|
| Nested header groups of any depth | Yes | In progress (B) |
| A child shows only when open, only when closed, or always | Yes | In progress (B) |
| Open by default; open or close from code | Yes | In progress (B) |
| Keep a group together: no column leaves or enters by drag | Yes, opt-in | In progress (B) |
| A group splits into fragments when moves or pinning separate its columns | Yes | In progress (B), easy to miss |
| Shorter branches are padded so header rows line up | Yes | In progress (B) |
| Group labels stay visible while scrolling sideways | Yes, on by default | In progress (B) |
| Resizing a group shares the change among its children by width | Yes | In progress (B) |
| Changing definitions keeps each column's width, order, sort and filter | Yes | In progress (B), verify |
| Header rows that grow to fit wrapped text | Yes, opt-in | Missing |

## 27. Pinned rows

| Behavior | AG Grid | Helix status |
|---|---|---|
| Fixed rows at the top or bottom that never sort, filter, group or get selected | Yes | In progress (B) |
| Users pin data rows from the context menu; can be limited to one edge | Yes, off by default | In progress (B and C) |
| Pinned data rows still follow sort and filter, and share selection with the original row | Yes | In progress (B) |
| Callback for rows pinned at start, and rows that cannot be pinned | Yes | In progress (B) |
| The two styles cannot be mixed | Yes (documented limit) | In progress (B), decide |
| Grand total pinned to an edge | Yes | Missing (see totals) |
| Pinned rows are saved in state; event on change | Yes | Missing in `getState()`, follows B |

## 28. Row numbers

| Behavior | AG Grid | Helix status |
|---|---|---|
| Numbered column at the start; off by default, 60 px wide | Yes | In progress (A) |
| Click selects the row's cells, the row, or both, depending on what is enabled | Yes | In progress (A) |
| Drag its border to resize the row; not with automatic heights | Yes, off by default | In progress (A), verify |
| Left out of CSV and Excel unless asked | Yes | In progress (A and C), must test |
| Its own context menu items | Yes | In progress (C), verify |
| Numbers follow the displayed order after sort and filter | Undocumented on this page | In progress (A), decide |

## 29. Row dragging

| Behavior | AG Grid | Helix status |
|---|---|---|
| Grid-managed reordering, and app-managed through events | Yes | In progress (A) |
| Rows move live, or only on drop | Yes, live by default | In progress (A) |
| Managed dragging is off while sorted, filtered or paginated; the handle looks disabled | Yes | In progress (A), must test |
| Client-side rows only | Yes (documented limit) | In progress (A) |
| Drag all selected rows; dragging an unselected row moves just that one | Yes, opt-in | In progress (A) |
| Reject or change a drop by callback | Yes | In progress (A) |
| Drop on another grid or element; rows are copied unless the app removes them | Yes | Missing unless A adds it |
| Keyboard alternative to dragging rows | Undocumented | Missing unless A adds it |

## 30. Cell editing

| Behavior | AG Grid | Helix status |
|---|---|---|
| Start with Enter, F2, typing or double-click | Yes | Done |
| Single-click start, or no mouse start | Yes, off by default | Missing |
| Backspace opens an empty editor | Yes on Windows; opt-in on Mac, where it clears | Done on every platform, for one text or number cell |
| Escape cancels; Tab commits and moves | Yes | Done |
| Enter commits and moves down | Opt-in; by default focus stays | Different: on by default |
| Clicking outside the grid commits | Opt-in; by default the edit stays open | Different: blur commits |
| Full-row editing | Yes | Missing |
| Validation: built-in limits, custom messages, revert (default) or block | Yes | Missing: unparseable numbers are silently dropped |
| Whole-row validation rules | Yes | Missing |
| Batch edit session: changes stay pending until commit or cancel, with pending styling | Yes | Missing |
| A committed batch is one undo step | Yes | Missing |
| Editing events for start and stop | Yes | Missing |
| Text, number, date, checkbox and select editors | Yes | Done |
| Large text popup; default 10 lines, 60 wide, 200 characters | Yes | In progress (G) |
| Rich select: long lists stay fast, custom options | Yes | In progress (G) |
| Rich select: type to find; match start, contains or fuzzy; highlight; filter the list | Yes, filtering off by default | In progress (G) |
| Rich select: several values as pills | Yes, off by default | In progress (G) |
| Rich select: async and paged values, 100 rows per page | Yes | In progress (G), verify |
| Edit a group row and share the value among its children | Yes, opt-in | Missing |
| After editing a grouped value, move the row to its new group | Yes, opt-in | Done (always, because data changes re-run the pipeline) |

## 31. Undo and redo

| Behavior | AG Grid | Helix status |
|---|---|---|
| Covers edits, paste and fill | Yes, off by default | Done for edits, paste, clear and fill-down, on by default; G must route fill through it |
| Step limit | Yes, 10 | Done, 100 |
| Sort, filter, group or column order changes clear the history | Yes | Better: history is by row id and survives them |
| Outside data updates clear the history | Yes | Different: history stays; check stale values with transactions |
| Events around undo and redo | Yes | Missing |
| Reports how many steps are available | Yes | Partial: `canUndo`, `canRedo` |

## 32. Formulas

| Behavior | AG Grid | Helix status |
|---|---|---|
| `=` formulas with numbers, text, TRUE and FALSE, opt-in per column | Yes | In progress (G) |
| A1 references, `$` locks, `A1:B3` ranges | Yes | In progress (G) |
| References are stored by row and column id, so they survive sorting and moving | Yes | In progress (G), must test |
| Operators: arithmetic, power, text join, comparison, percent, dates plus days | Yes | In progress (G) |
| Functions: SUM, SUMIF, PRODUCT, MIN, MAX, AVERAGE, MEDIAN, POWER, RAND, NOW, TODAY, CONCAT, IF, COUNT, COUNTA, COUNTBLANK, COUNTIF, plus custom ones | Yes | In progress (G) |
| Errors: bad reference, unknown name, cycle, parse, value type, division by zero, other | Yes | In progress (G) |
| A cycle gives an error and never hangs | Yes | In progress (G), must test |
| Editor colors references, completes function names, picks ranges with the mouse | Yes | In progress (G) |
| Fill shifts relative references, keeps locked ones, and follows visible rows under a filter | Yes | In progress (G) |
| Not available with grouping, tree data, pivot, master/detail or remote row models | Yes (documented limit) | In progress (G): fail clearly |
| CSV writes results; Excel writes formulas | Yes | In progress (C and G) |

## 33. Keyboard navigation

| Keys | AG Grid | Helix status |
|---|---|---|
| Arrow | One cell; stops at the edge | Done |
| Ctrl/Cmd+Left, Right | Row start or end | Done, plus Up and Down |
| Page Up, Page Down | One page | Done |
| Home, End | First or last row | Different: first or last column; Ctrl/Cmd adds the row |
| Tab, Shift+Tab | Next or previous cell | Done |
| Shift+Arrow, Ctrl+Shift+Arrow | Extend the range | Done |
| Space | Select the row | Done |
| Enter | Edit; on a group, expand or collapse | Done |
| Ctrl+Enter | Fill the typed value into the range | Missing |
| Ctrl/Cmd+C, X, V, D, Z | Copy, cut, paste, fill down, undo | Done |
| Up on the first row | Move into the header | Missing |
| Enter, Shift+Enter on a header | Sort, add to the sort | Missing |
| Space on the selection header | Select all | Missing: the checkbox is not focusable |
| Shift+Left, Right on a header | Move the column | Missing |
| Alt+Left, Right on a header | Resize the column | Missing |
| Alt+Down on a header | Open the menu | Partial: Down, Enter or Space on the options button |
| Ctrl+Enter on a header | Open the filter | Missing |
| Alt+Down, Shift+F10 on a pill | Open the pill menu | Missing |
| Delete on a pill | Remove it | Done |
| Arrow, Shift+Arrow on a pill | Move focus, reorder | Partial: Alt+Arrow reorders; focus moves by Tab |
| Arrow on the panel border | Resize | Done |

Also missing: turning off cell or header focus, callbacks that change where arrows and Tab go, blocking a key per column, and choosing what gets focus on entering the grid.

## 34. Accessibility

| Behavior | AG Grid | Helix status |
|---|---|---|
| Grid roles, full row and column counts, cell positions | Yes | Done |
| Tree roles when rows are grouped or nested | Yes | Missing: the role is always `grid`, and rows have no level |
| The focused cell is exposed to screen readers | Yes | Missing: DOM focus stays on the grid root with no `aria-activedescendant` |
| Every header action works from the keyboard | Yes | Partial: sort, pin, hide and filter through the options menu; no resize or move in the header |
| Sort, expansion and selection states are announced | Yes | Done as attributes |
| Live region for changes away from focus | Yes | Missing |
| DOM order matches visual order | Yes, opt-in | Verify with pinned columns |
| High-contrast and forced-colors support | Yes | Missing: no `forced-colors` rules in the CSS |
| Reduced motion | Yes | Done in CSS |
| Text can be translated, including ARIA labels | Yes | Missing: strings are fixed in English |

## 35. State persistence

| Behavior | AG Grid | Helix status |
|---|---|---|
| Serializable state, read on demand or on change | Yes | Done (`getState`, `onStateChange`) |
| Columns: order, width, pin, visibility, sort, grouping, pivot, aggregates | Yes | Done |
| Filters and quick filter | Yes | Partial: **built-in date conditions and `Date` set values are lost or changed** |
| Selected rows and collapsed groups | Yes | Done |
| Focus, ranges, scroll position | Yes, client-side rows only | Missing |
| Side bar, pinned rows, column group state, find, advanced filter | Yes | Missing |
| Restore at runtime and keep chosen sections | Yes; missing sections reset by default | Different: missing keys stay unchanged |
| State applied before the first paint | Yes | Partial: `initialState` takes `GridState` with Sets, not the saved shape |
| Format version and upgrades | Yes | Partial: a `version: 1` field is saved; no upgrade path yet |
| Unknown columns are ignored | Undocumented on this page | Done |

## Notable defaults

| Setting | AG Grid | Helix |
|---|---|---|
| Groups at start | Collapsed | Expanded |
| Group sticky headers | On | None |
| Columns users may group, pivot or aggregate | Opt-in | All |
| Enter after an edit | Stays | Moves down |
| Edit when focus leaves the grid | Stays open | Commits |
| Undo | Off, 10 steps | On, 100 steps |
| Home and End | Row direction | Column direction |
| Aggregates | Follow filters | Follow filters |
| Remote block size | 100 | Agent D |
| Async transaction wait | 50 ms | Agent D |
| Cell flash, then fade | 500 ms, 1000 ms | Agent D |
| Detail row height | 300 px | Agent A |
| Row number width | 60 px | Agent A |
| Drag hover before changing parent | 500 ms | Agent A |
| CSV formula protection | Off | Agent C; consider on |

## Prioritized gaps outside the in-progress work

The rest of agent E's scope is merged, so its leftovers are listed here. P1 blocks the parity claim, P2 is commonly used, P3 is nice to have.

| # | Priority | Gap | Acceptance criterion |
|---|---|---|---|
| 1 | P1 | Focused cell is not exposed to screen readers | Moving focus updates `aria-activedescendant` (or DOM focus) to the current cell, including after virtual scrolling. |
| 2 | P1 | Header keyboard navigation | Up from the first row focuses the header; Enter sorts, and keys exist to move, resize, filter and open the menu. |
| 3 | P1 | Group total and grand total rows | Totals can sit at top or bottom per group or for the grid, match the group aggregates, and stay out of data row counts. |
| 4 | P1 | Group column display types | One option switches between a single group column, one column per level and full-width rows. |
| 5 | P1 | Expansion control | Start at level N or all, decide per group by callback, and expand or collapse all in one call. |
| 6 | P1 | Group selection with descendants | Ticking a group selects its leaf rows (all or filtered), and a partial selection shows as mixed. |
| 7 | P1 | Several ranges | Ctrl/Cmd+drag adds or subtracts a range, and copy, clear and status bar totals work on all of them. |
| 8 | P1 | Set filter at scale | A column with 100,000 distinct values shows a searchable, virtualized checklist. |
| 9 | P1 | Set filter matching | Blanks are one entry, dates, objects and arrays match by key, and values excluded by other filters are hidden. |
| 10 | P1 | Date filters are lost on save | A built-in date condition survives `JSON.parse(JSON.stringify(getState()))` and `setState` unchanged. |
| 11 | P1 | Edit validation | An invalid value shows a message and either reverts or keeps the editor open, as configured. |
| 12 | P1 | Sticky group rows | While a group's children scroll, its header stays at the top, at every level, until the group ends. |
| 13 | P2 | Clipboard options and hooks | Copy can include headers; per-cell and whole-paste hooks can change, cancel or append rows. |
| 14 | P2 | Blank and unbalanced groups | Null, undefined and empty text form one "(Blanks)" group placed last, or show ungrouped by option. |
| 15 | P2 | Translatable text | Every visible string and ARIA label can be replaced through one prop. |
| 16 | P2 | Full-row and batch editing | Pending edits show in the grid, and commit writes them as one undo step while cancel leaves data untouched. |
| 17 | P2 | Aggregation options | Aggregates can ignore filters, filters can test group aggregates, and functions can be registered by name. |
| 18 | P2 | Ctrl/Cmd+Enter fills the range | The typed value lands in every editable cell of the range as one undo step. |
| 19 | P2 | Tree grid semantics | Grouped and nested grids use `role="treegrid"`, and rows report level and expansion. |
| 20 | P2 | Live announcements | Filter result counts, paste results and errors reach a live region once each. |
| 21 | P2 | Set filter values from the app | A sync or async list fills the filter, so it works with remote row models. |
| 22 | P2 | Set filter apply modes | Apply, Clear, Reset and Cancel buttons work, with Windows-style and Mac-style presets. |
| 23 | P2 | Floating filters | An optional row under the header shows and edits each column's current filter. |
| 24 | P2 | Column selection from the header | With the option on, clicking a header selects the column and Alt+click sorts. |
| 25 | P2 | Group pill menu and sort | A pill can sort its group from the mouse and keyboard, with a menu opened by Shift+F10. |
| 26 | P2 | Complete saved state | Side bar, scroll, focus, ranges, pinned rows and column groups round-trip through `getState` and `setState`. |
| 27 | P2 | Side bar control from code | Panels can be opened, closed and queried without a click. |
| 28 | P2 | Forced-colors support | Focus, selection and checkboxes stay visible in Windows high contrast. |
| 29 | P3 | Show values as percentages | A value column can show percent of grand total, column, row or parent without changing its data. |
| 30 | P3 | Group order and single-child options | Group order can stay fixed while leaf rows sort, and groups with one child can be hidden. |
| 31 | P3 | Date part grouping | A date column groups or pivots by year, then month, without derived columns. |
| 32 | P3 | Hide grouped columns | An option hides a column when grouped and restores it when ungrouped. |
| 33 | P3 | Editing group aggregates | Editing a group total spreads it over the children evenly or by weight, and the sum still matches. |
| 34 | P3 | Navigation and edit-start options | Apps can override arrow and Tab targets, block keys, and choose single-click editing. |
| 35 | P3 | Drag rows to another grid or element | A row dropped on a registered target reports its data and drop position. |
| 36 | P3 | Staged column panel changes | With the option on, panel changes apply only after Apply, and Cancel restores them. |

## Coverage and limits

- Pages were read through a summarizing fetch tool. "Undocumented" means the summary did not report it; check the live page before treating it as fact.
- Not read: load retry, server-side grouping, pivoting and tree data pages, Excel subpages (styles, tables, sheets), tool panel configuration pages, the new filters tool panel, advanced filter subpages, set filter tree list and API pages, chart types, chart tool panels and time series, formula editor and custom functions, and the conformance report.
- Outside the requested areas, the docs also cover row pagination, auto row height, column and row spanning, notes, calculated columns, tooltips, right-to-left layout, PDF export and Excel import. Check those before claiming full parity.
