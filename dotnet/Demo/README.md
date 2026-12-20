# Helix Grid Blazor starter

[Use this template](https://github.com/shafakyildiz/helix-grid/generate) to create a repository with the grid sources and demos. Clone your copy. With Node.js, pnpm and the .NET 10 SDK installed, run these commands from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm demo:blazor
```

Open [Blazor Server](http://127.0.0.1:5276/) or [WebAssembly](http://127.0.0.1:5276/wasm). The command builds the renderer, generates the local NuGet package and starts the app. The demo references the component project directly, so no NuGet feed setup is required.

Edit [Inventory.razor](./Client/Inventory.razor) to change the columns, data and event handlers. The sample uses 1,000 generated products. Double-click a stock or price cell and press Enter to update the totals. Changes reset when you reload or switch modes.
