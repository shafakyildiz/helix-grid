import type { RowModel } from './rowModel';
import type { GroupRow } from './types';

/** Index the visible group boundaries once per row model. Leaf rows are never materialized. */
export function stickyGroupIndex<T>(model: RowModel<T>) {
  const events: { index: number; path: GroupRow[] }[] = [];
  let path: GroupRow[] = [];
  for (let i = 0; i < model.count; i++) {
    if (model.sourceIndex(i) !== -1) continue;
    const row = model.get(i);
    if (row?.kind !== 'group' || row.tree) continue;
    if (row.total === 'group') {
      // A top subtotal precedes the leaves. A bottom subtotal closes a branch.
      if (path[row.depth]?.id === row.id.slice('__hx_total:group:'.length)) {
        path = path.slice(0, row.depth + 1);
        events.push({index:i,path});
      }
      continue;
    }
    path = path.slice(0, row.total ? 0 : row.depth);
    events.push({index:i,path});
    if (!row.total && row.expanded) {
      path = [...path,row];
      events.push({index:i+1,path});
    }
  }
  const empty: GroupRow[] = [];
  return (firstVisible: number): readonly GroupRow[] => {
    let lo=0, hi=events.length;
    while (lo<hi) {
      const mid=(lo+hi)>>>1;
      if (events[mid].index<=firstVisible) lo=mid+1;
      else hi=mid;
    }
    return events[lo-1]?.path ?? empty;
  };
}
