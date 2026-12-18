# @helixgrid/angular

```sh
npm install @helixgrid/angular
```

See [workspace setup and local tarballs](https://github.com/shafakyildiz/helix-grid/blob/main/docs/getting-started.md) to install `@helixgrid/angular` from source.

Load the theme once in your global stylesheet.

```css
@import '@helixgrid/angular/styles.css';
```

Import the standalone component and give its container a height.

```ts
import { Component } from '@angular/core';
import { HelixGridComponent, type ColumnDef } from '@helixgrid/angular';

type Product = { id: number; name: string; price: number };

@Component({
  selector: 'app-products',
  imports: [HelixGridComponent],
  template: `
    <input #search placeholder="Filter products" (input)="query = search.value" />
    <div style="height: 360px">
      <helix-grid [data]="rows" [columns]="columns" [getRowId]="getRowId"
        [quickFilter]="query" rowSelection="multiple" theme="auto"
        ariaLabel="Products" (rowClick)="selected = $event.name" />
    </div>
    <p>{{ selected }}</p>
  `,
})
export class ProductsComponent {
  query = '';
  selected = '';
  rows: Product[] = [{ id: 1, name: 'Tea', price: 12 }];
  columns: ColumnDef<Product>[] = [{ field: 'name' }, { field: 'price', type: 'number' }];
  getRowId = (product: Product) => product.id;
}
```

Replace the data and column arrays to update the grid. Click a header to sort or Shift-click to sort by multiple columns. Set `rowSelection` to `single` or `multiple` to enable selection. Use `(gridReady)` to access the core grid and `(stateChange)` to track changes. Pass `[initialState]` on creation to restore sorting, filtering or grouping.

## Grid features

The standalone component mounts the shared React renderer in the browser. React and React DOM are runtime dependencies installed with this package. Application code uses Angular bindings and templates. Server rendering leaves the host empty until the client mounts.

- Enable `checkboxSelection`, `rowNumbers`, `rowDragging` and `striped` as boolean attributes. Use `density`, `rowHeight`, `headerHeight`, `getRowHeight` and `overscan` for layout.
- Set `[sideBar]="true"` for the Columns and Filters panels and `rowGroupPanel="always"` for the grouping drop zone. A `SideBarDef` can configure custom panels. Each panel's `render` accepts an Angular template whose implicit context contains `grid`.
- Bind `groupBy`, `treeData`, `autoGroupColumn`, `detailRenderer`, `detailHeight`, `isRowMaster` and `masterDetailToggleColumn` for hierarchical rows. Listen to `(rowOrderChange)` or `(rowMove)` when the application owns row order.
- Use `gridStyle` and `className` for the inner grid, `rowClassName` for individual rows and `ariaLabel` for the accessible name. Keyboard navigation, range selection, clipboard, undo/redo, column menus, resizing and drag-and-drop use the same controls as React.

## Templates and editing

Use a column's `cell`, `headerCell` or `editor` with an Angular template. The implicit values have types `CellContext<T>`, `HeaderContext<T>` and `EditorContext<T>`. The grid also accepts `groupRowRenderer`, `detailRenderer` and `emptyState` templates.

```html
<ng-template #price let-cell>{{ cell.formatted }} USD</ng-template>
<ng-template #details let-detail>{{ detail.row.name }}</ng-template>
<helix-grid [data]="rows" [getRowId]="getRowId"
  [columns]="[{field: 'name'}, {field: 'price', type: 'number', editable: true, cell: price}]"
  [detailRenderer]="details" [detailHeight]="80"
  [sideBar]="true" rowNumbers checkboxSelection rowDragging />
```

Double-click an editable cell to use its built-in editor. For a custom editor call the template context's `commit(text)` or `cancel()`. Without edit output handlers the grid updates its internal flat rows. For controlled data, bind `(cellValueChange)` and optionally `(cellValuesChange)` in the template and apply each change's `newRow` at `sourceIndex` in a fresh array. Nested children require application updates. Bind controlled outputs before initialization since the component checks listeners when inputs change.

The `rowClick` and `rowDoubleClick` outputs carry the source record. The `selectionChange` output carries selected row IDs. The component exposes the engine as `grid` after initialization.
