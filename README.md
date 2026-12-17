# Helix

**An open-source data grid for React, Vue and Angular.**

Choose the component for your app. All three packages use the same grid engine, renderer and theme.

| Framework | Component | Guide |
| --- | --- | --- |
| React 18+ | `HelixGrid` | [React quick start](#react-quick-start) |
| Vue 3.5+ | `HelixGrid` | [Vue example and API](./packages/vue/README.md) |
| Angular 22.3.3+ (22.x) | `HelixGridComponent` | [Angular example and API](./packages/angular/README.md) |

The Vue and Angular components mount the React grid in the browser. Both install React and React DOM as runtime dependencies. Use Vue slots or Angular templates for custom content. The detailed guides use React syntax.

## Features

- **Virtualization** of rows and columns, with scroll scaling past the browser's maximum element height for 1M+ rows
- **Sorting**: click to sort, shift-click for multi-column sort; stable, nulls last, custom comparators
- **Filtering**: text, number, set, empty and custom column filters, plus a multi-term quick filter
- **Grouping** on multiple levels with collapsible groups and `sum`/`avg`/`min`/`max`/`count`/`first`/`last` or custom aggregates
- **Columns**: dot-path fields, value getters and formatters, custom cell and header renderers, flex sizing, resize with double-click auto-size, left/right pinning, hide and reorder
- **Selection**: checkbox column with select-all, click selection (single or multiple), cell range selection by drag or keyboard
- **Keyboard navigation** that follows spreadsheet conventions (arrows, Page Up/Down, Home/End, Tab, Cmd/Ctrl+A)
- **Clipboard**: copy and paste TSV ranges, fill down, undo and redo
- **Inline editing** with parsers, setters, custom editors and immutable change events
- **Row features** include tree data, master/detail panels, variable heights, row numbers and drag-and-drop
- **Tool panels** for columns, filters and grouping, with support for custom panels
- **Theming** through CSS variables, light, dark and auto modes, three densities
- **Accessibility**: ARIA grid roles and attributes, a single tab stop

## React quick start

```bash
pnpm add @helixgrid/react
```

```tsx
import { HelixGrid, type HelixColumn } from '@helixgrid/react';
import '@helixgrid/react/styles.css';

type Person = { id: number; name: string; age: number; city: string };

const columns: HelixColumn<Person>[] = [
  { field: 'name', flex: 1, editable: true },
  { field: 'age', type: 'number', width: 100 },
  { field: 'city', pinned: 'right' },
];

export function People({ rows }: { rows: Person[] }) {
  return (
    <div style={{ height: 480 }}>
      <HelixGrid data={rows} columns={columns} getRowId={(r) => r.id} checkboxSelection />
    </div>
  );
}
```

The grid fills its parent, so the parent needs a height.

## Documentation

- [Getting started](./docs/getting-started.md)
- [Columns](./docs/columns.md)
- [Features](./docs/features.md): sorting, filtering, grouping, selection, keyboard, clipboard, editing, large data
- [Rows](./docs/rows.md): tree data, master/detail, row heights, row numbers, row dragging
- [Theming](./docs/theming.md)
- [API reference](./docs/api.md)
- [Side bar and row group panel](./docs/side-bar.md)
- [State persistence](./docs/state.md)
- [Architecture](./docs/architecture.md)

## Packages

| Package | Description |
|---|---|
| [`@helixgrid/core`](./packages/core) | Engine: state store, filter → sort → group pipeline, column layout, virtualization math. No DOM or framework dependency. |
| [`@helixgrid/react`](./packages/react) | The `<HelixGrid>` component, hooks and default stylesheet. Re-exports core. |
| [`@helixgrid/vue`](./packages/vue) | Vue 3 component and stylesheet. |
| [`@helixgrid/angular`](./packages/angular) | Standalone Angular component and stylesheet. |

## Development

This is a pnpm workspace. The demo app lives in `apps/demo`.

```bash
pnpm install
pnpm dev         # run the demo app
pnpm test        # run the tests once (Vitest)
pnpm test:watch  # run the tests in watch mode
pnpm typecheck   # tsc --noEmit across packages, tests and demo
pnpm build       # build all packages
```

## License

MIT
