import { useEffect, useLayoutEffect, useState, type ReactNode, type RefObject } from 'react';
import type { ColumnLayout } from '@helixgrid/core';
import { useText } from './locale';

/** Built-in loading animations. */
export type LoadingAnimation = 'skeleton' | 'shimmer' | 'spinner' | 'dots' | 'bar';

export const LOADING_ANIMATIONS: readonly LoadingAnimation[] = ['skeleton', 'shimmer', 'spinner', 'dots', 'bar'];

interface LoadingLayerProps<T> {
  animation: LoadingAnimation;
  layout: ColumnLayout<T>;
  viewport: RefObject<HTMLDivElement | null>;
  /** Space taken by header rows and pinned rows at the top and bottom of the viewport. */
  top: number;
  bottom: number;
  rowHeight: number;
  overlay?: ReactNode;
  text?: string;
}

/** Stable pseudo-random bar widths, so skeleton rows look like text without flickering. */
function barWidth(row: number, col: number) {
  const h = Math.sin(row * 12.9898 + col * 78.233) * 43758.5453;
  return 38 + Math.floor((h - Math.floor(h)) * 50);
}

/**
 * Covers the grid body while data loads. Skeleton and shimmer draw placeholder
 * rows aligned to the columns; spinner and dots dim the rows under a message;
 * bar is an indeterminate progress line that leaves the rows usable.
 */
export function LoadingLayer<T>({ animation, layout, viewport, top, bottom, rowHeight, overlay, text }: LoadingLayerProps<T>) {
  const tr = useText();
  const label = text ?? tr('Loading…');
  const [box, setBox] = useState({ top: 0, left: 0, width: 0, height: 0, scrollLeft: 0 });
  useLayoutEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const measure = () => setBox((b) => {
      const next = { top: el.offsetTop + top, left: el.offsetLeft, width: el.clientWidth, height: Math.max(0, el.clientHeight - top - bottom), scrollLeft: el.scrollLeft };
      return Object.keys(next).every((k) => next[k as keyof typeof next] === b[k as keyof typeof b]) ? b : next;
    });
    measure();
    el.addEventListener('scroll', measure, { passive: true });
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => {
      el.removeEventListener('scroll', measure);
      ro?.disconnect();
    };
  }, [viewport, top, bottom, layout]);

  const style = { top: box.top, left: box.left, width: box.width, height: box.height };
  const status = <span className={animation === 'spinner' || animation === 'dots' || overlay ? 'hx-loading-label' : 'hx-announce'}>{label}</span>;

  if (overlay != null) {
    return (
      <div className="hx-loading hx-loading-overlay" role="status" aria-live="polite" style={style}>
        <div className="hx-loading-card">{overlay}</div>
      </div>
    );
  }
  if (animation === 'bar') {
    return (
      <div className="hx-loading hx-loading-bar" role="status" aria-live="polite" style={{ ...style, height: 3 }}>
        <span className="hx-loading-bar-track" aria-hidden />
        {status}
      </div>
    );
  }
  if (animation === 'spinner' || animation === 'dots') {
    return (
      <div className="hx-loading hx-loading-overlay" role="status" aria-live="polite" style={style}>
        <div className="hx-loading-card">
          {animation === 'spinner'
            ? <span className="hx-spinner" aria-hidden />
            : <span className="hx-dots" aria-hidden><i /><i /><i /></span>}
          {status}
        </div>
      </div>
    );
  }

  // Skeleton and shimmer: placeholder rows aligned with the visible columns.
  const rows = Math.max(1, Math.ceil(box.height / rowHeight));
  const rightStart = Math.min(box.width, layout.totalWidth) - layout.rightWidth;
  const cells: { key: string; left: number; width: number; col: number; align: string }[] = [];
  for (const slot of layout.left) cells.push({ key: slot.column.id, left: slot.left, width: slot.width, col: cells.length, align: slot.column.align });
  for (const slot of layout.center) {
    // Clip scrolled columns to the space between the pinned regions.
    const start = layout.leftWidth + slot.left - box.scrollLeft;
    const left = Math.max(start, layout.leftWidth);
    const width = Math.min(start + slot.width, rightStart) - left;
    if (width > 0) cells.push({ key: slot.column.id, left, width, col: cells.length, align: slot.column.align });
  }
  for (const slot of layout.right) cells.push({ key: slot.column.id, left: rightStart + slot.left, width: slot.width, col: cells.length, align: slot.column.align });
  return (
    <div className={'hx-loading hx-loading-skeleton' + (animation === 'shimmer' ? ' hx-shimmer' : '')} role="status" aria-live="polite" style={style}>
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="hx-skeleton-row" style={{ height: rowHeight, top: r * rowHeight }} aria-hidden>
          {cells.map((c) => c.key.startsWith('__hx') ? null : (
            <span key={c.key} className="hx-skeleton-cell" data-align={c.align} style={{ left: c.left, width: c.width }}>
              <i style={{ width: barWidth(r, c.col) + '%' }} />
            </span>
          ))}
        </div>
      ))}
      {status}
    </div>
  );
}

/** True once `active` has stayed on for `delay` ms; turns off at once. */
export function useDelayed(active: boolean, delay: number) {
  const [shown, setShown] = useState(active && delay <= 0);
  useEffect(() => {
    if (!active) { setShown(false); return; }
    if (delay <= 0) { setShown(true); return; }
    const t = setTimeout(() => setShown(true), delay);
    return () => clearTimeout(t);
  }, [active, delay]);
  return active && shown;
}
