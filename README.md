# Helix

**The best-designed, fastest open-source data grid for React.**

Helix is a headless-core data grid: a framework-agnostic engine (`@helixgrid/core`) and a polished React renderer (`@helixgrid/react`).

- Row & column virtualization — millions of rows at 60fps
- Typed-array sort & filter pipeline (1M rows sorted in milliseconds)
- Sorting (multi), column / quick filters, grouping with aggregates
- Pinned columns, resize, reorder, hide
- Row selection, cell range selection, keyboard navigation, clipboard
- Inline editing
- Themeable with CSS variables, light & dark

## Packages

| Package | Description |
|---|---|
| `@helixgrid/core` | Grid engine: state, row model, layout, virtualization math |
| `@helixgrid/react` | React component and hooks |

## Development

```bash
pnpm install
pnpm dev     # demo app
pnpm test
```

License: MIT
