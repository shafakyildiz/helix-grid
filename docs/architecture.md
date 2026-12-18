# Architecture

Helix is designed so that cost depends on what is on screen, not on how much data there is.

## Core, renderer and framework components

```
@helixgrid/core      no DOM, no framework
  Store              single immutable state snapshot + subscribe
  Grid               state transitions + memoized derivations
  columns.ts         column resolution, flex layout, pinned regions
  rowModel.ts        filter → sort → group, RowModel
  virtual.ts         visible row/column ranges, scroll scaling

@helixgrid/react     shared rendering and interactions
  HelixGrid          props ↔ engine sync, scroll, keyboard, pointer
  Header / Row       memoized renderers for the visible window
  hooks              useGridState (useSyncExternalStore), useElementSize

@helixgrid/vue       Vue 3 component and slot teleports
@helixgrid/angular   standalone component and embedded views

styles/              shared CSS variables and component styles
```

The engine owns state and computation. The React renderer turns snapshots into DOM and translates user interactions into engine calls. The Vue and Angular components each mount one React root per grid in the browser. Updating inputs reuses that root and its grid instance. Unmounting the host destroys the root. Both packages depend on React and React DOM.

Vue uses keyed teleports to keep slot content in the Vue component tree. Angular creates embedded views from templates and destroys them when their cells leave the DOM. Each package exposes the theme as `./styles.css`. The React demo loads the same source through a Vite alias.

When adding a grid option, update both component APIs and the [shared interaction tests](../packages/react/test/parity.test.tsx). These tests exercise the public components with the same data and DOM events.

The sections below describe the engine and its React integration.

## State

All grid state lives in one `Store`: sort, filters, grouping, selection, focus, column overrides, editing, plus `data` and resolved `columns`. `store.set(patch)` shallow-compares the patch to the current state and does nothing if no value changed. Otherwise it creates a new snapshot and notifies subscribers synchronously.

React subscribes with `useSyncExternalStore`, so updates are tear-free under concurrent rendering. Props are pushed into the engine in layout effects (`setData`, `setColumns`, `setQuickFilter`, `setGroupBy`), before paint.

## The derived pipeline

Rows are derived in three memoized stages:

```
data ──► filter ──► sort ──► group ──► RowModel
         (filters,   (sort)   (groupBy,
          quickFilter)         collapsedGroups)
```

Each stage is wrapped in `memo`, which caches the last result and recomputes only when one of its inputs changes identity. So:

- Changing focus, selection, column widths or editing state recomputes nothing.
- Changing the sort reuses the filtered indices and only re-sorts.
- Collapsing a group reuses the sorted indices and only regroups.

The stages pass `Int32Array`s of source indices, not row arrays:

- **Filter** compiles each `ColumnFilter` into a predicate once, then makes one pass over the data. With no active filters it returns the identity index. Quick-filter text per row is cached in a `WeakMap` keyed by row object, and the cache is reset when the columns change.
- **Sort** extracts each sort key once per row into flat arrays: `Float64Array` when every value is a number or `Date`, otherwise lowercased strings. Nulls are tracked in a `Uint8Array`. The comparator works on these arrays and never calls `valueGetter`. Ties fall back to the source index, so the sort is stable.
- **Group** buckets rows with a `Map` (insertion order follows the sort), computes aggregates per group, and skips the children of collapsed groups. The output is a flat list of group rows and source indices.

Column layout (`getLayout`) is memoized the same way on column definitions, user overrides and viewport width.

## Lazy RowModel

`RowModel` wraps the final index array (or the flat group list). It does not create a row object per data row: `get(i)` builds a `{ kind: 'data', id, sourceIndex, data, depth }` object only when asked, and the renderer only asks for visible rows. The id → index map used by range selection is built on first use. A million-row grid allocates one `Int32Array`, not a million objects.

## One scroller, sticky header and pinned regions

There is a single scroll container, `.hx-viewport`, which scrolls both ways:

```
.hx-viewport (overflow: auto)
├── .hx-header            position: sticky; top: 0
│   ├── .hx-region-left   position: sticky; left: 0
│   ├── .hx-region-center
│   └── .hx-region-right  position: sticky; right: 0
└── .hx-body              full height (rows × rowHeight), full width
    └── .hx-rows
        └── .hx-row       absolute, translateY(index × rowHeight)
            ├── .hx-region-left   sticky
            ├── .hx-region-center cells absolutely positioned at their left offset
            └── .hx-region-right  sticky
```

Native scrolling drives everything, so there is no scroll syncing between separate header, body and pinned panes. That avoids the jitter of synced panes and keeps momentum scrolling, scroll chaining and accessibility tools working. The header and pinned regions stay in place with `position: sticky`. Pinned-edge shadows are toggled through `data-scrolled-x` / `data-scroll-end-x` attributes set in the scroll handler, without a React render.

The viewport uses `contain: strict`, and rows use `contain: layout style`, to limit layout and style recalculation to the grid.

## Virtualization

On scroll, the handler records `scrollTop`/`scrollLeft` in a ref and computes:

- the visible **row** range (`rowRange`): fixed row heights make this O(1), plus `overscan`;
- the visible **center column** range (`columnRange`): a binary search over column offsets, plus 2 columns of overscan. Pinned columns are always rendered.

React state is updated only when one of these ranges changes. Scrolling within the same window causes no React work.

### Scroll scaling beyond the browser's maximum height

Browsers cap element height (around 33.5M px in Chrome, less in Firefox). At 36px per row that is under a million rows. When `rows × rowHeight` exceeds `MAX_SCROLL_HEIGHT` (15,000,000 px), Helix:

1. sizes `.hx-body` to `MAX_SCROLL_HEIGHT`;
2. maps the scroll position to the real offset with `scale = (total − viewport) / (MAX_SCROLL_HEIGHT − viewport)`, so `realTop = scrollTop × scale`;
3. positions rows at their real offset and shifts the row container with `translateY(scrollTop × (1 − scale))`, so the visible rows line up with the viewport.

The scrollbar thumb then covers the whole data set, and keyboard navigation scrolls by dividing the real offset by `scale`.

## Row memoization

`Row` is `React.memo` with a custom comparator. A row re-renders only if something that affects it changes: its data object or id, position, height, layout, visible column window, selection, focused column, range span within the row, editing column, class name or striping. Editor callbacks are compared only for the row being edited.

So moving focus re-renders two rows (old and new), toggling a selection re-renders one row, and editing a cell with `onCellValueChange` re-renders only the changed row once its new object arrives. `Header` is memoized too and re-renders on layout, sort, filter and selection changes.

Cells are absolutely positioned inside their region at precomputed offsets, so resizing a column changes inline `left`/`width` styles without reflowing other rows.

## Keyboard and focus

The viewport is the only tab stop (`tabIndex=0`, `role="grid"`). The focused cell is state (`focusedCell`), shown with a CSS class rather than DOM focus. This works with virtualization: the focused cell does not have to exist in the DOM, and focus is never lost when rows are recycled. ARIA attributes (`aria-rowcount`, `aria-colcount`, `aria-rowindex`, `aria-colindex`, `aria-selected`, `aria-sort`, `aria-expanded`) describe the full grid even though only part of it is rendered.

## Spreadsheet and native rendering

The [native adapters](./native.md) share the DOM renderer and the same core column and selection models as React. See [spreadsheet controls](./spreadsheet.md) for range APIs, pinned rows and grouped headers, and [expressions](./expressions.md) for computed values and filters.
