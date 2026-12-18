import { useText } from './locale';
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { Grid, exportCsv, exportExcel, exportPdf, type GridExportSettings } from '@helixgrid/core';
import { Popover } from './Popover';

function download(name: string, data: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ContextMenu<T>({ grid, viewportRef, exportSettings = {} }: {
  grid: Grid<T>;
  viewportRef: RefObject<HTMLDivElement | null>;
  exportSettings?: GridExportSettings;
}) {
  const file = exportSettings.fileName || 'grid';
  const tr = useText();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [error, setError] = useState('');
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const viewport = viewportRef.current!;
    function show(cell: HTMLElement) {
      const pos = { row: Number(cell.closest<HTMLElement>('[data-row]')!.dataset.row), col: Number(cell.dataset.col) };
      const range = grid.state.selection && Grid.normalizeRange(grid.state.selection);
      if (!range || pos.row < range.start.row || pos.row > range.end.row ||
          pos.col < range.start.col || pos.col > range.end.col) grid.setFocusedCell(pos);
      setError('');
      setAnchor(cell);
    }
    function open(e: MouseEvent | KeyboardEvent) {
      const target = e.target as HTMLElement;
      if (target.closest('.hx-viewport') !== viewport || target.closest('input,textarea,[contenteditable],.hx-editing')) return;
      const keyboard = e.type === 'keydown';
      if (keyboard && (e as KeyboardEvent).key !== 'ContextMenu' &&
          !((e as KeyboardEvent).key === 'F10' && e.shiftKey)) return;
      const cell = keyboard ? viewport.querySelector<HTMLElement>('.hx-cell.hx-focused') :
        target.closest<HTMLElement>('.hx-cell[data-col]');
      if (!cell?.closest('[data-row]')) return;
      e.preventDefault();
      show(cell);
    }
    viewport.addEventListener('contextmenu', open);
    viewport.addEventListener('keydown', open);
    return () => {
      viewport.removeEventListener('contextmenu', open);
      viewport.removeEventListener('keydown', open);
    };
  }, [grid, viewportRef]);

  useLayoutEffect(() => {
    if (anchor) menu.current?.querySelector<HTMLButtonElement>('button:enabled')?.focus();
  }, [anchor]);

  if (!anchor) return null;
  const close = (focus: boolean) => {
    setAnchor(null);
    if (focus) viewportRef.current?.focus({ preventScroll: true });
  };
  const actions: [string, () => unknown, boolean?][] = [
    ['Copy', () => navigator.clipboard.writeText(grid.getSelectionText()), !navigator.clipboard?.writeText],
    ['Paste', async () => grid.pasteText(await navigator.clipboard.readText()), !navigator.clipboard?.readText],
    ['Clear cells', () => grid.clearSelectedCells()],
    ['Fill down', () => grid.fillDown()],
    ['Undo', () => grid.undo(), !grid.canUndo()],
    ['Redo', () => grid.redo(), !grid.canRedo()],
    ['Export CSV', () => download(file + '.csv', '\ufeff' + exportCsv(grid, exportSettings.csv), 'text/csv;charset=utf-8')],
    ['Export Excel', () => download(file + '.xlsx', new Uint8Array(exportExcel(grid, exportSettings.excel)),
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')],
    ['Export PDF', () => download(file + '.pdf', new Uint8Array(exportPdf(grid, exportSettings.pdf)), 'application/pdf')],
  ];
  return <Popover anchor={anchor} onClose={reason => close(reason === 'escape')}>
    <div ref={menu} role="menu" aria-label={tr('Cell actions')} className="hx-context-menu"
      onKeyDown={event => {
        if (event.key === 'Tab') { close(true); return; }
        if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const items = [...event.currentTarget.querySelectorAll('button:enabled')] as HTMLButtonElement[];
        const index = items.indexOf(event.target as HTMLButtonElement);
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 :
          (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        items[next]?.focus();
      }}>
      {actions.map(([label, run, disabled]) => <button type="button" key={label} role="menuitem"
        className="hx-menu-item" disabled={disabled} onClick={async () => {
          try { await run(); close(true); }
          catch (e) { setError(e instanceof Error ? e.message : 'Action failed'); }
        }}>{tr(label)}</button>)}
      {error && <div role="alert">{error}</div>}
    </div>
  </Popover>;
}
