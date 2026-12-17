// @vitest-environment jsdom
import { fireEvent, waitFor } from '@testing-library/react';
import { expect, it } from 'vitest';
import { installDomStubs, renderGrid } from './helpers';

installDomStubs();

it('updates a linked chart after filtering and switches series type', async () => {
  const { container, getByLabelText, setProps } = renderGrid({
    data: [{ name: 'Tea', value: -5, history: [1, 2, 5] }, { name: 'Cocoa', value: 6, history: [2, 1] }],
    columns: [{ field: 'name' }, { field: 'value', type: 'number' }, { field: 'history', meta: { sparkline: true } }],
    sideBar: { defaultToolPanel: 'columns' },
  });
  expect(getByLabelText('Trend: 1, 2, 5')).toBeTruthy();
  fireEvent.click(container.querySelector('.hx-chart-panel summary')!);
  await waitFor(() => expect(getByLabelText('Tea: -5')).toBeTruthy());
  fireEvent.click(getByLabelText('Tea: -5'));
  expect(container.querySelector('.hx-focused')?.textContent).toBe('-5');
  fireEvent.change(getByLabelText('Chart type'), { target: { value: 'Line' } });
  expect(container.querySelector('.hx-chart polyline')).toBeTruthy();
  setProps({ quickFilter: 'Cocoa' });
  expect(container.querySelectorAll('.hx-chart circle')).toHaveLength(1);
  expect(container.querySelector('.hx-chart output')?.textContent).toContain('Cocoa');
});

it('shows the pivot summary in the grid without source row expanders', () => {
  const { container } = renderGrid({
    data: [{ name: 'Tea', value: 4 }, { name: 'Tea', value: 2 }],
    columns: [{ field: 'name' }, { field: 'value', aggregate: 'sum' }],
    initialState: { pivotMode: true, pivotColumns: ['name'] },
  });
  expect(container.querySelector('.hx-body')?.textContent).toBe('Total6');
  expect(container.querySelector('.hx-group-toggle')).toBeNull();
});

it('toggles totals and opens the focused pivot cell source records', () => {
  const {container,getByText} = renderGrid({
    data:[{city:'A', quarter:'Q1', cost:2},{city:'A',quarter:'Q1',cost:3}],
    columns:[{field:'city'}, {field:'quarter'}, {field:'cost',aggregate:'sum'}],
    initialState:{pivotMode:true, groupBy:['city'], pivotColumns:['quarter'],focusedCell:{row:0,col:1}},
    sideBar:{defaultToolPanel:'columns'},
  });
  fireEvent.click(getByText('Pivot totals'));
  expect(container.querySelector('.hx-body')?.textContent).toContain('Grand total');
  fireEvent.click(getByText('Show source rows'));
  expect(container.querySelectorAll('.hx-pivot-scroll tbody tr')).toHaveLength(2);
});

it('renders area and pie views with a configurable sample', async () => {
  const { container, getByLabelText } = renderGrid({
    data: Array.from({length:80},(_,i)=>({value:i+1})),
    columns: [{field:'value', type:'number'}],
    sideBar:{defaultToolPanel:'columns'},
  });
  fireEvent.click(container.querySelector('.hx-chart-panel summary')!);
  await waitFor(()=>expect(getByLabelText('Chart type')).toBeTruthy());
  fireEvent.change(getByLabelText('Chart type'),{target:{value:'Area'}});
  expect(container.querySelector('.hx-chart polygon')).toBeTruthy();
  fireEvent.change(getByLabelText('Chart sample size'),{target:{value:'100'}});
  fireEvent.change(getByLabelText('Chart type'),{target:{value:'Pie'}});
  expect(container.querySelectorAll('.hx-chart g path')).toHaveLength(80);
});
