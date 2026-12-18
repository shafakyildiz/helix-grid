// @vitest-environment jsdom
import { it, expect } from 'vitest';
import { mountGrid } from '../src';

it('renders only a window, sorts, edits and disconnects on destroy', () => {
  const host = document.createElement('div');
  document.body.append(host);
  const { grid, destroy } = mountGrid(host, {
    columns: [{ field: 'id', type: 'number', editable: true }],
    data: Array.from({length: 10000}, (_, id) => ({id:10000-id})),
  });
  const cell = () => host.querySelector<HTMLElement>('.hx-cell')!;
  expect(cell().textContent).toBe((10000).toLocaleString());
  expect(host.querySelectorAll('.hx-cell').length).toBeLessThan(30);
  host.querySelector<HTMLElement>('.hx-header-cell')!.click();
  expect(cell().textContent).toBe('1');
  cell().dispatchEvent(new MouseEvent('dblclick'));
  const editor = host.querySelector('input')!;
  editor.value = '0';
  editor.dispatchEvent(new KeyboardEvent('keydown', { key:'Enter' }));
  expect(cell().textContent).toBe('0');
  destroy();
  grid.setData([]);
  expect(host.childElementCount).toBe(0);
  host.remove();
});

it('renders untrusted text literally', () => {
  const host = document.createElement('div');
  const { destroy } = mountGrid(host, {columns:[{field:'name'}], data:[{name:'<img src=x>'}]});
  expect(host.querySelector('img')).toBeNull();
  expect(host.textContent).toContain('<img src=x>');
  destroy();
});

it('supports non-contiguous keyboard selection, fill, summaries, pinned rows and spans', () => {
  const host = document.createElement('div');
  const instance = mountGrid(host, {
    data:[{n:1},{n:2},{n:3}], columns:[{field:'n',editable:true,type:'number'}, {field:'n',id:'extra',rowSpan:2}],
    statusBar:true, fillHandle:true, pinnedTopRows:[{n:6}], localeText:{sum:'Toplam'},
  });
  const cells = host.querySelectorAll<HTMLElement>('.hx-body [data-col="0"]');
  cells[0].click();
  cells[2].dispatchEvent(new MouseEvent('click',{ctrlKey:true,bubbles:true}));
  expect(instance.grid.getCellRanges()).toHaveLength(2);
  expect(host.querySelector('.hx-native-footer')?.textContent).toContain('Toplam 4');
  expect(host.querySelector('.hx-native-fill')).toBeTruthy();
  expect(host.querySelector('[aria-rowspan="2"]')).toBeTruthy();
  expect(host.querySelector('.hx-native-pinned')?.textContent).toContain('6');
  instance.destroy();
});

it('navigates pages and releases mounted template content', async () => {
  const host = document.createElement('div');
  let active = 0;
  const instance = mountGrid(host, {
    data: [] as {name:string}[], columns:[{field:'name'}], pageSize:1,
    dataSource:{ getRows: ({start}) => ({rows:[{name:start?'Second':'First'}], total:2}) },
    cell: (host,ctx) => { active++;host.textContent=ctx.formatted;return () => {active--;}; },
  });
  await Promise.resolve();
  expect(host.textContent).toContain('First');
  host.querySelector<HTMLButtonElement>('.hx-pager button')!.click();
  await Promise.resolve();
  expect(host.textContent).toContain('Second');
  expect(active).toBe(1);
  instance.destroy();
  expect(active).toBe(0);
});

it('tracks chart changes and disposes custom panels and keyboard menus', () => {
  const host = document.createElement('div');
  const instance=mountGrid(host,{
    columns:[{field:'n',type:'number'}], data:[{n:2},{n:5}], sideBar:true,
    toolPanel: (target,{grid}) => { target.textContent='Count '+grid.getRowCount(); },
  });
  const click = (name:string) => [...host.querySelectorAll('button')].find(b=>b.textContent===name)!.click();
  click('Panel');
  expect(host.textContent).toContain('Count 2');
  click('Close');
  click('Chart');
  expect(host.querySelector('.hx-native-chart button')?.textContent).toBe('2');
  instance.grid.setSort([{colId:'n',dir:'desc'}]);
  expect(host.querySelector('.hx-native-chart button')?.textContent).toBe('5');
  instance.grid.setFocusedCell({row:0,col:0});
  host.querySelector('.hx-viewport')!.dispatchEvent(new KeyboardEvent('keydown',{key:'F10',shiftKey:true}));
  expect(host.querySelector('[role=menu]')?.textContent).toContain('Export Excel');
  expect(host.querySelector('[role=menu]')?.textContent).toContain('Export PDF');
  instance.destroy();
});

