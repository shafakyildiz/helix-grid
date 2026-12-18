import { expect, it } from 'vitest';
import { Grid, subtractRange } from '../src';
const cell = (row:number, col:number) => ({row,col});
const range = (r:number,c:number,r1=r,c1=c) => ({start:cell(r,c),end:cell(r1,c1)});
function create() {
  return new Grid({
    data: [1,3,0,0].map((a,i)=>({a,b:i+5,name:'Row '+i})),
    columns:[{field:'a',type:'number',editable:true},{field:'b',type:'number',editable:true},{field:'name'}],
  });
}

it('splits overlapping rectangles and copies each cell only once', () => {
  const grid=create();
  expect(subtractRange(range(0,0,2,2),range(1,1))).toHaveLength(4);
  grid.setCellRanges([range(0,0,1,0),range(1,0,1,1)]);
  expect(grid.getSelectionText()).toBe('1\n3\t6');
  expect(grid.clearSelectedCells()).toHaveLength(3);
  expect(grid.undo()).toHaveLength(3);
  grid.setFocusedCell(cell(2,1));
  expect(grid.getCellRanges()).toHaveLength(1);
});

it('fills a numeric series in either direction and undoes it atomically', () => {
  const grid=create();
  grid.fillRange(range(0,0,1,0),cell(3,0));
  expect(grid.state.data.map(row=>row.a)).toEqual([1,3,5,7]);
  expect(grid.undo()).toHaveLength(2);
  grid.fillRange(range(1,0,2,0),cell(0,0));
  expect(grid.state.data[0].a).toBe(6);
  grid.fillRange(range(0,0),cell(0,1));
  expect(grid.state.data[0].b).toBe(6);
});

it('finds displayed text, wraps, reverses and respects filters', () => {
  const grid=create();
  expect(grid.findCell('ROW')).toEqual(cell(0,2));
  expect(grid.findCell('row',true)).toEqual(cell(3,2));
  grid.setQuickFilter('Row 1');
  expect(grid.findCell('Row 3')).toBeNull();
});

it('shifts relative references on both axes while preserving locked axes, IDs and exponents', () => {
  const grid = new Grid({
    data: [{a:2,b:3,c:'=SUM($A$1:A1)+A$1+$A1+[a]+1e2',d:''},{a:4,b:5,c:'',d:''}],
    columns:[{field:'a'},{field:'b'},{field:'c',editable:true,formula:true},{field:'d',editable:true,formula:true}],
  });
  grid.setCellRanges([range(0,2,1,2)]);
  grid.fillDown();
  expect(grid.state.data[1].c).toBe('=SUM($A$1:A2)+A$1+$A2+[a]+1e2');
  grid.fillRange(range(0,2,1,2),cell(1,3));
  expect(grid.state.data[1].d).toBe('=SUM($A$1:B2)+B$1+$A2+[a]+1e2');
  expect(grid.state.columns[3].getValue(grid.state.data[1])).toBe(125);
  grid.undo();
  expect(grid.state.data[1].d).toBe('');
});

it('fills by source coordinates across filtered rows and rejects negative addresses', () => {
  const grid = new Grid({
    data: [{a:'keep',b:'=A1'},{a:'skip',b:''},{a:'keep',b:''}],
    columns:[{field:'a'},{field:'b',editable:true,formula:true}],
  });
  grid.setQuickFilter('keep');
  grid.fillRange(range(0,1),cell(1,1));
  expect(grid.state.data[2].b).toBe('=A3');
  expect(grid.state.data[1].b).toBe('');
  const reverse = new Grid({
    data:[{x:''},{x:'=A1'}],
    columns:[{field:'x',editable:true,formula:true}],
  });
  reverse.fillRange(range(1,0),cell(0,0));
  expect(reverse.state.columns[0].getValue(reverse.state.data[0])).toBe('#REF!');
});
