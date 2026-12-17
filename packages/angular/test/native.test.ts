// @vitest-environment jsdom
import '@angular/compiler';
import { Component } from "@angular/core";
import { TestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HelixGridComponent } from '../src/native';

TestBed.initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
afterEach(() => TestBed.resetTestingModule());

function render() {
  const fixture = TestBed.createComponent(HelixGridComponent<{ name: string }>);
  fixture.componentRef.setInput('columns', [{ field: 'name', valueFormatter: (v: string) => v.toUpperCase() }]);
  fixture.componentRef.setInput('data', [{ name: 'Beta' }, { name: 'Alpha' }]);
  fixture.componentRef.setInput('rowSelection', 'single');
  fixture.detectChanges();
  return { fixture, root: fixture.nativeElement as HTMLElement, component: fixture.componentInstance };
}

describe('HelixGridComponent', () => {
  it('sorts, selects and responds to input changes without recreating the grid', () => {
    const { root, fixture, component } = render();
    const grid = component.grid;
    const click = vi.fn();
    component.rowClick.subscribe(click);
    root.querySelector<HTMLElement>('.hx-header-cell')!.click();
    fixture.detectChanges();
    expect(root.querySelector('.hx-cell')!.textContent?.trim()).toBe('ALPHA');
    root.querySelector<HTMLElement>('.hx-row')!.click();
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

  it('windows rows, follows scrolling and unsubscribes on destroy', () => {
    const { root, fixture, component } = render();
    fixture.componentRef.setInput('data', Array.from({ length: 1000 }, (_, i) => ({ name: String(i) })));
    fixture.detectChanges();
    expect(root.querySelectorAll('.hx-row').length).toBeLessThan(50);
    const viewport = root.querySelector<HTMLElement>('.hx-viewport')!;
    viewport.scrollTop = 3600;
    viewport.dispatchEvent(new Event('scroll'));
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
  imports:[HelixGridComponent],
  template:`
    <ng-template #label let-c><strong>{{ c.formatted }}</strong></ng-template>
    <helix-grid [data]="data" [columns]="[{field:'name', editable:true}]" [cell]="label"
      statusBar sideBar (cellValueChange)="data = [$event.newRow]" />
  `,
})
class NativeHost {
  data = [{name:'Tea'}];
}

it('binds native Angular templates and forwards edited records', () => {
  const fixture=TestBed.createComponent(NativeHost);
  fixture.detectChanges();
  const root=fixture.nativeElement as HTMLElement;
  expect(root.querySelector('strong')?.textContent).toBe('Tea');
  const component=fixture.debugElement.children[0].componentInstance as HelixGridComponent<{name:string}>;
  component.grid.commitEdit({row:0,col:0},'Coffee');
  fixture.detectChanges();
  expect(root.querySelector('strong')?.textContent).toBe('Coffee');
  fixture.destroy();
  expect(root.querySelector('.hx-root')).toBeNull();
});
