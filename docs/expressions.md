# Calculations and advanced filters

## Computed columns

Add a read-only formula column to a flat grid. Use stable IDs in brackets for same-row values. A1 references always use the original input order, excluding internal columns. Sorting and filtering do not move these addresses.

```ts
const columns = [
  {field:'qty', editable:true},
  {field:'price', editable:true},
  {id:'amount', formula:'=ROUND([qty]*[price],2)'},
  {id:'share', formula:'=IF(SUM(C1:C3)>0, [amount]/SUM(C1:C3), 0)'},
];
```

Arithmetic supports parentheses, unary minus, +, -, *, /, ^, comparisons and numeric IF, SUM, AVERAGE, COUNT, MIN, MAX, ROUND and ABS. Functions accept rectangular ranges. Blank numeric inputs become zero and COUNT includes them. Only the selected IF branch runs. Formula strings never execute JavaScript. Invalid addresses, cycles, divide-by-zero and invalid numeric inputs display error markers. The parser accepts up to 4,096 characters and 100,000 cells per range.

Use distinct row objects. Edits, undo and replacement data arrays invalidate cached results. Formulas evaluate against the currently supplied data, so remote pages do not provide global addresses. Formula columns are defined in code. Typing a string starting with an equals sign into an ordinary cell never executes it. Exports contain values.

## Combine filters

Open the Filters tool panel and expand **Advanced filter**. Choose a column, comparison and value. Add rules to combine conditions on the same or different columns. Each group has an All or Any selector, as does the outer collection of groups. Use **Apply rules** to update the model and **Reset rules** to remove only the advanced expression. The grid stores it in the reserved `__hx_advanced` filter entry. It combines with normal column filters and quick search using AND.

For a single column you can also compose existing predicates directly.

```ts
grid.setFilter('price', {kind:'multi',join:'and',filters:[
  {kind:'number',op:'gte',value:5},
  {kind:'number',op:'lt',value:10},
]});
```

Advanced rules operate on row fields and belong at the top level. Custom predicates cannot round-trip through JSON. Remote sources must interpret the same filter model on the server.

## Custom functions

Formulas support `SUM`, `AVERAGE`, `COUNT`, `MIN`, `MAX`, `ABS`, `ROUND` and `IF`. Add your own with the `formulaFunctions` option. A function receives its arguments as numbers, with ranges flattened, and returns a number. Names are matched without regard to case, and built-in names win.

```tsx
<HelixGrid
  formulaFunctions={{ TAX: (amount) => amount * 0.2, CLAMP: (x, lo, hi) => Math.min(hi, Math.max(lo, x)) }}
  columns={[{ field: 'net', type: 'number' }, { id: 'tax', formula: '=TAX([net])' }]}
/>
```

A function that returns something other than a number shows `#VALUE!`.

## Editable expressions

Use `{field: 'result', formula: true, editable: true, type: 'number'}` to let users enter formulas alongside literal numbers. Type `=A1*2` or paste a formula into an opted-in cell. The editor and undo history retain the raw source string. Display, copy, sorting and export use the calculated result. For controlled data, keep the formula string in the row when processing changes. Fill-down and handle dragging shift A1 references by the difference in source coordinates. Lock both axes with `$A$1`, the row with `A$1` or the column with `$A1`. Moving a reference before column A or row 1 produces `#REF!`. Use bracketed column names such as `=[qty]*[price]` for references relative to each row.