it('applies visual advanced filters and pivots the matching rows', () => {
  const host=document.createElement('div');
  const instance=mountGrid(host,{sideBar:true, columns:[{field:'category'},{field:'n',type:'number'}],
    data:[{category:'A',n:3},{category:'B',n:7},{category:'A',n:2}]});
  const click = (name:string) => [...host.querySelectorAll('button')].find(b=>b.textContent===name)!.click();
  host.querySelector<HTMLInputElement>('[aria-label="Filter operand"]')!.value='A';
  click('Apply rules');
  expect(instance.grid.getRowCount()).toBe(2);
  click('Apply pivot');
  expect(host.querySelector('.hx-body')?.textContent).toBe('Total5');
  instance.destroy();
});

it('opens the original expression when editing a formula result', () => {
  const host=document.createElement('div');
  const {destroy}=mountGrid(host,{columns:[{field:'a'},{field:'b',formula:true,editable:true}],
    data:[{a:5,b:'=A1*2'}]});
  const cell=host.querySelector<HTMLElement>('[data-col="1"]')!;
  expect(cell.textContent).toBe('10');
  cell.dispatchEvent(new MouseEvent('dblclick'));
  expect(host.querySelector<HTMLInputElement>('.hx-native-editor input')?.value).toBe('=A1*2');
  destroy();
});

it('keeps merged group headers above the data viewport',()=>{
  const host=document.createElement('div');
  const {destroy}=mountGrid(host,{data:[{a:1,b:2}],columns:[{header:'Metrics',children:[{field:'a'},{field:'b'}]}]});
  const group=host.querySelector('.hx-band [role="columnheader"]');
  expect(group?.textContent).toBe('Metrics');
  expect(group?.getAttribute('aria-colspan')).toBe('2');
  expect(host.querySelector('.hx-header')?.getAttribute('aria-rowindex')).toBe('2');
  destroy();
});

it('retains a live editor across virtual windows and commits to the original row', () => {
  const host = document.createElement('div');
  document.body.append(host);
  const instance = mountGrid(host, {
    data:Array.from({length:1000}, (_, n) => ({n})),
    columns:[{field:'n',type:'number',editable:true}],
  });
  const view = host.querySelector<HTMLElement>('.hx-viewport')!;
  host.querySelector('.hx-cell')!.dispatchEvent(new MouseEvent('dblclick'));
  const input = host.querySelector<HTMLInputElement>('.hx-native-editor input')!;
  input.value = '84';
  view.scrollTop = 6000;
  view.dispatchEvent(new Event('scroll'));
  expect(host.querySelector('[data-row="0"]')).toBeNull();
  expect(document.activeElement).toBe(input);
  input.dispatchEvent(new KeyboardEvent('keydown', {key:'Enter'}));
  expect(instance.grid.state.data[0].n).toBe(84);
  expect(input.isConnected).toBe(false);
  instance.destroy();
  host.remove();
});

it('preserves a mounted custom editor until its source row changes', () => {
  let disposals = 0;
  let commit!: (value:string) => void;
  const host = document.createElement('div');
  const instance = mountGrid(host, {
    data:[{n:'before'}],
    columns:[{field:'n',editable:true}],
    editor:(_,ctx) => {
      commit = ctx.commit!;
      return () => { disposals++; };
    },
  });
  host.querySelector('.hx-cell')!.dispatchEvent(new MouseEvent('dblclick'));
  host.querySelector('.hx-viewport')!.dispatchEvent(new Event('scroll'));
  expect(disposals).toBe(0);
  instance.grid.setData([{n:'after'}]);
  expect(disposals).toBe(1);
  commit('stale');
  expect(instance.grid.state.data[0].n).toBe('after');
  instance.destroy();
  expect(disposals).toBe(1);
});

