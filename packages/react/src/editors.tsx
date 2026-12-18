import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type FocusEvent as ReactFocusEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import type { Column, ColumnDef } from '@helixgrid/core';
import type { EditNav } from './types';

export type EditorKind = 'text' | 'number' | 'date' | 'boolean' | 'select';

/** String options for a select editor, from `def.meta.options`. */
export function selectOptions(def: ColumnDef<any>): string[] | null {
  const o = def.meta?.options;
  return Array.isArray(o) && o.every((x) => typeof x === 'string') ? (o as string[]) : null;
}

/** Which built-in editor a column uses: select when `meta.options` is set, else by `type` or value. */
export function editorKind(def: ColumnDef<any>, value: unknown): EditorKind {
  if (def.formula === true) return 'text';
  if (selectOptions(def)) return 'select';
  if (def.type) return def.type;
  if (typeof value === 'number') return 'number';
  if (typeof value === 'boolean') return 'boolean';
  if (value instanceof Date) return 'date';
  return 'text';
}

export interface EditorProps {
  column: Column<any>;
  value: unknown;
  /** Text to start with: the typed character, or the current value. */
  initial: string;
  /** True when editing started by typing (initial replaces the value). */
  typed: boolean;
  onCommit: (text: string, nav?: EditNav) => void | boolean;
  onCancel: () => void;
}

/** Picks the built-in editor for a column. */
export function BuiltinEditor(p: EditorProps) {
  const kind = editorKind(p.column.def, p.value);
  if (kind === 'select') return <SelectEditor {...p} options={selectOptions(p.column.def)!} />;
  if (kind === 'number') return <NumberEditor {...p} />;
  if (kind === 'date') return <DateEditor {...p} />;
  return <TextEditor {...p} />;
}

/** Read-only/toggle display for boolean cells. Toggling is handled by the grid. */
export function BoolCell({ checked, editable }: { checked: boolean; editable: boolean }) {
  return (
    <span
      role="checkbox"
      aria-checked={checked}
      aria-readonly={!editable || undefined}
      className="hx-checkbox hx-bool"
      data-state={checked ? 'on' : 'off'}
      data-readonly={!editable || undefined}
    >
      <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden>
        <path d="M2.5 6.2 5 8.6l4.5-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

/* ---------------- shared behavior ---------------- */

/** Commit/cancel exactly once; maps Enter/Tab/Escape to commit+navigation/cancel. */
function useFinish(onCommit: EditorProps['onCommit'], onCancel: () => void) {
  const done = useRef(false);
  const finish = (commit: boolean, text = '', nav?: EditNav) => {
    if (done.current) return;
    done.current = true;
    if (commit) {
      if (onCommit(text, nav) === false) done.current = false;
    } else onCancel();
  };
  /** Handles the common keys; returns true when handled. */
  const handleKey = (e: ReactKeyboardEvent, text: () => string): boolean => {
    e.stopPropagation();
    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      e.preventDefault();
      finish(true, text(), e.ctrlKey || e.metaKey ? 'fill' : e.shiftKey ? 'up' : 'down');
      return true;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      finish(true, text(), e.shiftKey ? 'prev' : 'next');
      return true;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      finish(false);
      return true;
    }
    return false;
  };
  return { finish, handleKey };
}

const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();

function useAutoFocus<E extends HTMLInputElement | HTMLElement>(caretEnd: boolean) {
  const ref = useRef<E>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    if (caretEnd && el instanceof HTMLInputElement && el.type === 'text') {
      const len = el.value.length;
      el.setSelectionRange(len, len);
    }
  }, [caretEnd]);
  return ref;
}

/* ---------------- text ---------------- */

export function TextEditor(p: EditorProps) {
  const ref = useAutoFocus<HTMLInputElement>(true);
  const { finish, handleKey } = useFinish(p.onCommit, p.onCancel);
  const text = () => ref.current?.value ?? '';
  return (
    <input
      ref={ref}
      type="text"
      className="hx-editor"
      defaultValue={p.initial}
      style={{ textAlign: p.column.align }}
      spellCheck={false}
      onKeyDown={(e) => handleKey(e, text)}
      onBlur={() => finish(true, text())}
      onPointerDown={stop}
      onDoubleClick={stop}
    />
  );
}

