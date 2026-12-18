import { it, expect, vi } from 'vitest';
import { createGrid } from '@helixgrid/core';

const rows = [{a:1,b:2},{a:3,b:4}];
const make = () => createGrid({data:rows,columns:[{field:'a',editable:true},{field:'b',editable:true}]});
const first = {row:0,col:0};

it('defers callbacks and can discard a multi-cell draft without changing the source', () => {
  const grid = make();
  const changed = vi.fn();
  grid.callbacks.onCellValuesChange = changed;
  grid.startBatchEdit();
  grid.setFocusedCell(first);
  grid.pasteText('8\t9');
  expect(grid.state.data[0]).toEqual({a:8,b:9});
  expect(grid.getPendingChanges()).toHaveLength(2);
  expect(changed).not.toHaveBeenCalled();
  grid.cancelBatchEdit();
  expect(grid.state.data).toBe(rows);
  expect(grid.canUndo()).toBe(false);
  expect(changed).not.toHaveBeenCalled();
});

it('replays repeated edits in order, including a second edit on the same cell', () => {
  const grid = make();
  grid.startBatchEdit();
  grid.setCellValue(first,10);
  grid.setCellValue({row:0,col:1},20);
  grid.setCellValue(first,30);
  grid.commitBatchEdit();
  expect(grid.state.data[0]).toEqual({a:30,b:20});
  grid.undo();
  expect(grid.state.data).toEqual(rows);
  grid.redo();
  expect(grid.state.data[0]).toEqual({a:30,b:20});
});

it('emits one batch for controlled data, and never restores a stale draft over new data', () => {
  const grid = make();
  const changed = vi.fn();
  grid.callbacks.onCellValuesChange = changed;
  grid.startBatchEdit();
  grid.setCellValue(first,4);
  grid.setCellValue({row:1,col:0},5);
  grid.commitBatchEdit();
  expect(changed).toHaveBeenCalledTimes(1);
  grid.startBatchEdit();
  grid.setCellValue(first,10);
  grid.setData([{a:99,b:0}]);
  grid.cancelBatchEdit();
  expect(grid.state.data[0].a).toBe(99);
  expect(grid.isBatchEditing()).toBe(false);
});

it('copies quoted headers, transforms pasted cells and cancels a paste before editing', () => {
  const grid = make();
  grid.setCellRanges([{start:first,end:{row:0,col:1}}]);
  grid.clipboard = {includeHeaders:true,copyCell:text => 'cell\t'+text};
  expect(grid.getSelectionText()).toBe('A\tB\n"cell\t1"\t"cell\t2"');
  grid.clipboard = {beforePaste:()=>null};
  expect(grid.pasteText('3')).toEqual([]);
  grid.clipboard = {beforePaste:matrix=>matrix.slice(1),pasteCell:(text,col)=>col.id==='a'?text.trim():null};
  grid.pasteText('A\tB\n 8 \t7');
  expect(grid.state.data[0]).toEqual({a:8,b:2});
});
