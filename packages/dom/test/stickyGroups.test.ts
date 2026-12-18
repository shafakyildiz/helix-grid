// @vitest-environment jsdom
import { it,expect } from 'vitest';
import { mountGrid } from '../src';

it('shows nested group path on scroll and excludes total rows',()=>{
  const host = document.createElement('div');
  const {destroy} = mountGrid(host,{
    data:Array.from({length:100},()=>({region:'Nord',city:'Paris'})),
    columns:[{field:'region'},{field:'city'}],groupBy:['region','city'],
    stickyGroupRows:true, groupTotalRow:'top',
  });
  const view = host.querySelector<HTMLElement>('.hx-viewport')!;
  const buttons = ()=>host.querySelectorAll<HTMLButtonElement>('.hx-sticky-groups button');
  expect(buttons()).toHaveLength(0);
  view.scrollTop=720;
  view.dispatchEvent(new Event('scroll'));
  expect([...buttons()].map(b=>b.textContent)).toEqual(['Nord (100)','Paris (100)']);
  buttons()[0].click();
  expect(buttons()).toHaveLength(0);
  destroy();
});
