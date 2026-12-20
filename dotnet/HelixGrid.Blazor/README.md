# HelixGrid.Blazor

A .NET 10 Razor component for interactive Blazor Server and WebAssembly. The NuGet package includes the Helix DOM renderer and stylesheet. Applications need no npm dependencies.

## Install from a local package

To create the package from the Helix Grid repository, install the .NET 10 SDK, Node.js and pnpm, then run the following from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm pack:blazor
```

The output is `dist/nuget/HelixGrid.Blazor.0.1.0.nupkg`. From the consuming project directory, add the local feed alongside your normal NuGet sources. Replace the path with the absolute directory containing the package.

```sh
dotnet nuget add source /path/to/helix-grid/dist/nuget --name HelixLocal
dotnet add package HelixGrid.Blazor --version 0.1.0
```

For a Blazor Web App with interactive WebAssembly, add the package to the client project. For Blazor Server, add it to the server project. Include the stylesheet in the host page's head (App.razor or wwwroot/index.html).

```html
<link rel="stylesheet" href="_content/HelixGrid.Blazor/helix.css" />
```

## Render a grid

Use this page in an app configured for interactive server rendering. For interactive WebAssembly, place the page in the client project and change the render mode to `InteractiveWebAssembly`. For standalone WebAssembly or an app with global interactivity, omit the render mode directive. Static SSR alone cannot run the grid.

```razor
@page "/products"
@using HelixGrid.Blazor
@using static Microsoft.AspNetCore.Components.Web.RenderMode
@rendermode InteractiveServer

<HelixGrid TItem="Product" Items="products" Columns="columns" Height="400px" />

@code {
    public record Product(string Name, int Price);
    private readonly Product[] products = [new("Tea", 12), new("Coffee", 18)];
    private readonly HelixColumn[] columns = [
        new("name", "Product"), new("price", "Price", Type: "number")
    ];
}
```

Use the serialized JSON property names for columns and `RowIdField`. Blazor serializes `Price` as `price` by default. A row ID must be a stable, unique number or string. Columns support text, number, boolean and date types.

## Updates and events

- Replace the `Items` or `Columns` collection when it changes. For in-place changes, call `Refresh()` through a component reference. This also reloads remote data.
- Use `RowClicked` to receive a row. Set `Editable: true` on a column and handle `CellsChanged` to persist edits. Apply the batch in order. Each edit contains the field, source index and updated row. Validate values and permissions on the server before saving. For remote data, identify records by stable IDs because indexes are page-relative.
- Set `QuickFilter`, `Theme` (light, dark or auto), `SideBar`, `Pagination` and `PageSize` as needed. Local mode transfers the entire collection to the browser. Large edit batches can exceed SignalR message limits.

## Load data on demand

Supply `ItemsProvider` instead of `Items` for large datasets. The callback receives a `GridRequest` and a cancellation token for component disposal. Apply the requested filters and sort to an authorized query, then return a `GridPage<TItem>` with rows from Start inclusive to End exclusive and the filtered total. Allowlist column IDs and operators before building queries. In WebAssembly, use an HTTP API for database access.

The [Products example](https://github.com/shafakyildiz/helix-grid/blob/main/dotnet/examples/Products.razor) demonstrates local edits, paging, sorting and quick filtering. Copy it into the same project as your page and render `<Products />` inside the interactive page.
