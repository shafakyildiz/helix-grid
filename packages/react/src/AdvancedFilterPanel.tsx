import type { AdvancedFilter, Column, FilterGroup, FilterRule, Grid } from '@helixgrid/core';
import { useState } from 'react';

const operations = {
  contains: 'Contains', equals: 'Equals', startsWith: 'Starts with', gt: '>', gte: '≥', lt: '<', lte: '≤',
  empty: 'Is empty', notEmpty: 'Is not empty',
};
const needsValue = (r: FilterRule) => r.op !== 'empty' && r.op !== 'notEmpty';
const numeric = (r: FilterRule) => ['gt','gte','lt','lte'].includes(r.op);

function Join({join, change}: {join: FilterGroup['join']; change: (value: FilterGroup['join']) => void}) {
  return <select aria-label="Match conditions" value={join} onChange={e => change(e.target.value as FilterGroup['join'])}>
    <option value="and">All (AND)</option><option value="or">Any (OR)</option>
  </select>;
}

export function AdvancedFilterPanel<T>({grid,columns,filter}: {
  grid: Grid<T>; columns: Column<T>[]; filter?: AdvancedFilter;
}) {
  const rule = (): FilterRule => ({colId: columns[0]?.id ?? '', op:'contains',value:''});
  const group = (): FilterGroup => ({join:'and',rules:[rule()]});
  const [draft, set] = useState<AdvancedFilter>(() => filter ?? {kind:'advanced',join:'and',groups:[group()]});
  if (!columns.length) return null;
  const valid = draft.groups.every(g => g.rules.every(r => columns.some(c => c.id === r.colId) &&
    (!needsValue(r) || (r.value.trim() && (!numeric(r) || Number.isFinite(Number(r.value)))))));
  return <details className="hx-advanced">
    <summary>Advanced filter{filter ? ' •' : ''}</summary>
    {draft.groups.length > 1 && <Join join={draft.join} change={join => set({...draft,join})} />}
    {draft.groups.map((g,i) => {
      const update = (next: FilterGroup) => set({...draft,groups:draft.groups.map((old,k) => k===i ? next : old)});
      return <fieldset key={i}>
        <legend>Group {i+1}</legend>
        {g.rules.length > 1 && <Join join={g.join} change={join => update({...g,join})} />}
        {g.rules.map((r,j) => {
          const edit = (patch: Partial<FilterRule>) => update({...g,rules:g.rules.map((old,k) => k===j ? {...old,...patch} : old)});
          return <div className="hx-rule" key={j}>
            <select aria-label="Filter column" value={r.colId} onChange={e => edit({colId:e.target.value})}>
              {columns.map(c => <option value={c.id} key={c.id}>{c.header}</option>)}
            </select>
            <select aria-label="Filter comparison" value={r.op} onChange={e => edit({op:e.target.value as FilterRule['op']})}>
              {Object.entries(operations).map(([op,label]) => <option value={op} key={op}>{label}</option>)}
            </select>
            {needsValue(r) && <input aria-label="Filter operand" type={numeric(r)?'number':'text'} value={r.value}
              onChange={e => edit({value:e.target.value})} />}
            {g.rules.length > 1 && <button type="button" onClick={()=>update({...g,rules:g.rules.filter((_,k)=>k!==j)})}>Remove rule</button>}
          </div>;
        })}
        <button type="button" onClick={()=>update({...g,rules:[...g.rules,rule()]})}>Add rule</button>
        {draft.groups.length>1 && <button type="button" onClick={()=>set({...draft,groups:draft.groups.filter((_,k)=>k!==i)})}>Remove group</button>}
      </fieldset>;
    })}
    <button type="button" onClick={() => set({...draft,groups:[...draft.groups, group()]})}>Add group</button>
    <button type="button" disabled={!valid} onClick={()=>grid.setFilter('__hx_advanced',draft)}>Apply rules</button>
    <button type="button" onClick={()=>{
      set({kind:'advanced',join:'and',groups:[group()]});
      grid.setFilter('__hx_advanced',null);
    }}>Reset rules</button>
  </details>;
}
