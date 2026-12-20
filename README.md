<h1 align="center">Helix Grid</h1>

<p align="center"><strong>A TypeScript data grid for React, Vue, Angular, Blazor and vanilla JavaScript</strong></p>

<p align="center">
  <a href="https://github.com/shafakyildiz/helix-grid/generate"><strong>Use this template</strong></a> ·
  <a href="https://www.npmjs.com/org/helixgrid">npm</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#blazor-server-and-webassembly">Blazor</a> ·
  <a href="#benchmarks">Benchmarks</a> ·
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
- [Benchmarks](#benchmarks)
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
| [Edit cells](./docs/spreadsheet.md) | Validate entries, fill several ranges with Ctrl+Enter and preview a batch before committing or discarding it. |
| [Group and summarize](./docs/rows.md) | Choose a group layout, keep ancestor labels visible, select descendants and calculate subtotals and grand totals. |
| [Navigate rows](./docs/rows.md) | Expand trees and detail panels, drag rows to reorder them and set individual row heights. |
| [Load data](./docs/data-source.md) | Request pages from a server, append rows on scroll or update a local source with transactions. |
| [Analyze data](./docs/pivot.md) | Pivot data, group chart samples by category, download SVG charts and add sparklines to cells. |
| [Export](./docs/export.md) | Download visible data or selected records as CSV, formatted Excel workbooks or paged PDF documents. |
| [Save a view](./docs/state.md) | Restore column layouts, date filters, grouping, focused cells, selected ranges and scroll position. |

## Quick start

[Use this template](https://github.com/shafakyildiz/helix-grid/generate) to create your own repository with the full Helix Grid monorepo and demos. Clone your new repository, then run the commands below from its root with Node.js and pnpm installed.

```bash
pnpm install --frozen-lockfile
pnpm dev
```

Open [the React demo](http://localhost:5199). For the [Blazor demo](./dotnet/Demo/README.md), install the .NET 10 SDK and run `pnpm demo:blazor` instead of `pnpm dev`.

For .NET, see [Blazor Server and WebAssembly](#blazor-server-and-webassembly). For JavaScript and TypeScript, install the package for your app from [npm](https://www.npmjs.com/org/helixgrid). For example, in a React project:

```bash
npm install @helixgrid/react
```

Then try the [React example](#react) with two editable product prices. Each renderer includes the core engine as a dependency.

| App | npm package | Guide |
| --- | --- | --- |
| React 18+ | [`@helixgrid/react`](https://www.npmjs.com/package/@helixgrid/react) | [Components and hooks](./docs/getting-started.md) |
| Vue 3.5+ | [`@helixgrid/vue`](https://www.npmjs.com/package/@helixgrid/vue) | [Slots and events](./packages/vue/README.md) |
| Angular 22.3.3 through 22.x | [`@helixgrid/angular`](https://www.npmjs.com/package/@helixgrid/angular) | [Templates and outputs](./packages/angular/README.md) |
| Vue 3.5+ without React | [`@helixgrid/vue-native`](https://www.npmjs.com/package/@helixgrid/vue-native) | [Native Vue grid](./docs/native.md) |
| Angular 22.3.3 through 22.x without React | [`@helixgrid/angular-native`](https://www.npmjs.com/package/@helixgrid/angular-native) | [Native Angular grid](./docs/native.md) |
| Vanilla JavaScript | [`@helixgrid/dom`](https://www.npmjs.com/package/@helixgrid/dom) | [Mount a DOM grid](./packages/dom/README.md) |
| Custom renderer | [`@helixgrid/core`](https://www.npmjs.com/package/@helixgrid/core) | [Headless grid API](./docs/api.md) |

For another framework, replace `@helixgrid/react` in the install command with the package name above. The standard Vue and Angular packages use React internally. The native packages use the standalone DOM renderer.

### Blazor Server and WebAssembly

[`HelixGrid.Blazor`](./dotnet/HelixGrid.Blazor/README.md) packages the DOM renderer and CSS as a .NET 10 Razor component. Build the local NuGet package from the repository root with the .NET 10 SDK and pnpm installed.

```bash
pnpm install --frozen-lockfile
pnpm pack:blazor
```

The package is written to `dist/nuget/HelixGrid.Blazor.0.1.0.nupkg`. Follow the [installation guide](./dotnet/HelixGrid.Blazor/README.md) to add the local feed, stylesheet and interactive render mode. The [Products example](./dotnet/examples/Products.razor) handles typed edits and loads remote rows a page at a time.

### Explore the React demo

In the [React demo](./apps/demo), select **1M** to try a million rows, drag **Company** into the grouping bar, then open **Filters** to narrow the results. Choose **View → Save current view** to store a layout in this browser. Use the same dataset size and screen layout to restore it.

## Benchmarks

### Four React grids on local data

At **1 million and 5 million rows**, React Data Grid mounted fastest among completed runs. Helix had the lowest median sort and filter times. At 5 million rows, Helix sorted in **315.8 ms** and filtered in **158.4 ms**.

At **100,000 rows**, Helix had the lowest median sort time (29.6 ms). React Data Grid mounted fastest (33.0 ms). The two filtered in about 31 ms each. At **10,000 rows**, AG Grid Enterprise filtered fastest (17.0 ms).

| Rows | Grid | Mount (ms) | Sort (ms) | Filter (ms) |
| ---: | --- | ---: | ---: | ---: |
| 10,000 | Helix | 42.6 | 19.5 | 30.3 |
| 10,000 | AG Grid Enterprise | 156.0 | 55.7 | 17.0 |
| 10,000 | TanStack Table + Virtual | 54.0 | 39.6 | 21.9 |
| 10,000 | React Data Grid | 30.5 | 31.0 | 31.3 |
| 100,000 | Helix | 43.7 | 29.6 | 31.0 |
| 100,000 | AG Grid Enterprise | 202.9 | 270.2 | 49.0 |
| 100,000 | TanStack Table + Virtual | 403.1 | 561.0 | 72.3 |
| 100,000 | React Data Grid | 33.0 | 81.0 | 31.1 |
| 1,000,000 | Helix | 58.6 | 88.6 | 48.9 |
| 1,000,000 | AG Grid Enterprise | 730.5 | 3585.9 | 494.0 |
| 1,000,000 | TanStack Table + Virtual | 4613.3 | 24720.4 | 3864.6 |
| 1,000,000 | React Data Grid | 41.9 | 835.4 | 82.2 |
| 5,000,000 | Helix | 91.9 | 315.8 | 158.4 |
| 5,000,000 | AG Grid Enterprise | 2636.6 | 20893.3 | 2991.3 |
| 5,000,000 | TanStack Table + Virtual | — | — | — |
| 5,000,000 | React Data Grid | 73.2 | 4331.0 | 446.9 |

**5 million rows:** Chrome reported a page crash during mount in all three TanStack Table + Virtual trials. The dashes indicate unavailable measurements. The cause was not established. Memory pressure on this 8 GiB machine may affect timings, especially at larger sizes.

Each numeric value is the median of three fresh browser runs. Lower is better. We mounted six numeric columns, sorted by descending score and kept scores of at least 90,000. Completed filters returned 933, 9,814, 99,960 and 499,229 rows at the four sizes, respectively. Timings include frame scheduling, so small differences can fall within normal run-to-run variation.

We tested on 2026-12-20 with an Apple M1, 8 GiB RAM, headless Chrome 159.0.8154.108 and React 19.3.1 production builds. TanStack Table 8.21.3 used TanStack Virtual 3.15.4 and a minimal React view. React Data Grid 7.0.0-beta.59 used application-side array sorting and filtering, included in the timings. AG Grid Enterprise used version 37.0.0.

[10K and 100K samples](./apps/benchmark/libraries.json) · [1M and 5M samples](./apps/benchmark/libraries-large.json) · [Method and reproduction steps](./apps/benchmark/README.md#four-library-comparison) · [React adapters](./apps/benchmark/adapters.jsx)

### Large datasets and scrolling with AG Grid Enterprise

This separate run included scrolling and used a different capture date. Compare timings within each run.

On **1 million rows**, Helix mounted in **49.2 ms**, sorted in **66.1 ms** and filtered in **65.2 ms**. AG Grid Enterprise 37.0.0 took **436.0 ms**, **2,712.9 ms** and **453.5 ms** respectively. At 100,000 rows, AG Grid filtered in 65.0 ms and Helix in 65.9 ms. Both grids returned the same filtered row counts at all three sizes.

We tested [Helix commit f9589f9](https://github.com/shafakyildiz/helix-grid/commit/f9589f9c62882a72c40adc114503c243e7b14ac6) on 2026-12-18 using an Apple M1 with 8 GiB RAM, headless Chrome 159.0.8154.108 and React 19.3.1 production builds. Each result is the median of three runs per grid and size. Timing started after the scripts loaded and the six numeric fields per row were generated.

![Median mount, sort and filter times in milliseconds by grid for 100,000, 1 million and 5 million rows.](./docs/images/benchmark-latency.svg)

**Tasks** measures Chrome main-thread time across mounting, sorting, filtering and scrolling. **Heap** measures JavaScript heap after garbage collection. It excludes external buffers used by Helix’s typed arrays and does not represent total process memory.

![At 1 million rows, Helix used 404.1 ms of main-thread time and 57.9 MiB of JavaScript heap versus 4,008.8 ms and 263.6 MiB for AG Grid Enterprise.](./docs/images/benchmark-resources.svg)

Both grids recorded about **30 animation callbacks per second** while scrolling. This counts callbacks, not fully painted frames. The previous run recorded about 60 callbacks per second. Since the timings include frame scheduling, compare the grids within this run. The benchmark covers flat, local numeric data. Network requests, custom renderers and grouped data can produce different results.

[Results table](./apps/benchmark/RESULTS.md) · [Raw samples](./apps/benchmark/results.json) · [Reproduce the benchmark](./apps/benchmark/README.md)

## Framework examples

Import your renderer’s stylesheet once and give the grid container an explicit height. The examples below use the standard React, Vue and Angular packages.

Explore [spreadsheet interactions](./docs/spreadsheet.md), [formulas and filters](./docs/expressions.md), [server grouping](./docs/data-source.md), [pivot and charts](./docs/pivot.md) and [Excel and PDF export](./docs/export.md).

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

Build and preview the static guide locally with `pnpm docs:build` and `pnpm docs:preview`.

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
