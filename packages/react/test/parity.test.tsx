// @vitest-environment jsdom
import '@angular/compiler';
import { TestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { act, fireEvent, within } from '@testing-library/react';
import { createApp, h, type Component } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HelixGridComponent } from '@helixgrid/angular';
import { HelixGrid as VueGrid } from '@helixgrid/vue';
import type { HelixGridProps } from '@helixgrid/react';
import {
  bodyRows, focusGrid, focusedCell, installDomStubs, key, makePeople,
  peopleColumns, renderGrid, type Person,
} from './helpers';

installDomStubs();
TestBed.initTestEnvironment(BrowserTestingModule, platformBrowserTesting());

let dispose: (() => void) | undefined;
afterEach(() => {
  act(() => dispose?.());
  dispose = undefined;
  TestBed.resetTestingModule();
  Reflect.deleteProperty(navigator, 'clipboard');
});

// Exercise public component boundaries using identical data and DOM interactions.
describe.each(['React', 'Vue', 'Angular'])('%s grid interactions', framework => {
  function mount(options: Partial<HelixGridProps<Person>> = {}) {
    const props = { data: makePeople(100), columns: peopleColumns, ...options };
    if (framework === 'React') return renderGrid(props).container;
    if (framework === 'Angular') {
      const fixture = TestBed.createComponent(HelixGridComponent<Person>);
      const { onCellValuesChange, ...inputs } = props;
      if (onCellValuesChange) fixture.componentInstance.cellValuesChange.subscribe(onCellValuesChange);
      for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
      dispose = () => fixture.destroy();
      act(() => fixture.detectChanges());
      return fixture.nativeElement as HTMLElement;
    }
    const host = document.body.appendChild(document.createElement('div'));
    const app = createApp(() => h(VueGrid as Component, props));
    dispose = () => { app.unmount(); host.remove(); };
    act(() => { app.mount(host); });
    return host;
  }

  it('copies a keyboard range as TSV', () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    const container = mount();
    const viewport = within(container).getByRole('grid');
    focusGrid(viewport);
    expect(focusedCell(container)).toEqual({ row: 0, col: 0 });
    key(viewport, 'ArrowRight', { shiftKey: true });
    key(viewport, 'ArrowDown', { shiftKey: true });
    key(viewport, 'c', { ctrlKey: true });
    expect(writeText).toHaveBeenCalledWith('Ada 1\t20\nGrace 2\t27');
  });

  it('emits a single batch for pasted numeric and text cells', () => {
    const onCellValuesChange = vi.fn();
    const container = mount({ onCellValuesChange });
    const viewport = within(container).getByRole('grid');
    focusGrid(viewport);
    key(viewport, 'ArrowRight');
    fireEvent.paste(viewport, { clipboardData: { getData: () => '42\tLondon' } });
    expect(onCellValuesChange).toHaveBeenCalledTimes(1);
    expect(onCellValuesChange.mock.calls[0][0]).toMatchObject([
      { sourceIndex: 0, newValue: 42 },
      { sourceIndex: 0, newValue: 'London', newRow: { age: 42, city: 'London' } },
    ]);
  });

  it('combines row drag handles with variable-height virtualization', () => {
    const container = mount({ rowDragging: true, getRowHeight: row => Number(row.id) % 2 ? 50 : 30,
      getRowId: person => person.id });
    const rows = bodyRows(container);
    expect(rows.length).toBeLessThan(100);
    expect(rows[0].querySelector('.hx-drag-handle')).toBeTruthy();
    expect(rows[0].style.height).toBe('50px');
    expect(rows[1].style.height).toBe('30px');
    expect(container.querySelector<HTMLElement>('.hx-body')!.style.height).toBe('4000px');
  });

  it('hides a column through the tool panel and exposes the grouping drop zone', () => {
    const container = mount({ sideBar: true, rowGroupPanel: 'always' });
    const ui = within(container);
    expect(container.querySelector('.hx-group-panel')).toBeTruthy();
    fireEvent.click(ui.getByRole('button', { name: 'Columns' }));
    const header = '.hx-header [data-col-id="age"]';
    expect(container.querySelector(header)).toBeTruthy();
    fireEvent.click(ui.getByLabelText('Age'));
    expect(container.querySelector(header)).toBeNull();
  });
});