/* ---------------- number ---------------- */

const decimals = (s: string) => {
  const i = s.indexOf('.');
  return i < 0 ? 0 : s.length - i - 1;
};

export function NumberEditor(p: EditorProps) {
  const ref = useAutoFocus<HTMLInputElement>(true);
  const { finish, handleKey } = useFinish(p.onCommit, p.onCancel);
  const text = () => ref.current?.value ?? '';
  const step = (dir: 1 | -1, big: boolean) => {
    const el = ref.current;
    if (!el) return;
    const clean = el.value.replace(/[\s,_$€£¥%]/g, '');
    const cur = clean === '' ? 0 : Number(clean);
    if (Number.isNaN(cur)) return;
    const next = cur + dir * (big ? 10 : 1);
    el.value = next.toFixed(Math.min(decimals(clean), 10));
    el.select();
  };
  return (
    <input
      ref={ref}
      type="text"
      inputMode="decimal"
      className="hx-editor hx-editor-number"
      defaultValue={p.initial}
      style={{ textAlign: p.column.align }}
      spellCheck={false}
      autoComplete="off"
      aria-label={`${p.column.header} (number)`}
      onKeyDown={(e) => {
        if (handleKey(e, text)) return;
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          step(e.key === 'ArrowUp' ? 1 : -1, e.shiftKey);
        }
      }}
      onBlur={() => finish(true, text())}
      onPointerDown={stop}
      onDoubleClick={stop}
    />
  );
}

/* ---------------- date ---------------- */

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

function toIsoDay(value: unknown): string {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  if (typeof value === 'string' && ISO_DAY.test(value.slice(0, 10))) return value.slice(0, 10);
  return '';
}

export function DateEditor(p: EditorProps) {
  const ref = useAutoFocus<HTMLInputElement>(false);
  const { finish, handleKey } = useFinish(p.onCommit, p.onCancel);
  // A typed character cannot seed a date input; keep the current date instead.
  const initial = ISO_DAY.test(p.initial) ? p.initial : toIsoDay(p.value);
  const text = () => ref.current?.value ?? '';
  return (
    <input
      ref={ref}
      type="date"
      className="hx-editor hx-editor-date"
      defaultValue={initial}
      aria-label={`${p.column.header} (date)`}
      onKeyDown={(e) => handleKey(e, text)}
      onBlur={() => finish(true, text())}
      onPointerDown={stop}
      onDoubleClick={stop}
    />
  );
}

/* ---------------- select ---------------- */

const TYPEAHEAD_MS = 700;

function findPrefix(options: string[], prefix: string, from: number): number {
  const q = prefix.toLowerCase();
  for (let k = 0; k < options.length; k++) {
    const i = (from + k) % options.length;
    if (options[i].toLowerCase().startsWith(q)) return i;
  }
  return -1;
}

