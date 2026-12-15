# Theming

Every visual choice in Helix is a CSS custom property declared on `.hx-root`. Because they are declared on `.hx-root` itself, setting them on an ancestor has no effect. Override them on `.hx-root`, usually through a class you pass with `className`.

```css
@import '@helixgrid/react/styles.css';
```

## CSS variables

| Variable | Light | Dark | Used for |
|---|---|---|---|
| `--hx-font` | `'Inter', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif` | (same) | Font family |
| `--hx-font-size` | `13px` (`12.5px` when compact) | (same) | Base font size. Header text is 0.5px smaller. |
| `--hx-font-mono` | `ui-monospace, 'SF Mono', 'JetBrains Mono', Menlo, monospace` | (same) | Monospace font. Not used by the core stylesheet; available to your cell renderers. |
| `--hx-bg` | `#ffffff` | `#111113` | Grid and row background |
| `--hx-fg` | `#18181b` | `#ededef` | Text |
| `--hx-fg-muted` | `#71717a` | `#a0a0a8` | Secondary text, group chevrons, aggregates |
| `--hx-fg-subtle` | `#a1a1aa` | `#6b6b74` | Inactive sort icons, empty state |
| `--hx-border` | `#ececef` | `#222226` | Row and pinned-region borders, header separators |
| `--hx-border-strong` | `#dcdce0` | `#2e2e33` | Outer border, header bottom border, checkbox border |
| `--hx-header-bg` | `#fafafa` | `#161618` | Header background |
| `--hx-header-fg` | `#52525b` | `#b4b4bc` | Header text |
| `--hx-row-hover` | `#f7f7f8` | `#19191c` | Hovered row and header cell |
| `--hx-row-odd` | `#fbfbfc` | `#141416` | Odd rows when `striped` |
| `--hx-accent` | `#4f46e5` | `#8b83ff` | Focus ring, active sort, checkboxes, filter dot, caret |
| `--hx-accent-fg` | `#ffffff` | `#0b0b0d` | Checkmark color on the accent |
| `--hx-accent-soft` | `rgba(79, 70, 229, 0.08)` | `rgba(139, 131, 255, 0.14)` | Selected row background |
| `--hx-accent-softer` | `rgba(79, 70, 229, 0.05)` | `rgba(139, 131, 255, 0.08)` | Lighter accent tint. Not used by the core stylesheet; available to your renderers. |
| `--hx-range-bg` | `rgba(79, 70, 229, 0.09)` | `rgba(139, 131, 255, 0.14)` | Cell range background |
| `--hx-range-border` | `rgba(79, 70, 229, 0.55)` | `rgba(139, 131, 255, 0.6)` | Cell range border. Not used by the core stylesheet today. |
| `--hx-group-bg` | `#fcfcfd` | `#141416` | Group row background |
| `--hx-pinned-shadow` | `rgba(24, 24, 27, 0.07)` | `rgba(0, 0, 0, 0.45)` | Shadow at pinned region edges while scrolled |
| `--hx-radius` | `10px` | (same) | Outer corner radius |
| `--hx-cell-px` | `12px` (`10px` compact, `16px` comfortable) | (same) | Horizontal cell padding |
| `--hx-focus-ring` | `0 0 0 1.5px var(--hx-accent) inset` | (same) | `box-shadow` of the focused cell |
| `--hx-resize-handle` | `var(--hx-accent)` | (same) | Column resize indicator |
| `--hx-scrollbar` | `rgba(24, 24, 27, 0.18)` | `rgba(255, 255, 255, 0.16)` | Scrollbar thumb |
| `--hx-scrollbar-hover` | `rgba(24, 24, 27, 0.32)` | `rgba(255, 255, 255, 0.3)` | Hovered scrollbar thumb |

The grid also sets two read-only variables on `.hx-viewport` that your CSS can use: `--hx-row-height` and `--hx-header-height` (in px).

## Dark mode

The `theme` prop controls the `data-theme` attribute on `.hx-root`:

| `theme` | Result |
|---|---|
| `'light'` (default) | Always light |
| `'dark'` | Always dark |
| `'auto'` | Follows the OS through `prefers-color-scheme` |

```tsx
<HelixGrid data={rows} columns={columns} theme="auto" />
```

The dark theme also sets `color-scheme: dark`, so native scrollbars and inputs match.

## Density

```tsx
<HelixGrid density="compact" … />   // 30px rows, 10px cell padding, 12.5px font
<HelixGrid density="normal" … />    // 36px rows (default)
<HelixGrid density="comfortable" … /> // 44px rows, 16px cell padding
```

`rowHeight` overrides the density's row height. The header height defaults to `max(rowHeight + 4, 36)`; set `headerHeight` to override it. Density is also exposed as `data-density` on `.hx-root` for your own CSS.

## Custom theme

Override variables on a class:

```css
.hx-root.ocean {
  --hx-font: 'IBM Plex Sans', system-ui, sans-serif;
  --hx-radius: 6px;
  --hx-accent: #0ea5e9;
  --hx-accent-fg: #ffffff;
  --hx-accent-soft: rgba(14, 165, 233, 0.1);
  --hx-accent-softer: rgba(14, 165, 233, 0.05);
  --hx-range-bg: rgba(14, 165, 233, 0.12);
  --hx-range-border: rgba(14, 165, 233, 0.6);
  --hx-header-bg: #f0f9ff;
  --hx-header-fg: #075985;
}

/* Dark variant of the same theme */
.hx-root.ocean[data-theme='dark'] {
  --hx-bg: #0b1220;
  --hx-header-bg: #0f1a2e;
  --hx-header-fg: #7dd3fc;
  --hx-border: #1e293b;
  --hx-border-strong: #273449;
  --hx-accent: #38bdf8;
  --hx-accent-fg: #0b1220;
}
```

```tsx
<HelixGrid className="ocean" theme={isDark ? 'dark' : 'light'} data={rows} columns={columns} />
```

Two notes:

- The built-in dark values are set by `.hx-root[data-theme='dark']`. To override them, use a selector at least that specific, as in the example above.
- With `theme="auto"`, the dark values are applied in a `prefers-color-scheme: dark` media query on `.hx-root:not([data-theme])`. Pair a custom theme with the same media query.

## Styling hooks

Useful class names for targeted CSS:

| Selector | Element |
|---|---|
| `.hx-root` | Outer container (`data-theme`, `data-density`) |
| `.hx-viewport` | The single scroll container (`role="grid"`) |
| `.hx-header`, `.hx-header-cell` | Header row and cells (`data-col-id`) |
| `.hx-row`, `.hx-cell` | Body rows and cells |
| `.hx-row.hx-selected`, `.hx-row.hx-odd`, `.hx-row.hx-row-focused` | Row states |
| `.hx-cell.hx-focused`, `.hx-cell.hx-in-range`, `.hx-cell.hx-editing` | Cell states |
| `.hx-group-row`, `.hx-group-value`, `.hx-group-count`, `.hx-agg` | Grouping |
| `.hx-region-left`, `.hx-region-center`, `.hx-region-right` | Pinned and center regions |
| `.hx-empty` | Empty-state overlay |

Use `rowClassName(row, index)` and the column `cellClass` option to add your own classes.

Animations and transitions are turned off under `prefers-reduced-motion: reduce`.
