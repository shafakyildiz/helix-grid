import { it, expect } from 'vitest';
import { Grid } from '../src';

it('evaluates dependencies, range references and lazy IF branches after edits and undo', () => {
  const g = new Grid({
    data: [{qty:2, price:3},{qty:1,price:4}],
    columns: [{field:'qty', editable:true}, {field:'price'}, {id:'cost',formula:'=[qty]*[price]'},
      {id:'sum',formula:'=IF([qty]>0, SUM(C1:C2), 1/0)'}, {id:'cycle',formula:'=E1'},
      {id:'invalid',formula:'=window.alert(1)'}, {id:'ref',formula:'=A99'}],
  });
  const read = () => g.state.columns.map(c => c.getValue(g.state.data[0]));
  expect(read()).toEqual([2,3,6,10,'#CYCLE!','#REF!','#REF!']);
  g.setCellValue({row:0,col:0},4);
  expect(read()[3]).toBe(16);
  g.undo();
  expect(read()[3]).toBe(10);
  g.setSort([{colId:'cost',dir:'asc'}]);
  expect(g.getRowModel().get(0)?.id).toBe(1);
});
