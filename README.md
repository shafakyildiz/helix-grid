<h1 align="center">Helix Grid</h1>

<p align="center"><strong>A TypeScript data grid for React, Vue, Angular and vanilla JavaScript</strong></p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#framework-examples">Examples</a> ·
  <a href="./docs/api.md">API reference</a> ·
  <a href="./docs/theming.md">Themes</a> ·
  <a href="https://github.com/shafakyildiz/helix-grid/issues">Issues</a>
</p>

Helix Grid brings spreadsheet editing, filtering and grouping to web apps. It renders only the rows and columns around the viewport, so you can scroll through large datasets while keeping pinned columns in view.

[![Helix Grid in dark mode showing 100,000 customer records, status badges, pinned revenue and the Columns and Filters panels](./docs/images/helix-grid.png)](#quick-start)

## Overview

<details>
<summary>Table of contents</summary>

- [Features](#features)
- [Quick start](#quick-start)
- [Framework examples](#framework-examples)
- [Customization](#customization)
- [Documentation](#documentation)
- [Support and contributing](#support-and-contributing)
- [License](#license)

</details>

### Features

| Task | What you can do |
| --- | --- |
| [Explore data](./docs/features.md) | Shift-click headers to sort by multiple columns, search across fields or combine column filters. |
| [Arrange columns](./docs/columns.md) | Pin, hide, reorder and resize columns. Double-click a resize handle to fit the contents. |
| [Edit cells](./docs/features.md) | Select ranges with the keyboard, paste from a spreadsheet, fill down and undo or redo edits. |
| [Group and summarize](./docs/side-bar.md) | Drag columns into the grouping bar, collapse groups and calculate totals or custom aggregates. |
| [Navigate rows](./docs/rows.md) | Expand trees and detail panels, drag rows to reorder them and set individual row heights. |
| [Load data](./docs/data-source.md) | Request pages from a server, append rows on scroll or update a local source with transactions. |
| [Analyze data](./docs/pivot.md) | Pivot local data, switch between line and bar charts and add sparklines to cells. |
| [Export](./docs/export.md) | Download visible data or selected records as CSV or Excel from the context menu. |
| [Save a view](./docs/state.md) | Restore column layouts, sorting, filters and grouping across sessions. |

## Quick start

Run the [demo](./apps/demo) locally with Node.js and pnpm.

```bash
git clone https://github.com/shafakyildiz/helix-grid.git
cd helix-grid
pnpm install --frozen-lockfile
pnpm dev
```

Open [localhost:5199](http://localhost:5199). Select **1M** to try a million rows, drag **Company** into the grouping bar, then open **Filters** to narrow the results.

## Framework examples

Choose the package for your app. The examples below assume it is available in your workspace. Import its stylesheet once and give the grid a container with a height.

| Framework | Workspace package | Guide |
| --- | --- | --- |
| React 18+ | [`@helixgrid/react`](./packages/react) | [Components and hooks](./docs/getting-started.md) |
| Vue 3.5+ | [`@helixgrid/vue`](./packages/vue) | [Slots and events](./packages/vue/README.md) |
| Angular 22.3.3 through 22.x | [`@helixgrid/angular`](./packages/angular) | [Templates and outputs](./packages/angular/README.md) |
| JavaScript | [`@helixgrid/dom`](./packages/dom) | [Mount a DOM grid](./packages/dom/README.md) |

The three framework components share the [core engine](./packages/core) and the same grid interactions. Vue and Angular mount the React renderer in the browser and include React and React DOM as runtime dependencies. For smaller read-heavy tables, use the [native Vue and Angular entries](./docs/native.md) or the standalone DOM package. These lighter versions have a smaller feature set.

### React

```tsx
import { HelixGrid, type HelixColumn } from '@helixgrid/react';
import '@helixgrid/react/styles.css';

type Product = { name: string; price: number };
const rows = [{ name: 'Tea', price: 12 }, { name: 'Coffee', price: 18 }];
const columns: HelixColumn<Product>[] = [
  { field: 'name', flex: 1 },
  { field: 'price', type: 'number', editable: true },
];

export default function Products() {
  return (
    <div style={{ height: 360 }}>
      <HelixGrid data={rows} columns={columns} sideBar />
    </div>
  );
}
```

<details>
<summary><strong>Vue 3 example</strong></summary>

```vue
<script setup lang="ts">
import { HelixGrid, type HelixColumn } from '@helixgrid/vue';
import '@helixgrid/vue/styles.css';

type Product = { name: string; price: number };
const rows = [{ name: 'Tea', price: 12 }, { name: 'Coffee', price: 18 }];
const columns: HelixColumn<Product>[] = [
  { field: 'name', flex: 1 },
  { field: 'price', type: 'number', editable: true },
];
</script>

<template>
  <HelixGrid style="height: 360px" :data="rows" :columns="columns" side-bar />
</template>
```

</details>

<details>
<summary><strong>Angular standalone example</strong></summary>

Import the theme in your global stylesheet.

```css
@import '@helixgrid/angular/styles.css';
```

```ts
import { Component } from '@angular/core';
import { HelixGridComponent, type HelixColumn } from '@helixgrid/angular';

type Product = { name: string; price: number };

@Component({
  selector: 'app-products',
  imports: [HelixGridComponent],
  template: `
    <div style="height: 360px">
      <helix-grid [data]="rows" [columns]="columns" [sideBar]="true" />
    </div>
  `,
})
export class ProductsComponent {
  rows = [{ name: 'Tea', price: 12 }, { name: 'Coffee', price: 18 }];
  columns: HelixColumn<Product>[] = [
    { field: 'name', flex: 1 },
    { field: 'price', type: 'number', editable: true },
  ];
}
```

</details>

Double-click a price to edit it. Press **Enter** to commit or **Escape** to cancel. To save edits in your application, handle the [cell change events](./docs/api.md) and replace the affected rows.

## Customization

### Custom components

Use React render functions, Vue slots or Angular templates for cells, headers, editors and detail panels. For example, a Vue cell slot can display prices in dollars while keeping the underlying values numeric for sorting.

```vue
<template #cell="{ column, formatted }">
  {{ column.id === 'price' ? '$' + formatted : formatted }}
</template>
```

### Themes

Choose `light`, `dark` or `auto` and set the density to `compact`, `normal` or `comfortable`. To customize the accent and corners, load this rule after the grid stylesheet.

```css
.hx-root[data-density] {
  --hx-accent: #0f766e;
  --hx-radius: 6px;
}
```

See the [theme variables](./docs/theming.md) for fonts, spacing, colors and dark mode.

## Documentation

Build and preview the static guide locally with `pnpm docs:build` and `pnpm docs:preview`. For measured performance on 100K to 5M rows, see the [benchmark methodology and results](./apps/benchmark/README.md).

- [Getting started](./docs/getting-started.md) · [API reference](./docs/api.md) · [Architecture](./docs/architecture.md)
- [Column definitions](./docs/columns.md) · [Row features](./docs/rows.md) · [Selection and editing](./docs/features.md)
- [Tool panels](./docs/side-bar.md) · [State persistence](./docs/state.md) · [Theming](./docs/theming.md)

## Support and contributing

[Search existing issues](https://github.com/shafakyildiz/helix-grid/issues) or [report a bug](https://github.com/shafakyildiz/helix-grid/issues/new). Include the framework and browser versions, a small example and what you expected to happen.

For a change to shared behavior, add a case to the [cross-framework tests](./packages/react/test/parity.test.tsx). Run the checks from the repository root before opening a pull request.

```bash
pnpm typecheck
pnpm test
pnpm build
```

## License

Helix Grid is available under the MIT license.
