# Pivot tables and charts

## Pivot an order list

Open **Columns** in the side bar and enable **Pivot mode**. Drag a product field into **Row groups**, a quarter into **Column labels**, and the order amount into **Values**. Select an aggregation from the value column's menu. The same configuration can be supplied on creation.

```ts
import { Grid } from '@helixgrid/core';

const grid = new Grid({
  columns: [
    { field: 'product' },
    { field: 'quarter' },
    { field: 'amount', type: 'number', aggregate: 'sum' },
  ],
  data: [
    { product: 'Tea', quarter: 'Q1', amount: 12 },
    { product: 'Tea', quarter: 'Q1', amount: 8 },
    { product: 'Tea', quarter: 'Q2', amount: 5 },
  ],
  initialState: {
    pivotMode: true,
    pivotColumns: ['quarter'],
    groupBy: ['product'],
  },
});
```

| Product | Q1 · sum Amount | Q2 · sum Amount |
| --- | ---: | ---: |
| Tea | 20 | 5 |

Each distinct tuple of row fields produces one read-only summary. Omit row groups for a single total. Multiple label fields and multiple measures are supported. A missing combination stays blank. Filters run before aggregation. Click generated headers to sort summaries, or copy a selected range as TSV. Disable pivot mode to restore the source columns.

The browser computes summaries over local, flat data. Tree data and ordinary remote sources bypass local pivoting. The [server model](./data-source.md#server-projections) can project a pivot before paging. Without a label or measure the normal grid remains visible. More than 1,000 generated measure columns triggers a fallback to source rows, reported by `grid.getPivotResult()?.overflow`. Narrow the data with a filter or choose fewer label fields.

## Chart the current view

Enable the side bar, open **Columns → Chart**, and choose a numeric column and bar, line, area, pie, scatter, bubble, histogram, heatmap, treemap or waterfall display. Hover or focus points to read values. Click a point to focus its source cell. Sorting, filtering and pivoting update the chart. Choose a sample of 50 to 1,000 rows, starting at the first row or the start of the current cell selection with **Range only**. The panel skips nonnumeric values. Pie charts require nonnegative values and a positive total. Add `type: 'number'` when a numeric column begins with an empty value.

### Scatter, bubble, histogram, heatmap, treemap and waterfall

The same panel draws six more chart types from the rows in the sample:

| Type | Shows | Options |
| --- | --- | --- |
| **Scatter** | One dot per row: the chosen value against another numeric column. | **X** column, **Trend line** (least squares). |
| **Bubble** | A scatter whose dot area follows a third numeric column. | **X** and **Size** columns. |
| **Histogram** | How the chosen value is distributed, in equal bins with round edges. | **Auto bins** (Sturges' rule) or 5, 10, 20, 30. |
| **Heatmap** | The chosen value aggregated for every pair of two categories, darker for larger values. | **Rows** and **Columns** categories, and sum, average, min, max or count. |
| **Treemap** | The chosen value summed by category, as tiles whose area matches each total (squarified layout). | **Group** category. |
| **Waterfall** | How each category's sum adds to or subtracts from a running total, in the grid's current order. Rises use the accent color, falls red, the total grey. | **Group** category, **Total** bar. |

Heatmaps, treemaps and waterfalls start with the text columns that have the fewest distinct values. The heatmap shows up to 30 labels on each axis; treemaps and waterfalls merge groups past the 29th into one **Other** tile or bar. Treemaps leave out groups whose total is zero or negative. Sort the grid to reorder a waterfall's steps. Set `--hx-chart-negative` to change the color of falling steps. Axis ranges and labels are written as text, so they stay readable in the narrow side bar.

Histograms, heatmaps, treemaps and waterfalls filter the grid: click a histogram bar to keep the rows in its range, a heatmap cell to keep the rows with both of its labels, or a treemap tile or waterfall step to keep the rows of that group. **Clear chart filter** removes the filters the chart set. Click a scatter or bubble dot to focus its row's cell. Every mark can be reached with Tab and activated with Enter or Space.

The binning and aggregation are exported from `@helixgrid/core` as `histogram`, `heatmap`, `trendLine`, `squarify`, `waterfall` and `sumBy` for custom charts.

### Sparklines

For a line inside each row, supply an array of numbers and enable the sparkline hint.

```ts
const columns = [{ field: 'history', meta: { sparkline: true } }];
const data = [{ history: [3, 8, 5, 12, 9] }];
```

React also exports `GridChart` with a `grid` prop and `Sparkline` with a `values` prop. The side bar and column hint work in the shared React, Vue and Angular grid.

## Totals and source rows

Enable **Pivot totals** under **Columns** or call `grid.setPivotTotals(true)`. Each measure gets a total column. Grouped pivots also get a grand total row. All totals apply the aggregate to the original filtered records, so an average is weighted by the underlying record count.

Focus a pivot cell and click **Show source rows** in the Columns panel to inspect matching local records in pages of 20. For programmatic access, call `result.drillDown(rowId, columnId)` on a non-overflowing local `grid.getPivotResult()`. A row label matches every axis in that row. Use [drillThroughRemote](./export.md#export-all-filtered-source-records) for server projections.

## Summarize a chart sample

In the shared renderer, open **Columns → Chart**, choose a numeric value and a category, then select **Sum**, **Average**, **Min**, **Max** or **Count**. Categories use the displayed sample in first-seen order. Aggregation skips group headers and includes only finite numeric observations. Count reports the number of these observations. Collapsed children and records outside the sample are excluded. For totals over all filtered records, use a pivot.

Click an aggregated point to focus its first contributing row. **Download SVG** saves the current plot with category and value tooltips. The downloaded plot is static.