export function SelectEditor(p: EditorProps & { options: string[] }) {
  const { options } = p;
  const current = p.value == null ? '' : String(p.value);
  const [active, setActive] = useState(() => {
    if (p.typed && p.initial) {
      const i = findPrefix(options, p.initial, 0);
      if (i >= 0) return i;
    }
    return Math.max(0, options.indexOf(current));
  });
  const activeRef = useRef(active);
  activeRef.current = active;
  const ref = useAutoFocus<HTMLDivElement>(false);
  const listRef = useRef<HTMLDivElement>(null);
  const typeahead = useRef({ text: p.typed ? p.initial : '', at: p.typed ? Date.now() : 0 });
  const { finish, handleKey } = useFinish(p.onCommit, p.onCancel);
  const id = useId();
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [pos, setPos] = useState<CSSProperties | null>(null);
  const valueText = () => options[activeRef.current] ?? current;

  // Portal into the grid root (keeps theme variables; escapes row/viewport clipping).
  useLayoutEffect(() => {
    const anchor = ref.current?.closest<HTMLElement>('.hx-cell');
    const root = anchor?.closest<HTMLElement>('.hx-root');
    const viewport = anchor?.closest<HTMLElement>('.hx-viewport');
    if (!anchor || !root) return;
    setHost(root);
    const place = () => {
      const a = anchor.getBoundingClientRect();
      const r = root.getBoundingClientRect();
      const below = r.bottom - a.bottom - 8;
      const above = a.top - r.top - 8;
      const up = below < 160 && above > below;
      const left = Math.max(4, Math.min(a.left - r.left - root.clientLeft, r.width - 4 - Math.max(a.width, 160)));
      setPos({
        left,
        minWidth: Math.max(a.width, 160),
        maxHeight: Math.max(80, Math.min(288, up ? above : below)),
        ...(up ? { bottom: r.bottom - a.top + 4 - root.clientTop } : { top: a.bottom - r.top + 4 - root.clientTop }),
      });
    };
    place();
    viewport?.addEventListener('scroll', place, { passive: true });
    window.addEventListener('resize', place);
    return () => {
      viewport?.removeEventListener('scroll', place);
      window.removeEventListener('resize', place);
    };
  }, [ref]);

  useLayoutEffect(() => {
    // Manual "nearest" scroll: scrollIntoView could also scroll the (overflow: hidden) grid root.
    const list = listRef.current;
    const el = list?.querySelector<HTMLElement>(`[data-index="${active}"]`);
    if (!list || !el) return;
    if (el.offsetTop < list.scrollTop) list.scrollTop = el.offsetTop - 4;
    else if (el.offsetTop + el.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = el.offsetTop + el.offsetHeight - list.clientHeight + 4;
  }, [active, pos]);

  const move = (to: number) => setActive(Math.max(0, Math.min(options.length - 1, to)));

  const onKeyDown = (e: ReactKeyboardEvent) => {
    if (handleKey(e, valueText)) return;
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        return move(active + 1);
      case 'ArrowUp':
        e.preventDefault();
        return move(active - 1);
      case 'PageDown':
        e.preventDefault();
        return move(active + 8);
      case 'PageUp':
        e.preventDefault();
        return move(active - 8);
      case 'Home':
        e.preventDefault();
        return move(0);
      case 'End':
        e.preventDefault();
        return move(options.length - 1);
      case ' ':
        if (!typeahead.current.text) {
          e.preventDefault();
          finish(true, valueText());
          return;
        }
    }
    if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      const now = Date.now();
      const t = typeahead.current;
      const fresh = now - t.at > TYPEAHEAD_MS;
      t.text = fresh ? e.key : t.text + e.key;
      t.at = now;
      // Repeating one letter cycles through options starting with it.
      const cycling = t.text.length > 1 && [...t.text].every((c) => c.toLowerCase() === t.text[0].toLowerCase());
      const i = cycling ? findPrefix(options, e.key, active + 1) : findPrefix(options, t.text, fresh ? active + 1 : active);
      if (i >= 0) setActive(i);
    }
  };

  const listId = id + '-list';
  return (
    <>
      <div
        ref={ref}
        role="combobox"
        tabIndex={0}
        className="hx-select"
        aria-expanded
        aria-haspopup="listbox"
        aria-controls={listId}
        aria-activedescendant={`${id}-${active}`}
        aria-label={p.column.header}
        onKeyDown={onKeyDown}
        onBlur={() => finish(true, valueText())}
        onPointerDown={stop}
        onDoubleClick={stop}
      >
        <span className="hx-select-value">{options[active] ?? current}</span>
        <svg className="hx-select-chevron" width="12" height="12" viewBox="0 0 12 12" aria-hidden>
          <path d="M3 4.5 6 7.5l3-3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      {host &&
        pos &&
        createPortal(
          <div
            ref={listRef}
            id={listId}
            role="listbox"
            className="hx-listbox"
            style={pos}
            data-placement={pos.bottom != null ? 'top' : 'bottom'}
            onPointerDown={(e) => {
              e.preventDefault(); // keep focus (and the edit) in the combobox
              e.stopPropagation();
            }}
            onMouseDown={(e) => e.preventDefault()}
            onClick={stop}
            onDoubleClick={stop}
          >
            {options.map((o, i) => (
              <div
                key={o}
                id={`${id}-${i}`}
                role="option"
                className="hx-option"
                data-index={i}
                data-active={i === active || undefined}
                aria-selected={o === current}
                onPointerMove={() => i !== activeRef.current && setActive(i)}
                onClick={() => finish(true, o)}
              >
                <span className="hx-option-label">{o}</span>
                {o === current && (
                  <svg className="hx-option-check" width="12" height="12" viewBox="0 0 12 12" aria-hidden>
                    <path d="M2.5 6.2 5 8.6l4.5-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                )}
              </div>
            ))}
          </div>,
          host,
        )}
    </>
  );
}

