import { expect, it } from 'vitest';
import { Grid, type GroupRow } from '../src';

function example(groupDefaultExpanded: number, isGroupOpenByDefault?: (g: Omit<GroupRow, 'expanded'>) => boolean) {
  const grid = new Grid({
    data: [{state:'CA',city:'Oakland'}, {state:'CA',city:'Fresno'}, {state:'NY',city:'Buffalo'}],
    columns: [{field:'state'}, {field:'city'}],
    groupDefaultExpanded,
    isGroupOpenByDefault,
  });
  grid.setGroupBy(['state','city']);
  return grid;
}

it('expands local groups to a depth and resets manual toggles atomically', () => {
  const grid = example(1);
  expect(grid.getRowCount()).toBe(5);
  grid.toggleGroup('state:CA/city:Oakland/');
  expect(grid.getRowCount()).toBe(6);
  grid.collapseAll();
  expect(grid.getRowCount()).toBe(2);
  grid.toggleGroup('state:CA/');
  expect(grid.getRowCount()).toBe(4);
  grid.expandAll();
  expect(grid.getRowCount()).toBe(8);
  grid.expandToDepth(1);
  expect(grid.getRowCount()).toBe(5);
  expect(example(-1).getRowCount()).toBe(8);
});

it('supports custom defaults and round-trips manual and bulk changes', () => {
  const create = () => example(0, group => group.count > 1);
  const grid = create();
  expect(grid.getRowCount()).toBe(4);
  grid.toggleGroup('state:NY/');
  grid.toggleGroup('state:CA/');
  expect(grid.getRowCount()).toBe(3);
  const second = create();
  second.setState(JSON.parse(JSON.stringify(grid.getState())));
  expect(second.getRowCount()).toBe(3);
  grid.expandAll();
  second.setState(JSON.parse(JSON.stringify(grid.getState())));
  expect(second.getRowCount()).toBe(8);
});
