import type { AdvancedFilter, FilterGroup, FilterRule, Grid } from '@helixgrid/core';

/** Build a draft independent of the live model so Cancel never mutates applied filters. */
export function mountTools<T>(
  host: HTMLElement, grid: Grid<T>,
  button: (parent: HTMLElement, label: string, action: () => void) => HTMLButtonElement,
  translate: (key:string, fallback:string) => string,
) {
  const doc = host.ownerDocument;
  function select(parent: HTMLElement, label:string, values:string[], initial:string) {
    const el = doc.createElement('select');
    el.setAttribute('aria-label',translate(label,label));
    for (const value of values) {
      const item = doc.createElement('option');
      item.value = value;
      item.textContent = grid.getColumn(value)?.header ?? translate(value,value);
      el.append(item);
    }
    el.value = initial;
    parent.append(el);
    return el;
  }
  function details(label:string) {
    const panel = doc.createElement('details');
    const summary = doc.createElement('summary');
    summary.textContent = translate(label,label);
    panel.append(summary);
    host.append(panel);
    return panel;
  }
  const fields = grid.state.columns.map(c => c.id);
  if (!fields.length) return;
  const filter = details('Advanced filter');
  const existing = grid.state.filters.__hx_advanced;
  const saved = existing?.kind === 'advanced' ? existing : undefined;
  const join = select(filter,'Match groups',['and','or'],saved?.join ?? 'and');
  const groups = doc.createElement('div');
  filter.append(groups);
  function group(initial?:FilterGroup) {
    const box = doc.createElement('fieldset');
    groups.append(box);
    select(box,'Match conditions',['and','or'],initial?.join ?? 'and');
    function rule(r?:FilterRule) {
      const line = doc.createElement('div');
      box.append(line);
      select(line,'Filter column',fields,r?.colId ?? fields[0]);
      const op = select(line,'Filter comparison',['contains','equals','startsWith','gt','gte','lt','lte','empty','notEmpty'],r?.op ?? 'contains');
      const value = doc.createElement('input');
      value.setAttribute('aria-label',translate('Filter operand','Filter operand'));
      value.value = r?.value ?? '';
      const sync = () => {
        value.hidden = ['empty','notEmpty'].includes(op.value);
        value.type = ['gt','gte','lt','lte'].includes(op.value) ? 'number':'text';
      };
      op.onchange = sync;
      sync();
      line.append(value);
      button(line,'Remove rule',()=>line.remove());
    }
    button(box,'Add rule',()=>rule());
    button(box,'Remove group',()=>box.remove());
    if (initial) initial.rules.forEach(rule);
    else rule();
  }
  if (saved) saved.groups.forEach(group);
  else group();
  button(filter,'Add group',()=>group());
  button(filter,'Apply rules',()=>{
    const draft:AdvancedFilter = { kind:'advanced',join:join.value as FilterGroup['join'],groups:[] };
    for (const box of groups.querySelectorAll('fieldset')) {
      const rules:FilterRule[] = [];
      for (const line of box.querySelectorAll('div')) {
        const [col,op] = line.querySelectorAll('select');
        const input = line.querySelector('input')!;
        if (!input.hidden && (!input.value.trim() || !input.validity.valid)) { input.focus();return; }
        rules.push({colId:col.value,op:op.value as FilterRule['op'],value:input.value});
      }
      if (rules.length) draft.groups.push({join:box.querySelector('select')!.value as FilterGroup['join'],rules});
    }
    grid.setFilter('__hx_advanced',draft.groups.length?draft:null);
  });
  button(filter,'Reset rules',()=>{ groups.replaceChildren();join.value='and';group();grid.setFilter('__hx_advanced',null); });

  const pivot = details('Pivot');
  const row = select(pivot,'Row group',['',...fields],grid.state.groupBy[0] ?? '');
  const axis = select(pivot,'Column labels',fields,grid.state.pivotColumns[0] ?? fields[0]);
  const measure = select(pivot,'Measure',fields,grid.state.valueColumns[0]?.colId ?? fields[fields.length-1]);
  const agg = select(pivot,'Aggregate',['sum','avg','count','min','max','first','last'],'sum');
  button(pivot,'Apply pivot',()=>{
    grid.setGroupBy(row.value ? [row.value] : []);
    grid.setPivotColumns([axis.value]);
    grid.setValueColumns([{colId:measure.value,aggFunc:agg.value}]);
    grid.setPivotMode(true);
  });
  button(pivot,'Exit pivot',()=> grid.setPivotMode(false));
}
