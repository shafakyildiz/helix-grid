import { useDeferredValue, useSyncExternalStore, useMemo, useRef, useState } from 'react';
import { exportCsv, exportExcel, exportPdf, HelixGrid, LOADING_ANIMATIONS, type LoadingAnimation, type CellValueChange, type Density, type HelixState, type Grid, type HelixColumn } from '@helixgrid/react';
import { makeData, type Person } from './data';

const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const dateFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
const NOW = Date.UTC(2026, 11, 15);

function relative(d: Date) {
  const mins = Math.round((d.getTime() - NOW) / 60000);
  if (Math.abs(mins) < 60) return rtf.format(mins, 'minute');
  const hrs = Math.round(mins / 60);
  if (Math.abs(hrs) < 24) return rtf.format(hrs, 'hour');
  return rtf.format(Math.round(hrs / 24), 'day');
}

const AVATAR_HUES = [12, 28, 45, 140, 168, 200, 222, 255, 280, 320];
function Avatar({ name }: { name: string }) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) | 0;
  const hue = AVATAR_HUES[Math.abs(h) % AVATAR_HUES.length];
  const initials = name.split(' ').map((p) => p[0]).join('').slice(0, 2);
  return (
    <span className="avatar" style={{ ['--h' as string]: hue }}>
      {initials}
    </span>
  );
}

const columns: HelixColumn<Person>[] = [
  { field: 'id', header: 'ID', width: 80, type: 'number', pinned: 'left' },
  {
    field: 'name',
    width: 210,
    pinned: 'left',
    editable: true,
    cell: ({ value }) => (
      <span className="person">
        <Avatar name={String(value)} />
        <span className="person-name">{String(value)}</span>
      </span>
    ),
  },
  { field: 'email', width: 260, editable: true, cellClass: 'muted', tooltip: true },
  { field: 'company', width: 160, editable: true, tooltip: (value, row) => `${String(value)} · ${row.role}`, headerTooltip: 'Account the customer belongs to' },
  { field: 'role', width: 150 },
  {
    field: 'status',
    width: 120,
    editable: true,
    meta: { options: ['Active', 'Trial', 'Paused', 'Churned'] },
    cell: ({ value }) => (
      <span className="pill" data-status={String(value)}>
        <span className="dot" />
        {String(value)}
      </span>
    ),
  },
  { field: 'plan', width: 120, editable: true, meta: { options: ['Free', 'Pro', 'Team', 'Enterprise'] }, cell: ({ value }) => <span className="plan" data-plan={String(value)}>{String(value)}</span> },
  { field: 'country', width: 150 },
  { field: 'city', width: 140 },
  { field: 'seats', width: 100, type: 'number', editable: true, aggregate: 'sum',
    invalidEditMode: 'block',
    validate: value => typeof value === 'number' && Number.isSafeInteger(value) && value > 0
      ? null : 'Seats must be a positive whole number' },
  {
    field: 'usage',
    header: 'Usage',
    width: 170,
    type: 'number',
    aggregate: 'avg',
    valueFormatter: (v) => (typeof v === 'number' ? `${v.toFixed(1)}%` : ''),
    cell: ({ value, formatted }) => (
      <span className="meter">
        <span className="meter-track">
          <span className="meter-fill" style={{ width: `${value as number}%` }} data-level={(value as number) > 80 ? 'high' : (value as number) > 40 ? 'mid' : 'low'} />
        </span>
        <span className="meter-label">{formatted}</span>
      </span>
    ),
  },
  { field: 'nps', header: 'NPS', width: 90, type: 'number', aggregate: 'avg', valueFormatter: (v) => (typeof v === 'number' ? v.toFixed(v % 1 ? 1 : 0) : '') },
  { field: 'verified', width: 100, type: 'boolean', editable: true, align: 'center' },
  { field: 'joined', width: 140, type: 'date', excelFormat: 'mmm d, yyyy', valueFormatter: (v) => (v instanceof Date ? dateFmt.format(v) : '') },
  { field: 'lastSeen', header: 'Last seen', width: 150, type: 'date', cellClass: 'muted', valueFormatter: (v) => (v instanceof Date ? relative(v) : '') },
  {
    field: 'mrr',
    header: 'MRR',
    width: 130,
    type: 'number',
    pinned: 'right',
    aggregate: 'sum',
    excelFormat: '$#,##0',
    valueFormatter: (v) => (typeof v === 'number' ? money.format(v) : ''),
    cellClass: 'strong',
  },
];

const SIZES = [1_000, 100_000, 1_000_000];
const GROUPS: { label: string; value: string[] }[] = [
  { label: 'No grouping', value: [] },
  { label: 'Country', value: ['country'] },
  { label: 'Plan', value: ['plan'] },
  { label: 'Country → City', value: ['country', 'city'] },
  { label: 'Status → Plan', value: ['status', 'plan'] },
];

const narrow = matchMedia('(max-width: 640px)');
/** Shared by the toolbar menu and the grid's own context menu. */
const EXPORT = {
  fileName: 'customers',
  excel: { sheetName: 'Customers', title: 'Customers', groupRows: true },
  pdf: { title: 'Customers', groupRows: true },
};

