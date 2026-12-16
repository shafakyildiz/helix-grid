import type { ReactNode } from 'react';

function Icon({ children, size = 16 }: { children: ReactNode; size?: number }) {
  return (
    <svg className="hx-icon" width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {children}
    </svg>
  );
}

/** Icons used by the side bar, tool panels and drop zones (16px, 1.5 stroke). */
export const PanelIcons = {
  columns: () => (
    <Icon>
      <rect x="2.5" y="2.5" width="11" height="11" rx="2" />
      <path d="M6.25 2.5v11M9.75 2.5v11" />
    </Icon>
  ),
  filter: () => (
    <Icon>
      <path d="M2.5 3.5h11L9.25 8.6v3.65l-2.5 1.25V8.6z" />
    </Icon>
  ),
  panel: () => (
    <Icon>
      <rect x="2.5" y="2.5" width="11" height="11" rx="2" />
      <path d="M9.5 2.5v11" />
    </Icon>
  ),
  rowGroups: () => (
    <Icon>
      <path d="M2.5 3.5h11M4.5 8h9M6.5 12.5h7" />
      <path d="M2.5 3.5v9h1.5" />
    </Icon>
  ),
  values: () => (
    <Icon>
      <path d="M12 3.5H4.5L8.5 8l-4 4.5H12" />
    </Icon>
  ),
  pivot: () => (
    <Icon>
      <rect x="2.5" y="2.5" width="11" height="11" rx="2" />
      <path d="M2.5 6.25h11M6.25 2.5v11" />
    </Icon>
  ),
  chevron: () => (
    <Icon size={14}>
      <path d="M6 4l4 4-4 4" />
    </Icon>
  ),
  close: () => (
    <Icon size={12}>
      <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />
    </Icon>
  ),
  grip: () => (
    <svg className="hx-icon hx-grip" width="10" height="14" viewBox="0 0 10 14" fill="currentColor" aria-hidden>
      <circle cx="3" cy="3" r="1.1" />
      <circle cx="7" cy="3" r="1.1" />
      <circle cx="3" cy="7" r="1.1" />
      <circle cx="7" cy="7" r="1.1" />
      <circle cx="3" cy="11" r="1.1" />
      <circle cx="7" cy="11" r="1.1" />
    </svg>
  ),
  search: () => (
    <Icon>
      <circle cx="7" cy="7" r="4.25" />
      <path d="m10.25 10.25 3 3" />
    </Icon>
  ),
  expandAll: () => (
    <Icon>
      <path d="M5 6.5 8 3.5l3 3M5 9.5l3 3 3-3" />
    </Icon>
  ),
  collapseAll: () => (
    <Icon>
      <path d="M5 3.5l3 3 3-3M5 12.5l3-3 3 3" />
    </Icon>
  ),
};

/** Tri-state checkbox with a native input for accessibility. */
export function TriCheck({ state, onToggle, label }: { state: 'on' | 'off' | 'mixed'; onToggle: () => void; label: string }) {
  return (
    <span className="hx-check-wrap">
      <input
        type="checkbox"
        className="hx-sr-check"
        aria-label={label}
        checked={state === 'on'}
        ref={(el) => {
          if (el) el.indeterminate = state === 'mixed';
        }}
        onChange={onToggle}
      />
      <span className="hx-checkbox" data-state={state} aria-hidden>
        <svg viewBox="0 0 12 12" width="10" height="10">
          {state === 'mixed' ? (
            <path d="M2.5 6h7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          ) : (
            <path d="M2.5 6.2 5 8.6l4.5-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          )}
        </svg>
      </span>
    </span>
  );
}

export function PanelSearch({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="hx-search">
      {PanelIcons.search()}
      <input className="hx-input" type="text" placeholder={placeholder} aria-label={placeholder.replace('…', '')} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}
