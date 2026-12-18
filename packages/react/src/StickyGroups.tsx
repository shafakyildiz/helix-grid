import { useEffect, useMemo, useState, type RefObject } from 'react';
import { stickyGroupIndex, type Grid } from '@helixgrid/core';

export function StickyGroups<T>({grid,viewport,top,scale}:{
  grid:Grid<T>; viewport:RefObject<HTMLDivElement | null>; top:number; scale:number;
}) {
  const model = grid.getRowModel();
  const heights = grid.getHeightIndex();
  const pathAt = useMemo(() => stickyGroupIndex(model), [model]);
  const [path,setPath] = useState(() => pathAt(0));
  useEffect(() => {
    const view = viewport.current;
    if (!view) return;
    const update = () => setPath(pathAt(heights.indexAt(view.scrollTop * scale)));
    update();
    view.addEventListener('scroll',update);
    return () => view.removeEventListener('scroll',update);
  }, [pathAt,viewport,heights,scale]);
  if (!path.length) return null;
  return <div className="hx-sticky-groups" style={{top}}>
    {path.map(row => <button key={row.id} type="button" aria-expanded="true"
      onClick={()=>grid.toggleGroup(row.id)}>{String(row.value ?? '')} ({row.count})</button>)}
  </div>;
}