const mobileColumns = columns.map(col => ({ ...col, pinned: undefined }));
function subscribeWidth(update: () => void) {
  narrow.addEventListener('change', update);
  return () => narrow.removeEventListener('change', update);
}

export function App() {
  const mobile = useSyncExternalStore(subscribeWidth, () => narrow.matches);
  const [revision, setRevision] = useState(0);
  const [size, setSize] = useState(100_000);
  const [data, setData] = useState(() => makeData(100_000));
  const [genMs, setGenMs] = useState(0);
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [density, setDensity] = useState<Density>('normal');
  const [theme, setTheme] = useState<'light' | 'dark'>(() => (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  const [group, setGroup] = useState(0);
  const [selected, setSelected] = useState(0);
  const [striped, setStriped] = useState(false);
  const [floatingFilters, setFloatingFilters] = useState(true);
  const [paged, setPaged] = useState(false);
  const [rowEdit, setRowEdit] = useState(false);
  const [loadingAnimation, setLoadingAnimation] = useState<LoadingAnimation | ''>('');
  const [exportError, setExportError] = useState('');
  const gridRef = useRef<Grid<Person>>(null);

  const [notice, setNotice] = useState('');
  const viewKey = 'helix.customers.v1.' + size + (mobile ? '.mobile' : '.desktop');
  const saveView = () => {
    const grid = gridRef.current;
    if (!grid) return;
    try {
      localStorage.setItem(viewKey, JSON.stringify({state:grid.getState(),density,striped}));
      setNotice('View saved on this device');
    } catch {
      setNotice('Unable to save. Check browser storage.');
    }
  };

  const restoreView = () => {
    const grid = gridRef.current;
    if (!grid) return;
    try {
      const raw = localStorage.getItem(viewKey);
      if (!raw) {
        setNotice('No saved view for this table size');
        return;
      }
      const {state,density,striped}: {state:HelixState;density:Density;striped:boolean} = JSON.parse(raw);
      if (state.version !== 1 || !Array.isArray(state.columns)) throw Error('Invalid view');
      grid.setState(state);
      setDensity(density);
      setStriped(striped);
      setQuery(state.quickFilter);
      const groups = grid.state.groupBy;
      setGroup(GROUPS.findIndex(({value}) => value.length === groups.length && value.every((id,i) => id === groups[i])));
      setNotice('Saved view restored');
    } catch {
      setNotice('Unable to restore this view');
    }
  };

  const download = (kind: 'csv' | 'xlsx' | 'pdf') => {
    const grid = gridRef.current;
    if (!grid) return;
    setExportError('');
    let blob: Blob;
    try {
      blob = kind === 'csv' ? new Blob(['\ufeff', exportCsv(grid)], { type: 'text/csv;charset=utf-8' })
      : kind === 'xlsx' ? new Blob([new Uint8Array(exportExcel(grid, EXPORT.excel))], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
      : new Blob([new Uint8Array(exportPdf(grid, EXPORT.pdf))], { type: 'application/pdf' });
    } catch (e) {
      setExportError(e instanceof Error ? e.message : 'Export failed');
      return;
    }
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'customers.' + kind;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };

  const resetView = () => {
    setNotice('');
    setGroup(0);
    setQuery('');
    setSelected(0);
    setRevision(n => n + 1);
  };

  const changeSize = (n: number) => {
    const t = performance.now();
    const d = makeData(n);
    setGenMs(performance.now() - t);
    setNotice('');
    setSize(n);
    setData(d);
  };

  // One state update per edit or per batch (paste, clear, fill-down, undo).
  const onCellValuesChange = (changes: CellValueChange<Person>[]) => {
    setData((prev) => {
      const next = prev.slice();
      for (const c of changes) next[c.sourceIndex] = c.newRow;
      return next;
    });
  };

  const groupBy = useMemo(() => GROUPS[group]?.value, [group]);

  return (
    <div className="app" data-theme={theme}>
      <header className="topbar">
        <div className="brand">
          <HelixLogo />
          <span className="brand-name">Helix</span>
          <span className="divider" aria-hidden>/</span>
          <h1>Customers</h1>
        </div>
        <div className="actions">
          <button className="view-button" popoverTarget="views">View ▾</button>
          <div className="views" id="views" popover="auto">
            <strong>Table view</strong>
            <small>{size.toLocaleString()} rows · This device</small>
            <button onClick={saveView}>Save current view</button>
            <button onClick={restoreView}>Restore saved view</button>
            <button onClick={resetView}>Reset view</button>
            {group !== 0 && <>
              <button onClick={() => gridRef.current?.expandAll()}>Expand all groups</button>
              <button onClick={() => gridRef.current?.collapseAll()}>Collapse all groups</button>
            </>}
            <span role="status">{notice}</span>
          </div>
          <button className="icon-btn" onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))} title="Toggle theme">
            {theme === 'dark' ? '☀︎' : '☾'}
          </button>
          <button className="export" popoverTarget="exports">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5" />
            </svg>
            Export ▾
          </button>
          <div className="views" id="exports" popover="auto">
            <strong>Export current view</strong>
            <small>Filtered, sorted and grouped rows</small>
            <button onClick={() => download('csv')}>CSV</button>
            <button onClick={() => download('xlsx')}>Excel workbook</button>
            <button onClick={() => download('pdf')}>PDF document</button>
            <span role="alert">{exportError}</span>
          </div>
        </div>
      </header>
        <div className="toolbar" role="group" aria-label="Table settings">
          <label className="search">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input aria-label="Search all columns" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search all columns…" />
            {query && (
              <button className="clear" onClick={() => setQuery('')} aria-label="Clear search">
                ×
              </button>
            )}
          </label>
          <Segmented
            label="Rows" value={size}
            options={SIZES.map((n) => ({ value: n, label: n >= 1e6 ? `${n / 1e6}M` : `${n / 1e3}K` }))}
            onChange={changeSize}
          />
          <label className="select-field">
            <span>Group</span>
            <select value={group} onChange={(e) => setGroup(Number(e.target.value))} aria-label="Group by">
              {group === -1 && <option value={-1} disabled>Custom</option>}
              {GROUPS.map((g, i) => (
                <option key={g.label} value={i}>
                  {i === 0 ? 'None' : g.label}
                </option>
              ))}
            </select>
            <Chevron />
          </label>
          <Segmented
            label="Density" value={density}
            options={[
              { value: 'compact', label: 'Compact' },
              { value: 'normal', label: 'Normal' },
              { value: 'comfortable', label: 'Roomy' },
            ]}
            onChange={setDensity}
          />
          <button className="icon-btn" onClick={() => setStriped((s) => !s)} aria-pressed={striped} title="Striped rows">
            ≡
          </button>
          <button className="toggle" onClick={() => setFloatingFilters((on) => !on)} aria-pressed={floatingFilters}>
            Filter row
          </button>
          <button className="toggle" onClick={() => setPaged((on) => !on)} aria-pressed={paged}>
            Pages
          </button>
          <button className="toggle" onClick={() => setRowEdit((on) => !on)} aria-pressed={rowEdit} title="Edit a whole row at once">
            Row edit
          </button>
          <label className="select-field">
            <span>Loading</span>
            <select value={loadingAnimation} onChange={(e) => setLoadingAnimation(e.target.value as LoadingAnimation | '')} aria-label="Loading animation">
              <option value="">Off</option>
              {LOADING_ANIMATIONS.map((a) => <option key={a} value={a}>{a[0].toUpperCase() + a.slice(1)}</option>)}
            </select>
            <Chevron />
          </label>
        </div>

      <main className="grid-wrap">
        <HelixGrid
          key={revision}
          gridRef={gridRef}
          data={data}
          columns={mobile ? mobileColumns : columns}
          getRowId={(r) => r.id}
          checkboxSelection
          sideBar
          statusBar fillHandle enableCellFlash
          rowGroupPanel={mobile ? undefined : 'always'}
          quickFilter={deferredQuery}
          groupBy={groupBy}
          groupSelection="filteredDescendants"
          stickyGroupRows
          hideGroupedColumns
          floatingFilters={floatingFilters}
          pagination={paged}
          paginationPageSize={100}
          editType={rowEdit ? 'fullRow' : 'cell'}
          loading={!!loadingAnimation}
          loadingAnimation={loadingAnimation || undefined}
          density={density}
          theme={theme}
          striped={striped}
          onCellValuesChange={onCellValuesChange}
          onSelectionChange={(ids) => setSelected(ids.length)}
          aria-label="Customers"
          exportOptions={EXPORT}
        />
      </main>

      <footer className="statusbar">
        <span>
          <b>{size.toLocaleString()}</b> rows × <b>{columns.length}</b> columns
        </span>
        {genMs > 0 && <span>generated in {genMs.toFixed(0)}ms</span>}
        {selected > 0 && (
          <span className="accent">
            <b>{selected.toLocaleString()}</b> selected
          </span>
        )}
        <span className="hint">
          Drag to select · Enter or type to edit · Shift+click headers to multi-sort · drag headers to reorder
        </span>
      </footer>
    </div>
  );
}

function Segmented<V extends string | number>({ label, value, options, onChange }: { label: string; value: V; options: { value: V; label: string }[]; onChange: (v: V) => void }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      <span>{label}</span>
      {options.map((o) => (
        <button key={String(o.value)} aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

function HelixLogo() {
  return (
    <svg width="22" height="22" viewBox="0 0 32 32" aria-hidden>
      <defs>
        <linearGradient id="hxg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8b83ff" />
          <stop offset="1" stopColor="#4f46e5" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="8" fill="url(#hxg)" />
      <path d="M9 8c7 4 7 12 14 16M23 8C16 12 16 20 9 24" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" fill="none" />
      <path d="M11.5 12.5h9M11.5 19.5h9" stroke="#fff" strokeOpacity=".55" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function Chevron() {
  return (
    <svg className="select-chevron" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M3 4.5 6 7.5 9 4.5" />
    </svg>
  );
}
