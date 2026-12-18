// @vitest-environment jsdom
import { act, fireEvent, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { installDomStubs, renderGrid, key } from './helpers';

installDomStubs();
const data=[1,3,0,0].map((a,i)=>({a,b:10+i,name:'Item '+i}));
const columns=[{field:'a',editable:true,headerGroup:'Numbers'},{field:'b',headerGroup:'Numbers'},{field:'name'}];
function setup(){
  const result=renderGrid({data,columns,fillHandle:true,statusBar:true,enableCellFlash:true,
    pinnedTopRows:[{a:1,b:2,name:'Top'}],pinnedBottomRows:[{a:4,b:6,name:'Total'}],
    sideBar:true, localeText:{Find:'Bul',Sum:'Toplam',Columns:'Sütunlar'}});
  return {...result,cell:(i:number,j=0)=>result.container.querySelector<HTMLElement>(
    '[data-row="'+i+'"] [data-col="'+j+'"]')!};
}

it('pins both bands, groups headers and searches with localized labels',()=>{
  const {container,viewport,cell}=setup();
  const ui=within(container);
  expect(ui.getByText('Numbers').getAttribute('aria-colspan')).toBe('2');
  expect(ui.getByText('Top')).toBeTruthy();
  expect(ui.getByText('Total')).toBeTruthy();
  expect(ui.getByText('Sütunlar')).toBeTruthy();
  key(viewport,'f',{ctrlKey:true});
  const input=ui.getByLabelText('Bul');
  fireEvent.change(input,{target:{value:'item 3'}});
  fireEvent.keyDown(input,{key:'Enter'});
  expect(cell(3,2).classList.contains('hx-focused')).toBe(true);
  fireEvent.keyDown(input,{key:'Escape'});
  expect(ui.queryByLabelText('Bul')).toBeNull();
});

it('uses additive pointer selection, then removes a cell and updates totals',()=>{
  const {container,cell}=setup();
  const select=(node:HTMLElement, ctrlKey=false)=>{
    fireEvent.pointerDown(node,{button:0,ctrlKey});
    fireEvent.pointerUp(window);
  };
  select(cell(0));
  select(cell(1,1),true);
  expect(within(container).getByText('Toplam 12')).toBeTruthy();
  expect(cell(0).classList.contains('hx-in-range')).toBe(true);
  select(cell(1,1),true);
  expect(within(container).getByText('Toplam 1')).toBeTruthy();
});

it('extends a series from the fill handle and undoes the entire operation',()=>{
  const {cell,viewport}=setup();
  fireEvent.pointerDown(cell(0),{button:0});
  fireEvent.pointerUp(window);
  key(viewport,'ArrowDown',{shiftKey:true});
  const original=document.elementFromPoint;
  document.elementFromPoint=()=>cell(3);
  try {
    fireEvent.pointerDown(cell(1).querySelector('.hx-fill')!,{button:0});
    fireEvent.pointerMove(window);
    fireEvent.pointerUp(window);
    expect(cell(3).textContent).toBe('7');
    key(viewport,'z',{ctrlKey:true});
    expect(cell(3).textContent).toBe('0');
  } finally {document.elementFromPoint=original;}
});

it('merges a rectangle and flashes a changed visible cell',()=>{
  const {container,setProps}=renderGrid({data,enableCellFlash:true,columns:[
    {field:'a', rowSpan:r=>r.a===1?2:1,colSpan:2}, {field:'b'},{field:'name'},
  ]});
  const merged=container.querySelector<HTMLElement>('[aria-rowspan="2"]')!;
  expect(merged.getAttribute('aria-colspan')).toBe('2');
  expect(container.querySelectorAll('[data-row="1"] .hx-cell')).toHaveLength(1);
  setProps({data:data.map(row=>({...row,name:'changed'}))});
  expect(container.querySelector('.hx-flash')?.textContent).toBe('changed');
});

it('renders nested header bands and resolves only leaves for sorting and editing',()=>{
  const {container}=renderGrid({data,columns:[{
    header:'Order',children:[{header:'Amounts',children:[{field:'a'},{field:'b'}]},{field:'name'}],
  }]});
  expect(within(container).getByText('Order').getAttribute('aria-colspan')).toBe('3');
  expect(within(container).getByText('Amounts').getAttribute('aria-colspan')).toBe('2');
  expect(container.querySelectorAll('.hx-header-cell')).toHaveLength(3);
  expect(container.querySelector('.hx-row')?.getAttribute('aria-rowindex')).toBe('4');
});

it('exposes the current grid cell to assistive technology and marks grouped rows', () => {
  const {viewport, setProps} = setup();
  fireEvent.focus(viewport);
  const focused = () => viewport.ownerDocument.getElementById(viewport.getAttribute('aria-activedescendant')!);
  expect(focused()?.getAttribute('role')).toBe('gridcell');
  const initial = focused();
  key(viewport, 'ArrowDown');
  expect(focused()).not.toBe(initial);
  expect(focused()?.closest('[data-row]')?.getAttribute('data-row')).toBe('1');
  setProps({groupBy: ['name']});
  expect(viewport.getAttribute('role')).toBe('treegrid');
  expect(viewport.querySelector('[data-row="0"]')?.getAttribute('aria-level')).toBe('1');
});

it('navigates to headers, sorts, resizes, reorders and returns to the body', () => {
  const {viewport} = setup();
  fireEvent.focus(viewport);
  key(viewport,'ArrowUp');
  const header = viewport.querySelector<HTMLElement>('.hx-header-cell')!;
  expect(document.activeElement).toBe(header);
  key(header,'Enter');
  expect(header.getAttribute('aria-sort')).toBe('ascending');
  const width = parseFloat(header.style.width);
  key(header,'ArrowRight',{altKey:true});
  expect(parseFloat(header.style.width)).toBe(width+10);
  key(header,'ArrowRight',{shiftKey:true});
  expect(header.dataset.col).toBe('1');
  key(header,'ArrowDown');
  expect(document.activeElement).toBe(viewport);
});

it('restores the saved viewport after layout and focus updates', () => {
  const gridRef = {current:null as import('@helixgrid/core').Grid<typeof data[number]> | null};
  const {viewport} = renderGrid({data,columns,gridRef});
  act(() => gridRef.current!.setState({focusedCell:{row:1,col:1},scroll:{top:36,left:44}}));
  expect(viewport.scrollTop).toBe(36);
  expect(gridRef.current!.getState().scroll).toEqual({top:36,left:44});
});

it('renders group and grand totals without interactive toggles', () => {
  const {viewport} = renderGrid({data, columns:[{field:'name'},{field:'a',aggregate:'sum'}],
    groupBy:['name'],groupTotalRow:'bottom',grandTotalRow:'top'});
  const totals = viewport.querySelectorAll('.hx-total-row');
  expect(totals.length).toBe(5);
  expect(totals[0].textContent).toContain('Grand total');
  expect(totals[0].querySelector('button')).toBeNull();
  expect(totals[0].hasAttribute('aria-expanded')).toBe(false);
});

it('keeps a rejected input open, fills the range on Ctrl+Enter and undoes it once', () => {
  const {viewport,container} = renderGrid({data, columns:[{field:'a',type:'number',editable:true,
    invalidEditMode:'block', validate:value => Number(value)<0 ? 'Must be positive' : null}]});
  fireEvent.focus(viewport);
  key(viewport,'ArrowDown',{shiftKey:true});
  key(viewport,'Enter');
  const input = container.querySelector<HTMLInputElement>('.hx-editor')!;
  fireEvent.change(input,{target:{value:'-1'}});
  key(input,'Enter');
  expect(container.querySelector('[role="alert"]')?.textContent).toBe('Must be positive');
  expect(input.isConnected).toBe(true);
  fireEvent.change(input,{target:{value:'7'}});
  key(input,'Enter',{ctrlKey:true});
  const values = () => [...container.querySelectorAll('.hx-body .hx-cell')].map(c=>c.textContent);
  expect(values()).toEqual(['7','7','0','0']);
  key(viewport,'z',{ctrlKey:true});
  expect(values()).toEqual(['1','3','0','0']);
});

it.each(['singleColumn','multipleColumns'] as const)('places nested group controls in %s', groupDisplayType => {
  const {viewport} = renderGrid({data,columns,groupBy:['name','a'],groupDisplayType});
  expect(viewport.querySelectorAll('.hx-header-cell').length).toBe(groupDisplayType === 'singleColumn' ? 4 : 5);
  const nested = viewport.querySelector('[data-row="1"] .hx-group-toggle')!;
  expect(nested.closest('.hx-cell')?.getAttribute('data-col')).toBe(groupDisplayType === 'singleColumn' ? '0' : '1');
  fireEvent.click(nested);
  expect(nested.getAttribute('aria-expanded')).toBe('false');
});
