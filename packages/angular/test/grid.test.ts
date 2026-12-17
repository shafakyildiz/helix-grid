// @vitest-environment jsdom
import '@angular/compiler';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HelixGridComponent } from '../src';

TestBed.initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
afterEach(() => { TestBed.resetTestingModule(); vi.restoreAllMocks(); });

function render() {
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(400);
  const fixture = TestBed.createComponent(HelixGridComponent<{ name: string }>);
  fixture.componentRef.setInput('columns', [{ field: 'name', valueFormatter: (v: string) => v.toUpperCase() }]);
  fixture.componentRef.setInput('data', [{ name: 'Beta' }, { name: 'Alpha' }]);
  fixture.componentRef.setInput('rowSelection', 'single');
  fixture.detectChanges();
  return { fixture, root: fixture.nativeElement as HTMLElement, component: fixture.componentInstance };
}

describe('HelixGridComponent', () => {
  it('sorts, selects and responds to input changes without recreating the grid', async () => {
    const { root, fixture, component } = render();
    const grid = component.grid;
    const click = vi.fn();
    component.rowClick.subscribe(click);
    root.querySelector<HTMLElement>('.hx-header-cell')!.click();
    await Promise.resolve();
    fixture.detectChanges();
    expect(root.querySelector('.hx-cell')!.textContent?.trim()).toBe('ALPHA');
    root.querySelector<HTMLElement>('.hx-cell')!.click();
    expect(click).toHaveBeenCalledWith({ name: 'Alpha' });
    expect(grid.getSelectedRows()).toEqual([{ name: 'Alpha' }]);
    fixture.componentRef.setInput('quickFilter', 'missing');
    fixture.detectChanges();
    expect(root.querySelector('.hx-empty')).toBeTruthy();
    fixture.componentRef.setInput('data', [{ name: 'missing' }]);
    fixture.detectChanges();
    expect(root.querySelector('.hx-cell')!.textContent?.trim()).toBe('MISSING');
    expect(component.grid).toBe(grid);
  });

  it('windows rows, follows scrolling and unsubscribes on destroy', async () => {
    const { root, fixture, component } = render();
    fixture.componentRef.setInput('data', Array.from({ length: 1000 }, (_, i) => ({ name: String(i) })));
    fixture.detectChanges();
    expect(root.querySelectorAll('.hx-row').length).toBeLessThan(50);
    const viewport = root.querySelector<HTMLElement>('.hx-viewport')!;
    viewport.scrollTop = 3600;
    viewport.dispatchEvent(new Event('scroll'));
    await vi.waitFor(() => expect(root.querySelector('[aria-rowindex="102"]')).toBeTruthy());
    fixture.detectChanges();
    expect(root.querySelector('[aria-rowindex="102"]')?.textContent?.trim()).toBe('100');
    const state = vi.fn();
    component.stateChange.subscribe(state);
    component.grid.setQuickFilter('1');
    fixture.destroy();
    component.grid.setQuickFilter('2');
    expect(state).toHaveBeenCalledTimes(1);
  });
});


@Component({
  imports: [HelixGridComponent],
  template: `
    <ng-template #cell let-c><strong>{{ c.formatted }} {{ suffix }}</strong></ng-template>
    <ng-template #panel let-p>Panel {{ p.grid.getRowModel().count }}</ng-template>
    <helix-grid [data]="rows" [columns]="[{field: 'name', editable: true, cell: cell}]"
      [sideBar]="{defaultToolPanel: 'custom', toolPanels: [{id: 'custom', label: 'Custom', render: panel}]}"
      rowNumbers checkboxSelection rowGroupPanel="always"
      (cellValueChange)="rows = [$event.newRow]" />
  `,
})
class Host {
  rows = [{ name: 'Alpha' }];
  suffix = '!';
}

it('mounts Angular cell and tool panel templates, gutters and immutable edit bindings', () => {
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  expect(root.querySelector('strong')?.textContent).toBe('Alpha !');
  expect(root.querySelector('.hx-tool-panel')?.textContent).toContain('Panel 1');
  expect(root.querySelector('[aria-label="Select all rows"]')).toBeTruthy();
  expect(root.querySelectorAll('.hx-header-cell')).toHaveLength(3);
  const component = fixture.debugElement.children[0].componentInstance as HelixGridComponent<{ name: string }>;
  component.grid.commitEdit({ row: 0, col: 2 }, 'Beta');
  fixture.detectChanges();
  expect(root.querySelector('strong')?.textContent).toBe('Beta !');
  fixture.destroy();
  expect(root.querySelector('.hx-root')).toBeNull();
});

it('updates editable rows internally when no edit outputs are bound', () => {
  const { fixture, component } = render();
  fixture.componentRef.setInput('columns', [{ field: 'name', editable: true }]);
  fixture.detectChanges();
  component.grid.commitEdit({ row: 0, col: 0 }, 'Gamma');
  expect(component.grid.state.data[0].name).toBe('Gamma');
  expect(component.data[0].name).toBe('Beta');
});
