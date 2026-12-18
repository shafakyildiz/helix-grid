import { useEffect, useRef, useState, type RefObject } from 'react';
import type { Grid } from '@helixgrid/core';
import { useGridState } from './hooks';
import { useText } from './locale';

interface PaginationProps<T> {
  grid: Grid<T>;
  /** Page sizes offered in the selector. Empty hides it. */
  sizes: readonly number[];
  viewport: RefObject<HTMLDivElement | null>;
}

/** Footer for client-side pagination: row range, page size and page controls. */
export function Pagination<T>({ grid, sizes, viewport }: PaginationProps<T>) {
  const tr = useText();
  useGridState(grid, (s) => s); // re-render on any page, filter or data change
  const size = grid.getPageSize();
  const page = grid.getPage();
  const pages = grid.getPageCount();
  const total = grid.getFullRowModel().count;
  const first = total ? page * size + 1 : 0;
  const last = Math.min(total, (page + 1) * size);
  const go = (next: number) => {
    grid.setPage(next);
    if (viewport.current) viewport.current.scrollTop = 0;
  };
  const options = sizes.includes(size) ? sizes : [...sizes, size].sort((a, b) => a - b);

  return (
    <nav className="hx-pager hx-pagination" aria-label={tr('Pagination')}>
      {sizes.length > 0 && (
        <label className="hx-page-size">
          <span>{tr('Rows per page')}</span>
          <select value={size} onChange={(e) => grid.setPageSize(Number(e.target.value))}>
            {options.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
      )}
      <span className="hx-page-range" role="status">
        {first}–{last} {tr('of')} {total}
      </span>
      <span className="hx-page-buttons">
        <PageButton label={tr('First page')} disabled={page === 0} onClick={() => go(0)} d="M11 4 7 8l4 4M5 4v8" />
        <PageButton label={tr('Previous page')} disabled={page === 0} onClick={() => go(page - 1)} d="M10 4 6 8l4 4" />
        <PageInput page={page} pages={pages} onChange={go} label={tr('Page')} of={tr('of')} />
        <PageButton label={tr('Next page')} disabled={page >= pages - 1} onClick={() => go(page + 1)} d="m6 4 4 4-4 4" />
        <PageButton label={tr('Last page')} disabled={page >= pages - 1} onClick={() => go(pages - 1)} d="m5 4 4 4-4 4M11 4v8" />
      </span>
    </nav>
  );
}

function PageButton({ label, disabled, onClick, d }: { label: string; disabled: boolean; onClick: () => void; d: string }) {
  return (
    <button type="button" className="hx-page-btn" aria-label={label} title={label} disabled={disabled} onClick={onClick}>
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d={d} />
      </svg>
    </button>
  );
}

/** Editable page number; commits on Enter or blur. */
function PageInput({ page, pages, onChange, label, of }: { page: number; pages: number; onChange: (p: number) => void; label: string; of: string }) {
  const [text, setText] = useState(String(page + 1));
  const editing = useRef(false);
  useEffect(() => {
    if (!editing.current) setText(String(page + 1));
  }, [page]);
  const commit = () => {
    editing.current = false;
    const n = Number(text);
    if (Number.isFinite(n) && n >= 1) onChange(Math.min(pages, Math.floor(n)) - 1);
    setText(String(Math.min(pages, Math.max(1, Math.floor(n) || page + 1))));
  };
  return (
    <span className="hx-page-number">
      <input
        aria-label={label}
        inputMode="numeric"
        value={text}
        size={Math.max(2, String(pages).length)}
        onFocus={(e) => { editing.current = true; e.currentTarget.select(); }}
        onChange={(e) => setText(e.target.value.replace(/\D/g, ''))}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
          else if (e.key === 'Escape') { editing.current = false; setText(String(page + 1)); }
        }}
      />
      <span aria-hidden>{of} {pages}</span>
    </span>
  );
}

/**
 * One shared tooltip for cells and headers that carry `data-hx-tip`. It opens
 * after a short hover delay and closes on leave, scroll, wheel or key press.
 */
export function useTooltip(root: RefObject<HTMLElement | null>, delay = 450) {
  const [tip, setTip] = useState<{ text: string; x: number; y: number; below: boolean } | null>(null);
  useEffect(() => {
    const host = root.current;
    if (!host) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let target: HTMLElement | null = null;
    const hide = () => {
      clearTimeout(timer);
      target = null;
      setTip(null);
    };
    const over = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-hx-tip]');
      if (el === target) return;
      hide();
      if (!el || !host.contains(el)) return;
      target = el;
      timer = setTimeout(() => {
        if (target !== el || !el.isConnected) return;
        const r = el.getBoundingClientRect();
        const box = host.getBoundingClientRect();
        const below = r.top - box.top < 40;
        setTip({ text: el.dataset.hxTip!, x: r.left - box.left + Math.min(r.width / 2, 120), y: below ? r.bottom - box.top + 6 : r.top - box.top - 6, below });
      }, delay);
    };
    host.addEventListener('pointerover', over);
    host.addEventListener('pointerleave', hide);
    host.addEventListener('pointerdown', hide);
    host.addEventListener('wheel', hide, { passive: true });
    host.addEventListener('scroll', hide, true);
    host.addEventListener('keydown', hide);
    return () => {
      clearTimeout(timer);
      host.removeEventListener('pointerover', over);
      host.removeEventListener('pointerleave', hide);
      host.removeEventListener('pointerdown', hide);
      host.removeEventListener('wheel', hide);
      host.removeEventListener('scroll', hide, true);
      host.removeEventListener('keydown', hide);
    };
  }, [root, delay]);
  return tip && (
    <div className="hx-tooltip" role="tooltip" data-below={tip.below || undefined} style={{ left: tip.x, top: tip.y }}>
      {tip.text}
    </div>
  );
}
