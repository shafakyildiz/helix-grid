import { expect, it } from 'vitest';
import { Grid } from '../src';

function sales() {
  return new Grid({
    columns: [{ field: 'region' }, { field: 'quarter' }, { field: 'amount', aggregate: 'sum' },
      { field: 'qty', aggregate: values => values.length }],
    data: [
      { region: 'West', quarter: 1, amount: 5, qty: 2 },
      { region: 'West', quarter: 1, amount: 6, qty: 2 },
      { region: 'East', quarter: 1, amount: 3, qty: 2 },
      { region: 'East', quarter: 2, amount: 7, qty: 2 },
    ],
    initialState: { pivotMode: true, groupBy: ['region'], pivotColumns: ['quarter'] },
  });
}

it('projects sparse pivot values and sorts by generated columns without changing source definitions', () => {
  const grid = sales();
  const model = grid.getRowModel();
  expect(model.count).toBe(2);
  const [label, amount, qty, other] = grid.getLayout(900).ordered;
  expect(model.get(0)).toMatchObject({ aggregates: { [label.id]: 'West', [amount.id]: 11, [qty.id]: 2 } });
  expect(model.get(0)).not.toHaveProperty(['aggregates', other.id]);
  grid.setFocusedCell({ row: 0, col: 0 });
  grid.moveFocus(0, 3, true);
  expect(grid.getSelectionText()).toBe('West\t11\t2\t');
  grid.toggleSort(amount.id);
  expect(grid.getRowModel().get(0)).toMatchObject({ value: 'East' });
  grid.setPivotMode(false);
  expect(grid.getLayout(900).ordered.map(c => c.id)).toEqual(['region', 'quarter', 'amount', 'qty']);
  expect(grid.getRowCount()).toBe(6);
});

it('recomputes filtered totals and distinguishes dimension tuples', () => {
  const grid = sales();
  grid.setGroupBy([]);
  grid.setPivotColumns(['region', 'quarter']);
  expect(grid.getLayout(900).ordered).toHaveLength(7);
  grid.setQuickFilter('West');
  expect(grid.getLayout(900).ordered).toHaveLength(3);
  expect(grid.getRowModel().get(0)).toMatchObject({ value: 'Total', count: 2 });
});

it('guards against accidental high-cardinality axes', () => {
  const grid = sales();
  grid.setData(Array.from({ length: 501 }, (_, quarter) => ({ region: 'A', quarter, amount: 1, qty: 1 })));
  expect(grid.getPivotResult()?.overflow).toBe(true);
  expect(grid.getLayout(900).ordered).toHaveLength(4);
});

it('calculates grand totals from underlying records and drills through filtered cells', () => {
  const grid = sales();
  grid.setPivotTotals(true);
  const result = grid.getPivotResult()!;
  if (result.overflow) throw Error('Unexpected pivot overflow');
  const { columns, model } = result;
  expect(model.count).toBe(3);
  const grand = model.get(2)!;
  const total = columns.at(-2)!.id;
  expect(grand).toMatchObject({value: 'Grand total', aggregates: {[total]: 21}});
  expect(result.drillDown(String(grand.id), columns[1].id)).toHaveLength(3);
  expect(result.drillDown(String(model.get(0)!.id), total)).toHaveLength(2);
  grid.setPivotTotals(false);
  expect(grid.getRowCount()).toBe(2);
});
