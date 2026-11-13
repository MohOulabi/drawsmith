// @vitest-environment happy-dom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { Profiler } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { fitMapping, Minimap } from './minimap';
import { Kit, seen, store } from './test-kit';

afterEach(cleanup);

/** Waits for a frame, so the outline has followed the view. */
const frame = () =>
  new Promise<void>(resolve => requestAnimationFrame(() => resolve()));

async function setup(): Promise<{ renders: () => number }> {
  let count = 0;
  // The editor of the test before is still recorded until this one's
  // canvas starts; forget it, so the wait below is for this one.
  seen.editor = null;
  render(
    <Kit store={store()}>
      <Profiler id='minimap' onRender={() => count++}>
        <Minimap width={200} height={140} />
      </Profiler>
    </Kit>
  );
  await waitFor(() => expect(seen.editor?.getGeometry()).toBeTruthy());
  return { renders: () => count };
}

function outline(): HTMLElement {
  return document.querySelector('.ds-ui-minimap-frame') as HTMLElement;
}

describe('fitMapping', () => {
  it('fits the drawing in the picture with room round it, centred', () => {
    const m = fitMapping({ x: 0, y: 0, w: 400, h: 100 }, 200, 140);
    expect(m.scale).toBeCloseTo(184 / 400);
    expect(m.x).toBeCloseTo(8);
    expect(m.y).toBeCloseTo((140 - 100 * m.scale) / 2);
  });
});

describe('Minimap', () => {
  it('is named and says what it is and how to use it', async () => {
    await setup();
    const map = screen.getByRole('application', {
      name: 'Overview of the diagram',
    });
    expect(map.getAttribute('aria-roledescription')).toBe('minimap');
    const hint = document.getElementById(
      map.getAttribute('aria-describedby') ?? ''
    );
    expect(hint?.textContent).toMatch(/Press or drag/);
  });

  it('moves its outline with the view without rendering again', async () => {
    const { renders } = await setup();
    await waitFor(() => expect(outline().style.transform).not.toBe(''));
    const before = outline().style.transform;
    const count = renders();
    for (let i = 1; i <= 5; i++) {
      act(() => seen.editor?.viewport.panBy(-30, -10));
      await act(frame);
    }
    expect(outline().style.transform).not.toBe(before);
    expect(renders()).toBe(count);
  });

  it('centres the view where it is pressed, and follows a drag', async () => {
    await setup();
    const map = screen.getByRole('application', { name: /Overview/ });
    const editor = seen.editor;
    if (!editor) throw new Error('no editor');
    const g = editor.getGeometry();
    if (!g) throw new Error('no geometry');
    const m = fitMapping(g.bounds, 200, 140);
    const middle = () => {
      const r = editor.viewport.visibleRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    };
    // A press on the picture's point for canvas (300, 20).
    const at = (x: number, y: number) => ({
      clientX: x * m.scale + m.x,
      clientY: y * m.scale + m.y,
      pointerId: 1,
      button: 0,
    });
    fireEvent.pointerDown(map, at(300, 20));
    expect(middle().x).toBeCloseTo(300, 0);
    expect(middle().y).toBeCloseTo(20, 0);
    fireEvent.pointerMove(map, at(100, 40));
    expect(middle().x).toBeCloseTo(100, 0);
    fireEvent.pointerUp(map, at(100, 40));
    fireEvent.pointerMove(map, at(0, 0));
    expect(middle().x).toBeCloseTo(100, 0);
  });

  it('pans with the arrow keys', async () => {
    await setup();
    const map = screen.getByRole('application', { name: /Overview/ });
    const editor = seen.editor;
    const r = editor?.viewport.visibleRect();
    if (!editor || !r) throw new Error('no view');
    fireEvent.keyDown(map, { key: 'ArrowRight' });
    const after = editor.viewport.visibleRect();
    expect(after.x - r.x).toBeCloseTo(r.width * 0.1, 3);
  });

  it('collapses with its button', async () => {
    const opened: boolean[] = [];
    render(
      <Kit store={store()} canvas={false}>
        <Minimap onOpenChange={o => opened.push(o)} />
      </Kit>
    );
    const hide = screen.getByRole('button', { name: 'Hide overview' });
    expect(hide.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(hide);
    expect(screen.queryByRole('application')).toBeNull();
    const show = screen.getByRole('button', { name: 'Show overview' });
    expect(show.getAttribute('aria-expanded')).toBe('false');
    expect(opened).toEqual([false]);
  });
});
