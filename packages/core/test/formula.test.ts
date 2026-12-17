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

it('pastes and undoes formulas, copies results and updates cached cross-row quick search', () => {
  const g = new Grid({
    data: [{a:1,b:'=A2*5'}, {a:8,b:''}],
    columns: [{field:'a',editable:true}, {field:'b', type:'number',formula:true,editable:true}],
  });
  g.setFocusedCell({row:0,col:1});
  expect(g.getSelectionText()).toBe('40');
  g.pasteText('=A2*7');
  expect(g.getSelectionText()).toBe('56');
  g.undo();
  expect(g.state.data[0].b).toBe('=A2*5');
  g.setQuickFilter('40');
  expect(g.getRowCount()).toBe(1);
  g.setData([g.state.data[0], {a:7,b:''}]);
  expect(g.getRowCount()).toBe(0);
  g.setQuickFilter('35');
  expect(g.getRowCount()).toBe(1);
});
