// @vitest-environment jsdom
import {fireEvent} from '@testing-library/react';
import {expect,it} from 'vitest';
import {installDomStubs, renderGrid, bodyRows} from './helpers';

installDomStubs();
it('builds OR rules, combines them with a column filter, then clears the model', () => {
  const {container,getByText,getAllByLabelText} = renderGrid({
    columns:[{field:'city'},{field:'age', type:'number'}],
    data:[{city:'Rome',age:4},{city:'Paris',age:7},{city:'Oslo',age:1}],
    sideBar:{defaultToolPanel:'filters'},
    initialState:{filters:{age:{kind:'multi',join:'and',filters:[
      {kind:'number',op:'gt',value:1}, {kind:'number',op:'lt',value:8},
    ]}}},
  });
  expect(bodyRows(container)).toHaveLength(2);
  fireEvent.click(getByText('Advanced filter'));
  fireEvent.click(getByText('Add rule'));
  fireEvent.change(getAllByLabelText('Match conditions')[0],{target:{value:'or'}});
  ['Rome','Oslo'].forEach((value,i)=>fireEvent.change(getAllByLabelText('Filter operand')[i],{target:{value}}));
  fireEvent.click(getByText('Apply rules'));
  expect(bodyRows(container)).toHaveLength(1);
  fireEvent.click(getByText('Clear all'));
  expect(bodyRows(container)).toHaveLength(3);
});

it('edits raw formulas and displays recalculated values in unchanged rows', () => {
  const {container} = renderGrid({
    columns:[{field:'qty',type:'number',editable:true},{field:'result',type:'number',formula:true,editable:true}],
    data:[{qty:1,result:'=A2*2'}, {qty:2,result:''}],
  });
  const cell = (r:number, c:number) => container.querySelector<HTMLElement>('[data-row="'+r+'"] [data-col="'+c+'"]')!;
  expect(cell(0,1).textContent).toBe('4');
  fireEvent.doubleClick(cell(0,1));
  const editor = cell(0,1).querySelector('input')!;
  expect(editor.value).toBe('=A2*2');
  fireEvent.change(editor,{target:{value:'=A2*5'}});
  fireEvent.keyDown(editor,{key:'Enter'});
  expect(cell(0,1).textContent).toBe('10');
  fireEvent.doubleClick(cell(1,0));
  const input = cell(1,0).querySelector('input')!;
  fireEvent.change(input,{target:{value:'3'}});
  fireEvent.keyDown(input,{key:'Enter'});
  expect(cell(0,1).textContent).toBe('15');
});