it('exposes native group levels and tracks the focused cell', () => {
  const host = document.createElement('div');
  const {grid,destroy} = mountGrid(host,{columns:[{field:'a'}],data:[{a:2},{a:3}],groupBy:['a']});
  const view = host.querySelector('[role="treegrid"]')!;
  expect(view.querySelector('[data-row="0"]')?.getAttribute('aria-level')).toBe('1');
  grid.setFocusedCell({row:0,col:0});
  expect(view.getAttribute('aria-activedescendant')).toBe(view.querySelector('.hx-focused')?.id);
  destroy();
});

it('operates native headers without a pointer', () => {
  const host = document.createElement('div');
  document.body.append(host);
  const {grid,destroy} = mountGrid(host,{columns:[{field:'a'},{field:'b'}],data:[{a:2,b:1}]});
  const view = host.querySelector<HTMLElement>('.hx-viewport')!;
  const press = (key:string, options:KeyboardEventInit={}) =>
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,...options}));
  view.focus();
  press('ArrowUp');
  expect(document.activeElement?.getAttribute('role')).toBe('columnheader');
  press('Enter');
  expect(grid.getSortDirection('a')).toBe('asc');
  press('ArrowRight',{shiftKey:true});
  expect(grid.getLayout(400).ordered[1].id).toBe('a');
  press('ArrowDown');
  expect(grid.state.focusedCell).toEqual({row:0,col:1});
  destroy();
  host.remove();
});

it('restores scroll independently of cell focus and detaches on destroy', () => {
  const host = document.createElement('div');
  const {grid,destroy} = mountGrid(host,{columns:[{field:'a'}],data:[{a:1}]});
  grid.setState({scroll:{top:100,left:30}});
  expect(grid.getState().scroll).toEqual({top:100,left:30});
  destroy();
  expect(grid.getState().scroll).toBeUndefined();
});

it('selects filtered leaves of collapsed groups without affecting other selections', () => {
  const host = document.createElement('div');
  const {grid,destroy} = mountGrid(host,{
    data:[{id:1,city:'Paris',name:'Joe'},{id:2,city:'Paris',name:'Ben'},{id:3,city:'Rome',name:'Ben'}],
    columns:[{field:'city'},{field:'name'}],getRowId:r=>r.id,groupBy:['city','name'],
    groupDefaultExpanded:0,groupSelection:'filteredDescendants',
  });
  grid.selectRow(3);
  grid.setQuickFilter('Joe');
  const check = () => host.querySelector<HTMLInputElement>('[aria-label="Select group Paris"]')!;
  check().click();
  expect(grid.state.selectedRows).toEqual(new Set([1,3]));
  expect(check().checked).toBe(true);
  grid.setQuickFilter('');
  expect(check().indeterminate).toBe(true);
  grid.setQuickFilter('Joe');
  grid.selectGroup('city:Paris/',true,'descendants');
  expect(grid.state.selectedRows).toEqual(new Set([1,2,3]));
  check().click();
  expect(grid.state.selectedRows).toEqual(new Set([2,3]));
  destroy();
});

it('allows correction on a blocked edit and commits a whole selection', () => {
  const host = document.createElement('div');
  const {grid,destroy} = mountGrid(host,{columns:[{field:'a',editable:true,type:'number',invalidEditMode:'block'}],data:[{a:1},{a:2}]});
  grid.setCellRanges([{start:{row:0,col:0},end:{row:1,col:0}}]);
  host.querySelector('.hx-cell')!.dispatchEvent(new MouseEvent('dblclick'));
  const input = host.querySelector<HTMLInputElement>('.hx-native-editor input')!;
  input.value = 'abc';
  input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter'}));
  expect(input.getAttribute('aria-invalid')).toBe('true');
  input.value = '7';
  input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',metaKey:true}));
  expect(grid.state.data).toEqual([{a:7},{a:7}]);
  destroy();
});
