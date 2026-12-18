import {expect,it} from 'vitest';
import {compileFilter, createGrid} from '@helixgrid/core';

it('restores a calendar condition after JSON serialization', () => {
  const options = {data:[{date:new Date(2026,2,8,23,59)},{date:new Date(2026,2,9)}],columns:[{field:'date' as const}]};
  const first = createGrid(options);
  first.setFilterState({date:{kind:'date',op:'on',value:'2026-03-08'}});
  const copy = createGrid(options);
  copy.setState(JSON.parse(JSON.stringify(first.getState())));
  expect(copy.getFilterState()).toEqual(first.getFilterState());
  expect(copy.getRowCount()).toBe(1);
  expect(copy.getRowModel().get(0)).toMatchObject({data:options.data[0]});
});

it('respects inclusive calendar boundaries and rejects missing or impossible dates', () => {
  const test = compileFilter({kind:'date',op:'between',value:'',value2:'2026-11-01'});
  expect(test(new Date(2026,10,1,23,59))).toBe(true);
  expect(test('2026-11-02')).toBe(false);
  expect(test('2026-02-30')).toBe(false);
  expect(test(null)).toBe(false);
  expect(compileFilter({kind:'date',op:'after',value:'2026-12-31'})('2027-01-01')).toBe(true);
  expect(compileFilter({kind:'date',op:'before',value:'2026-12-31'})('2026-12-31')).toBe(false);
});
