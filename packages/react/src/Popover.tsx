import { useEffect, useLayoutEffect, useMemo, useRef, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** Theme variables copied from the grid onto portaled popovers. */
const THEME_VARS = [
  '--hx-font',
  '--hx-font-size',
  '--hx-font-mono',
  '--hx-bg',
  '--hx-fg',
  '--hx-fg-muted',
  '--hx-fg-subtle',
  '--hx-border',
  '--hx-border-strong',
  '--hx-header-bg',
  '--hx-row-hover',
  '--hx-accent',
  '--hx-accent-fg',
  '--hx-accent-soft',
  '--hx-accent-softer',
  '--hx-scrollbar',
  '--hx-scrollbar-hover',
];

export type PopoverCloseReason = 'outside' | 'escape' | 'scroll' | 'resize';

export interface PopoverProps {
  /** Element the popover is positioned against. */
  anchor: HTMLElement | null;
  onClose: (reason: PopoverCloseReason) => void;
  children: ReactNode;
  /** Horizontal alignment against the anchor. */
  align?: 'start' | 'end';
  className?: string;
  /** Gap between anchor and popover, px. */
  offset?: number;
}

const MARGIN = 8;

/** Reads the grid theme from the anchor so the portaled popover matches it. */
export function readTheme(anchor: HTMLElement | null): { style: CSSProperties; theme: 'light' | 'dark' } {
  const style: Record<string, string> = {};
  let theme: 'light' | 'dark' = 'light';
  if (anchor) {
    const cs = getComputedStyle(anchor);
    for (const v of THEME_VARS) {
      const val = cs.getPropertyValue(v).trim();
      if (val) style[v] = val;
    }
    const root = anchor.closest<HTMLElement>('.hx-root');
    const attr = root?.getAttribute('data-theme');
    if (attr === 'dark' || attr === 'light') theme = attr;
    else if (typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches) theme = 'dark';
  }
  return { style: style as CSSProperties, theme };
}

/**
 * Floating layer portaled into document.body. Positions itself under the
 * anchor, flips above / shifts horizontally to stay in the viewport, and
 * closes on outside pointer down, Escape, scroll and window resize.
 */
export function Popover({ anchor, onClose, children, align = 'start', className, offset = 6 }: PopoverProps) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const theme = useMemo(() => readTheme(anchor), [anchor]);

  // Position before paint and whenever the popover's own size changes.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !anchor) return;
    const place = () => {
      const a = anchor.getBoundingClientRect();
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      let left = align === 'end' ? a.right - w : a.left;
      left = Math.max(MARGIN, Math.min(left, vw - w - MARGIN));
      let top = a.bottom + offset;
      let side: 'bottom' | 'top' = 'bottom';
      if (top + h > vh - MARGIN && a.top - offset - h >= MARGIN) {
        top = a.top - offset - h;
        side = 'top';
      } else if (top + h > vh - MARGIN) {
        top = Math.max(MARGIN, vh - MARGIN - h);
      }
      el.style.left = `${Math.round(left)}px`;
      el.style.top = `${Math.round(top)}px`;
      el.dataset.side = side;
      const originX = align === 'end' ? 'right' : 'left';
      el.style.transformOrigin = `${originX} ${side === 'bottom' ? 'top' : 'bottom'}`;
    };
    place();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(place) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [anchor, align, offset]);

  useEffect(() => {
    const el = ref.current;
    const inside = (t: EventTarget | null) => t instanceof Node && !!el && el.contains(t);
    const onDown = (e: PointerEvent) => {
      if (inside(e.target)) return;
      if (anchor && e.target instanceof Node && anchor.contains(e.target)) return; // anchor toggles itself
      closeRef.current('outside');
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      closeRef.current('escape');
    };
    const onScroll = (e: Event) => {
      if (inside(e.target)) return;
      closeRef.current('scroll');
    };
    const onResize = () => closeRef.current('resize');
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }, [anchor]);

  if (typeof document === 'undefined') return null;

  // React events bubble through portals to the grid; keep them in here so
  // menu clicks don't sort the column and typing doesn't drive the grid.
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();

  return createPortal(
    <div
      className="hx-root-vars"
      data-theme={theme.theme}
      style={theme.style}
      onClick={stop}
      onDoubleClick={stop}
      onPointerDown={stop}
      onMouseDown={stop}
      onKeyDown={stop}
      onFocus={stop}
      onBlur={stop}
      onContextMenu={stop}
    >
      <div ref={ref} className={className ? `hx-popover ${className}` : 'hx-popover'}>
        {children}
      </div>
    </div>,
    document.body,
  );
}