/* ---------------- full-row editing ---------------- */

/** Shared by the fields of a row being edited with `editType: 'fullRow'`. */
export interface RowEditApi {
  /** Edited text by column id; only columns the user changed. */
  draft: Record<string, string>;
  errors: Record<string, string>;
  /** Column (display index) that takes focus, and text typed to start the edit. */
  focusCol: number;
  initial: string | null;
  commit: () => void;
  cancel: () => void;
}

const rawText = (value: unknown) =>
  value == null ? '' : value instanceof Date ? (Number.isNaN(value.getTime()) ? '' : value.toISOString().slice(0, 10)) : String(value);

/**
 * One field of a row edit. It never commits on its own: Enter saves the row,
 * Escape discards it, and leaving the row saves it. Tab moves between fields.
 */
export function RowEditField({ column, value, raw, api, autoFocus }: {
  column: Column<any>; value: unknown; raw: unknown; api: RowEditApi; autoFocus: boolean;
}) {
  const kind = editorKind(column.def, value);
  const typed = autoFocus && api.initial != null;
  const initial = column.id in api.draft ? api.draft[column.id] : typed ? api.initial! : rawText(raw);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (typed) api.draft[column.id] = api.initial!;
    if (!autoFocus || !ref.current) return;
    ref.current.focus({ preventScroll: true });
    if (ref.current instanceof HTMLInputElement && ref.current.type === 'text') {
      const len = ref.current.value.length;
      ref.current.setSelectionRange(len, len);
    }
  }, [autoFocus]);
  const error = api.errors[column.id];
  const set = (text: string) => { api.draft[column.id] = text; };
  const common = {
    ref: ref as never,
    className: 'hx-editor hx-row-field' + (kind === 'number' ? ' hx-editor-number' : ''),
    'aria-label': column.header,
    'aria-invalid': error ? true : undefined,
    title: error || undefined,
    onPointerDown: stop,
    onDoubleClick: stop,
    onKeyDown: (e: ReactKeyboardEvent) => {
      if (e.key === 'Tab') { e.stopPropagation(); return; } // native focus order within the row
      e.stopPropagation();
      if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); api.commit(); }
      else if (e.key === 'Escape') { e.preventDefault(); api.cancel(); }
    },
    onBlur: (e: ReactFocusEvent) => {
      // Save when focus leaves the row, not when it moves to another field of it.
      const row = (e.currentTarget as HTMLElement).closest('.hx-row');
      if (!row?.contains(e.relatedTarget as Node | null)) api.commit();
    },
  };
  if (kind === 'select' || kind === 'boolean') {
    const options = kind === 'boolean' ? ['true', 'false'] : selectOptions(column.def)!;
    return (
      <select {...common} defaultValue={initial} onChange={(e) => set(e.target.value)}>
        {!options.includes(initial) && <option value={initial}>{initial}</option>}
        {options.map((o) => <option key={o} value={o}>{kind === 'boolean' ? (o === 'true' ? 'Yes' : 'No') : o}</option>)}
      </select>
    );
  }
  return (
    <input
      {...common}
      type={kind === 'date' ? 'date' : 'text'}
      inputMode={kind === 'number' ? 'decimal' : undefined}
      defaultValue={kind === 'date' ? (ISO_DAY.test(initial) ? initial : toIsoDay(raw)) : initial}
      spellCheck={false}
      autoComplete="off"
      style={{ textAlign: column.align }}
      onChange={(e) => set(e.target.value)}
    />
  );
}
