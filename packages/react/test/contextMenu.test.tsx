// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { installDomStubs, makePeople, peopleColumns, renderGrid } from './helpers';

installDomStubs();

it('copies the clicked cell and restores focus after keyboard dismissal', async () => {
  const writeText = vi.fn(async () => {});
  vi.stubGlobal('navigator', Object.create(navigator, { clipboard: { value: { writeText } } }));
  try {
    const { container, viewport } = renderGrid({ data: makePeople(3), columns: peopleColumns });
    const cell = container.querySelector('[data-row="1"] [data-col="0"]')!;
    fireEvent.contextMenu(cell);
    const copy = screen.getByRole('menuitem', { name: 'Copy' });
    expect(document.activeElement).toBe(copy);
    fireEvent.click(copy);
    expect(writeText).toHaveBeenCalledWith('Grace 2');
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    fireEvent.keyDown(viewport, { key: 'F10', shiftKey: true });
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'End' });
    expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'Export PDF' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(document.activeElement).toBe(viewport);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('downloads PDF and Excel files with the configured name and options', async () => {
  const blobs: Blob[] = [];
  const names: string[] = [];
  vi.spyOn(URL, 'createObjectURL').mockImplementation((b) => { blobs.push(b as Blob); return 'blob:x'; });
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { names.push(this.download); });
  const { container } = renderGrid({
    data: makePeople(3), columns: peopleColumns,
    exportOptions: { fileName: 'people', pdf: { title: 'People report' }, excel: { sheetName: 'People' } },
  });
  for (const item of ['Export PDF', 'Export Excel']) {
    fireEvent.contextMenu(container.querySelector('[data-row="0"] [data-col="0"]')!);
    fireEvent.click(screen.getByRole('menuitem', { name: item }));
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  }
  expect(names).toEqual(['people.pdf', 'people.xlsx']);
  expect(blobs[0].type).toBe('application/pdf');
  const pdf = new Uint8Array(await blobs[0].arrayBuffer());
  const text = Array.from(pdf, (b) => String.fromCharCode(b)).join('');
  expect(text.startsWith('%PDF-1.4')).toBe(true);
  expect(text).toContain('/Title <FEFF');
});
