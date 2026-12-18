# Getting started

This guide covers React. For other frameworks, see the [Vue guide](../packages/vue/README.md) or the [Angular guide](../packages/angular/README.md).

- `@helixgrid/react` is the React component, hooks and the default stylesheet. It re-exports everything from core, so this is usually the only package you import from.
- `@helixgrid/core` is the framework-agnostic engine (state, row pipeline, column layout, virtualization math). It is installed automatically as a dependency of `@helixgrid/react`.

## Run from source

Build all seven packages and launch the demo from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm dev
```

Use `workspace:*` for local package dependencies inside the monorepo. Run `pnpm pack:local` to generate tarballs in `dist/packages`. For an external React project, install the core and React tarballs together. For [standalone Vue or Angular](./native.md) install core, DOM and the matching native adapter. For the shared renderer also include React and the original adapter. Use package manager overrides for transitive dependencies pointing to local tarballs. For the vanilla DOM renderer install the core and DOM tarballs.

`react` and `react-dom` (>= 18) are peer dependencies.

## Import the stylesheet

The grid is unstyled without its CSS. Import it once, for example in your app entry:

```ts
import '@helixgrid/react/styles.css';
```

## A minimal grid

```tsx
import { HelixGrid, type HelixColumn } from '@helixgrid/react';
import '@helixgrid/react/styles.css';

interface Person {
  id: number;
  name: string;
  age: number;
  city: string;
}

const rows: Person[] = [
  { id: 1, name: 'Ada Lovelace', age: 36, city: 'London' },
  { id: 2, name: 'Grace Hopper', age: 85, city: 'New York' },
  { id: 3, name: 'Alan Turing', age: 41, city: 'Manchester' },
];

// Define columns outside the component (or memoize them). See "Stable props" below.
const columns: HelixColumn<Person>[] = [
  { field: 'name', header: 'Name', flex: 1 },
  { field: 'age', header: 'Age', type: 'number', width: 100 },
  { field: 'city', header: 'City' },
];

const getRowId = (row: Person) => row.id;

export function People() {
  return (
    <div style={{ height: 400 }}>
      <HelixGrid data={rows} columns={columns} getRowId={getRowId} aria-label="People" />
    </div>
  );
}
```

### Give the grid a height

The grid root (`.hx-root`) is `height: 100%` and virtualizes rows against the size of its scroll viewport. Its parent must have a height: a fixed height, a flex child with `min-height: 0`, or a grid cell. In a container with no height, no rows are rendered.

### Row ids

`getRowId` defaults to the row's index in `data`. Pass a function returning a stable id (`string | number`) when rows can be reordered, inserted or removed, so selection survives data changes.

### Stable props

The grid compares `data`, `columns` and `getRowId` by identity. A new `columns` array on every render re-resolves the columns and re-runs filtering and sorting. A new `getRowId` function rebuilds the row model. Define them at module level, or wrap them in `useMemo` / `useCallback`.

To update data, pass a new array (immutable updates). Mutating the existing array in place is not detected.

## Next steps

- [Columns](./columns.md): every column option
- [Features](./features.md): sorting, filtering, grouping, selection, keyboard, clipboard, editing
- [Theming](./theming.md): CSS variables, density, dark mode
- [API](./api.md): props and the `Grid` instance
- [Architecture](./architecture.md): how it stays fast
