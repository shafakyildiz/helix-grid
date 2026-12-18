// @vitest-environment jsdom
import { fireEvent } from '@testing-library/react';
import { expect, it } from 'vitest';
import { installDomStubs,renderGrid } from './helpers';

installDomStubs();
it('keeps group labels visible below pinned rows, even within the overscan window',()=>{
  const {viewport,container} = renderGrid({
    data:Array.from({length:100},(_,i)=>({city:i<50?'Paris':'Rome'})),
    columns:[{field:'city'}],groupBy:['city'],pinnedTopRows:[{city:'Summary'}],
    rowHeight:36,headerHeight:40,stickyGroupRows:true,
  });
  const bar = () => container.querySelector<HTMLElement>('.hx-sticky-groups');
  expect(bar()).toBeNull();
  fireEvent.scroll(viewport,{target:{scrollTop:40}});
  expect(bar()?.textContent).toBe('Paris (50)');
  expect(bar()?.style.top).toBe('76px');
  fireEvent.scroll(viewport,{target:{scrollTop:36*52}});
  expect(bar()?.textContent).toBe('Rome (50)');
  fireEvent.scroll(viewport,{target:{scrollTop:0}});
  expect(bar()).toBeNull();
});
