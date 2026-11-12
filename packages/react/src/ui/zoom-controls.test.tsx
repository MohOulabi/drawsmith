// @vitest-environment happy-dom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Kit, seen, store } from './test-kit';
import { ZoomControls } from './zoom-controls';

afterEach(cleanup);

async function setup() {
  const s = store();
  render(
    <Kit store={s}>
      <ZoomControls />
    </Kit>
  );
  await waitFor(() => expect(seen.editor?.getStatus()).toBe('ready'));
  const vp = seen.editor?.viewport;
  if (!vp) throw new Error('no view');
  return {
    store: s,
    zoomBy: vi.spyOn(vp, 'zoomBy'),
    zoomTo: vi.spyOn(vp, 'zoomTo'),
    fit: vi.spyOn(vp, 'fit'),
  };
}

describe('ZoomControls', () => {
  it('zooms out, in and fits through the view', async () => {
    const { zoomBy, fit } = await setup();
    expect(screen.getByRole('toolbar', { name: 'Zoom' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(zoomBy).toHaveBeenLastCalledWith(1.25, { animate: true });
    fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
    expect(zoomBy).toHaveBeenLastCalledWith(0.8, { animate: true });
    fireEvent.click(screen.getByRole('button', { name: 'Fit' }));
    expect(fit).toHaveBeenCalled();
  });

  it('shows the zoom, and its menu sets one', async () => {
    const { zoomTo } = await setup();
    act(() => seen.editor?.viewport.zoomTo(1));
    const level = await screen.findByRole('button', {
      name: 'Zoom level 100%',
    });
    expect(level.textContent).toBe('100%');
    expect(level.getAttribute('aria-haspopup')).toBe('menu');
    expect(level.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(level);
    const menu = screen.getByRole('menu', { name: 'Zoom' });
    expect(level.getAttribute('aria-expanded')).toBe('true');
    expect(level.getAttribute('aria-controls')).toBe(menu.id);
    expect(
      [...menu.querySelectorAll('[role^="menuitem"]')].map(i => i.textContent)
    ).toEqual(['50%', '100%', '200%', 'Fit', 'Fit selection']);
    const hundred = screen.getByRole('menuitemradio', { name: '100%' });
    expect(hundred.getAttribute('aria-checked')).toBe('true');
    expect(
      screen
        .getByRole('menuitem', { name: 'Fit selection' })
        .getAttribute('aria-disabled')
    ).toBe('true');
    fireEvent.click(screen.getByRole('menuitemradio', { name: '200%' }));
    expect(zoomTo).toHaveBeenLastCalledWith(2, { animate: true });
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('opens its menu from the keyboard and gives focus back', async () => {
    await setup();
    const level = screen.getByRole('button', { name: /^Zoom level/ });
    act(() => level.focus());
    fireEvent.keyDown(level, { key: 'ArrowDown' });
    await waitFor(() =>
      expect(document.activeElement?.textContent).toBe('50%')
    );
    const menu = screen.getByRole('menu');
    fireEvent.keyDown(menu, { key: 'End' });
    expect(document.activeElement?.textContent).toBe('Fit selection');
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(document.activeElement?.textContent).toBe('50%');
    fireEvent.keyDown(menu, { key: 'ArrowUp' });
    expect(document.activeElement?.textContent).toBe('Fit selection');
    fireEvent.keyDown(menu, { key: 'Home' });
    expect(document.activeElement?.textContent).toBe('50%');
    // Typing goes to the next item that starts with the letter.
    fireEvent.keyDown(menu, { key: 'f' });
    expect(document.activeElement?.textContent).toBe('Fit');
    fireEvent.keyDown(menu, { key: 'f' });
    expect(document.activeElement?.textContent).toBe('Fit selection');
    fireEvent.keyDown(menu, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(level);

    fireEvent.keyDown(level, { key: 'ArrowUp' });
    await waitFor(() =>
      expect(document.activeElement?.textContent).toBe('Fit selection')
    );
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('menu')).toBeNull();
  });
});
