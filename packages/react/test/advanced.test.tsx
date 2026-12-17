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
