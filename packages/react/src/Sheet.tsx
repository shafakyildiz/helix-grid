import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { ColumnLayout, Grid } from '@helixgrid/core';
import { useText } from './locale';

export function FindBar<T>({grid, close, width}: {grid:Grid<T>; close:()=>void; width:number}) {
  const [query, setQuery] = useState('');
  const [missing, setMissing] = useState(false);
  const t = useText();
  const search = (reverse:boolean) => setMissing(!grid.findCell(query, reverse, width));
  return <div className="hx-find" role="search" onKeyDown={e => {
    if (e.key === 'Escape') close();
    if (e.key === 'Enter' && query) search(e.shiftKey);
  }}>
    <input autoFocus aria-label={t('Find')} placeholder={t('Find')} value={query}
      onChange={e=>{ setQuery(e.target.value); setMissing(false); }} />
    {missing && <span role="status">{t('No match')}</span>}
    <button disabled={!query} aria-label={t('Previous')} onClick={()=>search(true)}>↑</button>
    <button disabled={!query} aria-label={t('Next')} onClick={()=>search(false)}>↓</button>
    <button aria-label={t('Close')} onClick={close}>×</button>
  </div>;
}

export function StatusBar<T>({grid,layout}: {grid:Grid<T>; layout:ColumnLayout<T>}) {
  const t = useText();
  const model = grid.getRowModel();
  let count=0, numbers=0, sum=0;
  for (const {start,end} of grid.getCellRanges()) {
    for (let r=start.row; r<=Math.min(end.row,model.count-1); r++) {
      const item=model.get(r);
      if (!item) continue;
      for (let c=start.col;c<=end.col;c++) {
        const col=layout.ordered[c];
        if (!col || col.id.startsWith('__hx_') && !col.id.startsWith('__hx_pivot_')) continue;
        const value=item.kind==='data'?col.getValue(item.data):item.aggregates[col.id];
        if (value == null || value==='') continue;
        count++;
        if (typeof value==='number' && Number.isFinite(value)) { sum+=value; numbers++; }
      }
    }
  }
  return <div className="hx-status" role="status">
    <span>{t('Rows')} {model.count.toLocaleString()}</span>
    <span>{t('Selected rows')} {grid.state.selectedRows.size}</span>
    <span>{t('Count')} {count}</span>
    {numbers>0 && <><span>{t('Sum')} {sum.toLocaleString()}</span>
      <span>{t('Average')} {(sum/numbers).toLocaleString()}</span></>}
  </div>;
}

export function Bands<T>({ layout, rows, height, group = false, offset = 0 }: {
  layout:ColumnLayout<T>; rows?:readonly T[]; height:number; group?:boolean; offset?:number;
}) {
  function band(row:T | undefined, index:number) {
    return <div className="hx-band" key={index} style={{height,width:layout.totalWidth}} role="row" aria-rowindex={offset+index+1}>
      {(['left','center','right'] as const).map(side => {
        const slots=layout[side];
        const cells=[];
        for (let i=0;i<slots.length;) {
          const {column,left}=slots[i];
          const label=column.def.headerGroup;
          let next=i+1;
          if (group && label) while(next<slots.length && slots[next].column.def.headerGroup===label) next++;
          const last=slots[next-1];
          const value=group ? label : column.id.startsWith('__hx_') ? '' : column.format(column.getValue(row!),row!);
          cells.push(<div key={column.id} className="hx-cell" role={group?'columnheader':'gridcell'}
            aria-colspan={next-i>1?next-i:undefined} style={{left,width:last.left+last.width-left}}>{value}</div>);
          i=next;
        }
        return <div key={side} className={'hx-region hx-region-'+side} style={{width:layout[side==='left'?'leftWidth':side==='right'?'rightWidth':'centerWidth']}}>{cells}</div>;
      })}
    </div>;
  }
  return group ? band(undefined,0) : rows?.map(band);
}

export function useChangedCells<T>(grid:Grid<T>, host:RefObject<HTMLDivElement|null>, layout:ColumnLayout<T>, enabled:boolean) {
  const last=useRef(new Map<string,unknown>());
  useLayoutEffect(()=>{
    if (!enabled || !host.current) { last.current.clear(); return; }
    const model=grid.getRowModel();
    const next=new Map<string,unknown>();
    for (const cell of host.current.querySelectorAll<HTMLElement>(':scope > [data-row] > .hx-region > .hx-cell')) {
      const row=model.get(Number(cell.closest<HTMLElement>('[data-row]')!.dataset.row));
      const col=layout.ordered[Number(cell.dataset.col)];
      if (!row || row.kind!=='data' || !col) continue;
      const key=JSON.stringify([row.id,col.id]);
      const value=col.getValue(row.data);
      next.set(key,value);
      if (last.current.has(key) && !Object.is(last.current.get(key),value)) {
        cell.classList.remove('hx-flash');
        void cell.offsetWidth;
        cell.classList.add('hx-flash');
        cell.addEventListener('animationend',()=>cell.classList.remove('hx-flash'),{once:true});
      }
    }
    last.current=next;
  });
}
