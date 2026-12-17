# @helixgrid/angular

In an Angular 22.3.3 or later 22.x application, install the grid with `pnpm add @helixgrid/angular`. Import the theme once in your global stylesheet.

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

The component supports virtual rows and columns, pinned columns, formatters and light, dark or auto themes. Inline editing, drag-and-drop and tool panels are outside the current Angular API.
