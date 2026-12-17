import type { ColumnLayout } from './types';
import type { RowModel } from './rowModel';
import type { HeightIndex } from './heights';

export interface CellSpan {
  rows: number;
  cols: number;
  width: number;
  height: number;
}
export type SpanRow = Map<number, CellSpan | null>;

function length<T>(rule: number | ((row:T)=>number) | undefined, data:T) {
  const n = typeof rule === 'function' ? rule(data) : rule;
  return n && Number.isFinite(n) ? Math.max(1, Math.floor(n)) : 1;
}

/** Lazily scan only columns with span rules. Keep anchors, not covered cells, between windows. */
export function createSpanIndex<T>(model:RowModel<T>, layout:ColumnLayout<T>, heights:HeightIndex) {
  const slots = [...layout.left, ...layout.center, ...layout.right];
  const rules = slots.flatMap(({column}, c) => column.def.colSpan || column.def.rowSpan ? [c] : []);
  if (!rules.length) return null;
  let scanned = 0;
  const busy = new Array(slots.length).fill(0);
  const anchors: {r:number;c:number;span:CellSpan}[] = [];
  return (start:number, end:number, from:number, to:number) => {
    let first=start;
    const rows = new Map<number,SpanRow>();
    for (;scanned<Math.min(end,model.count);scanned++) {
      const row=model.get(scanned);
      if (!row || row.kind!=='data') continue;
      for (const c of rules) {
        if (busy[c]>scanned) continue;
        const {column, left}=slots[c];
        const across=length(column.def.colSpan,row.data), down=length(column.def.rowSpan,row.data);
        let cols=1, count=1;
        while(cols<across && c+cols<slots.length && busy[c+cols]<=scanned &&
          slots[c+cols].column.pinned===column.pinned) cols++;
        while(count<down && scanned+count<model.count && !heights.extra(scanned+count-1) &&
          model.get(scanned+count)?.kind==='data') count++;
        if (cols===1 && count===1) continue;
        const last=slots[c+cols-1];
        const span={ rows:count,cols,width:last.left+last.width-left,
          height:heights.offset(scanned+count-1)+heights.baseHeight(scanned+count-1)-heights.offset(scanned) };
        anchors.push({r:scanned,c,span});
        busy.fill(scanned+count,c,c+cols);
      }
    }
    for(const {r,c,span} of anchors) {
      if (r>=end) break;
      if (r+span.rows<=start) continue;
      const center=c-layout.left.length;
      if (center>=0 && center<layout.center.length) {
        if (center>=to || center+span.cols<=from) continue;
        from=Math.min(from,center);
      }
      first=Math.min(first,r);
      for(let i=r;i<Math.min(end,r+span.rows);i++) {
        if(i<start && i!==r) continue;
        const cells=rows.get(i) ?? new Map();
        for(let j=c;j<c+span.cols;j++) cells.set(j,i===r && j===c?span:null);
        rows.set(i,cells);
      }
    }
    return {first,from,rows};
  };
}
