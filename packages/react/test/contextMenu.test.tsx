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
    expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'Export Excel' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(document.activeElement).toBe(viewport);
  } finally {
    vi.unstubAllGlobals();
  }
});
