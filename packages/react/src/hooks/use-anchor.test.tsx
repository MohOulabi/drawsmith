// @vitest-environment happy-dom
import { createDiagramStore } from '@drawsmith/core/edit';
import type { EditorSession } from '@drawsmith/dom/edit';
import {
  act,
  cleanup,
  fireEvent,
  render,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Canvas } from '../canvas';
import { repoFile } from '../diagram/test-files';
import { EditorRoot } from '../parts/root';
import { placeBeside } from './anchor-place';
import { doc } from './test-root';
import { type AnchorOptions, useAnchor } from './use-anchor';
import { useEditorSession } from './use-editor';
import { useSelection } from './use-selection';

const CANVAS = { x: 0, y: 0, w: 800, h: 600 };
const PART = { w: 120, h: 40 };
const AT = { gap: 10, inset: 8, rtl: false };

describe('placeBeside', () => {
  it('puts the part on the side asked for, centred and the gap away', () => {
    const box = { x: 300, y: 200, w: 100, h: 60 };
    expect(placeBeside(box, PART, CANVAS, 'top', AT)).toEqual({
      x: 290,
      y: 150,
      side: 'top',
    });
    expect(placeBeside(box, PART, CANVAS, 'bottom', AT)).toEqual({
      x: 290,
      y: 270,
      side: 'bottom',
    });
    expect(placeBeside(box, PART, CANVAS, 'end', AT)).toEqual({
      x: 410,
      y: 210,
      side: 'end',
    });
    expect(placeBeside(box, PART, CANVAS, 'start', AT)).toEqual({
      x: 170,
      y: 210,
      side: 'start',
    });
  });

  it('turns start and end round in a right-to-left page', () => {
    const box = { x: 300, y: 200, w: 100, h: 60 };
    const rtl = { ...AT, rtl: true };
    expect(placeBeside(box, PART, CANVAS, 'end', rtl).x).toBe(170);
    expect(placeBeside(box, PART, CANVAS, 'start', rtl).x).toBe(410);
  });

  it('flips to the other side when there is no room', () => {
    const nearTop = { x: 300, y: 20, w: 100, h: 60 };
    expect(placeBeside(nearTop, PART, CANVAS, 'top', AT)).toEqual({
      x: 290,
      y: 90,
      side: 'bottom',
    });
    const nearBottom = { x: 300, y: 540, w: 100, h: 50 };
    expect(placeBeside(nearBottom, PART, CANVAS, 'bottom', AT).side).toBe(
      'top'
    );
    const nearEnd = { x: 700, y: 200, w: 80, h: 60 };
    expect(placeBeside(nearEnd, PART, CANVAS, 'end', AT)).toEqual({
      x: 570,
      y: 210,
      side: 'start',
    });
  });

  it('stays inside the canvas across the side it sits on', () => {
    const atLeft = { x: -40, y: 300, w: 60, h: 40 };
    expect(placeBeside(atLeft, PART, CANVAS, 'top', AT).x).toBe(8);
    const atRight = { x: 790, y: 300, w: 60, h: 40 };
    expect(placeBeside(atRight, PART, CANVAS, 'top', AT).x).toBe(672);
  });

  it('sits inside the view at the top when the box is larger than the view', () => {
    const huge = { x: -200, y: -300, w: 1400, h: 1500 };
    expect(placeBeside(huge, PART, CANVAS, 'top', AT)).toEqual({
      x: 340,
      y: 8,
      side: 'top',
    });
  });

  it('keeps its start in view when the canvas is smaller than the part', () => {
    const tiny = { x: 0, y: 0, w: 60, h: 30 };
    const box = { x: 10, y: 10, w: 20, h: 10 };
    const p = placeBeside(box, PART, tiny, 'top', AT);
    expect(p.x).toBe(8);
    expect(p.y).toBe(8);
  });
});

/* The hook over a real session. happy-dom lays nothing out, so every
   element is given an 800 by 600 box at the page's corner and the part a
   size of its own. */

const D = doc({
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0, w: 120, h: 60 },
    { id: 'b', label: 'B', x: 300, y: 0, w: 120, h: 60 },
    { id: 'far', label: 'Far', x: 3000, y: 0, w: 120, h: 60 },
  ],
  edges: [{ id: 'e', from: 'a', to: 'b' }],
});

const seen: { editor: EditorSession | null; renders: number } = {
  editor: null,
  renders: 0,
};

function Part(props: AnchorOptions) {
  const anchor = useAnchor(props);
  seen.editor = useEditorSession();
  seen.renders++;
  return <div ref={anchor.ref} data-testid='part' data-side={anchor.side} />;
}

beforeEach(() => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    right: 800,
    bottom: 600,
    width: 800,
    height: 600,
    toJSON: () => ({}),
  } as DOMRect);
  // happy-dom has no borders to measure.
  for (const name of ['clientLeft', 'clientTop'])
    if (!(name in Element.prototype))
      Object.defineProperty(Element.prototype, name, {
        configurable: true,
        get: () => 0,
      });
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(100);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(30);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  seen.editor = null;
  seen.renders = 0;
});

async function setup(options: AnchorOptions) {
  const store = createDiagramStore({ doc: D });
  const view = render(
    <EditorRoot store={store}>
      <Canvas />
      <Part {...options} />
    </EditorRoot>
  );
  await waitFor(() => expect(seen.editor?.getGeometry()).toBeTruthy());
  const part = view.getByTestId('part');
  const editor = seen.editor as EditorSession;
  return { store, view, part, editor };
}

/** The part's place, read back from its transform. */
function placeOf(el: HTMLElement): { x: number; y: number } {
  const m = /translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec(el.style.transform);
  return { x: Number(m?.[1]), y: Number(m?.[2]) };
}

/** Moves the view and waits for the frame that tells its listeners. */
async function view(
  editor: EditorSession,
  to: { x: number; y: number; zoom: number }
): Promise<void> {
  await act(async () => {
    editor.viewport.set(to);
    await new Promise(r => setTimeout(r, 40));
  });
}

/** Where a part of 100 by 30 goes `gap` above node `id`, centred, as the
 *  view now draws it (the canvas fills 800 by 600 at the page's corner). */
function above(editor: EditorSession, id: string, gap: number) {
  const b = editor.getGeometry()?.nodes.find(n => n.id === id);
  if (!b) throw new Error(`no ${id}`);
  const p = editor.viewport.toClient(b.x, b.y);
  const q = editor.viewport.toClient(b.x + b.w, b.y + b.h);
  return { x: Math.round((p.x + q.x) / 2 - 50), y: Math.round(p.y - gap - 30) };
}

describe('useAnchor', () => {
  it('places its element by the selection, and hides it with nothing selected', async () => {
    const { store, part, editor } = await setup({
      by: 'selection',
      gap: 12,
    });
    expect(part.style.visibility).toBe('hidden');
    expect(part.dataset.side).toBeUndefined();
    act(() => store.select(['b']));
    await waitFor(() => expect(part.dataset.side).toBe('top'));
    await view(editor, { x: 100, y: 200, zoom: 1 });
    expect(part.style.position).toBe('absolute');
    expect(part.style.visibility).toBe('');
    expect(placeOf(part)).toEqual(above(editor, 'b', 12));
    act(() => store.select([]));
    expect(part.style.visibility).toBe('hidden');
    expect(part.dataset.side).toBeUndefined();
  });

  it('follows the view without rendering, and flips when there is no room', async () => {
    const { store, part, editor } = await setup({
      by: 'selection',
      gap: 12,
    });
    act(() => store.select(['a']));
    await view(editor, { x: 100, y: 200, zoom: 1 });
    await waitFor(() => expect(part.dataset.side).toBe('top'));
    seen.renders = 0;
    for (let i = 0; i < 20; i++) {
      await view(editor, { x: 100 + i * 7, y: 200 + i, zoom: 1 + i / 40 });
      expect(placeOf(part)).toEqual(above(editor, 'a', 12));
    }
    expect(seen.renders).toBe(0);
    // Near the top of the canvas there is no room above: it goes below,
    // which renders once to say so.
    await view(editor, { x: 100, y: 10, zoom: 1 });
    const a = editor.getGeometry()?.nodes.find(n => n.id === 'a');
    const bottom = editor.viewport.toClient(0, (a?.y ?? 0) + (a?.h ?? 0)).y;
    expect(part.dataset.side).toBe('bottom');
    expect(placeOf(part).y).toBe(Math.round(bottom + 12));
    expect(seen.renders).toBe(1);
  });

  it('hides while the box is out of view, and comes back', async () => {
    const { part, editor } = await setup({ by: { id: 'far' } });
    await view(editor, { x: 0, y: 200, zoom: 1 });
    expect(part.style.visibility).toBe('hidden');
    await view(editor, { x: -2800, y: 200, zoom: 1 });
    expect(part.style.visibility).toBe('');
    await view(editor, { x: 0, y: 200, zoom: 1 });
    expect(part.style.visibility).toBe('hidden');
  });

  it('sits by a line by the box round its path', async () => {
    const { part, editor } = await setup({ by: { id: 'e' }, gap: 0 });
    await view(editor, { x: 0, y: 200, zoom: 1 });
    const e = editor.getGeometry()?.edges.find(x => x.id === 'e');
    const top = Math.min(...(e?.points ?? []).map(p => p.y));
    expect(part.style.visibility).toBe('');
    expect(placeOf(part).y).toBe(
      Math.round(editor.viewport.toClient(0, top).y - 30)
    );
  });

  it('with hideWhileEditing, steps aside while a node is dragged', async () => {
    const {
      store,
      view: page,
      part,
      editor,
    } = await setup({
      by: 'selection',
      hideWhileEditing: true,
    });
    act(() => store.select(['b']));
    await view(editor, { x: 0, y: 200, zoom: 1 });
    expect(part.style.visibility).toBe('');
    const svg = page.container.querySelector('svg') as SVGSVGElement;
    const at = editor.viewport.toClient(360, 30);
    act(() => {
      fireEvent.pointerDown(svg, {
        pointerId: 1,
        button: 0,
        clientX: at.x,
        clientY: at.y,
      });
      fireEvent.pointerMove(window, {
        pointerId: 1,
        clientX: at.x + 20,
        clientY: at.y + 20,
      });
      fireEvent.pointerMove(window, {
        pointerId: 1,
        clientX: at.x + 40,
        clientY: at.y + 40,
      });
    });
    expect(editor.getOverlay().dragging).toBe(true);
    expect(part.style.visibility).toBe('hidden');
    act(() => {
      fireEvent.pointerUp(window, {
        pointerId: 1,
        clientX: at.x + 40,
        clientY: at.y + 40,
      });
    });
    await waitFor(() => expect(editor.getOverlay().dragging).toBe(false));
    await waitFor(() => expect(part.style.visibility).toBe(''));
    // It is by the node where the node was dropped.
    expect(store.getState().version).toBeGreaterThan(0);
  });
});

/* The part the docs site's guide to floating parts shows, as it is there. */

// docs:start
function SelectionNote() {
  const { ids } = useSelection();
  const anchor = useAnchor({
    by: 'selection',
    side: 'top',
    gap: 32,
    hideWhileEditing: true,
  });
  return (
    <div ref={anchor.ref} className='selection-note'>
      {ids.length} selected
    </div>
  );
}
// docs:end

describe('the guide to floating parts', () => {
  it('shows the part this test runs', async () => {
    const own = repoFile('packages/react/src/hooks/use-anchor.test.tsx');
    const snippet = own
      .slice(own.indexOf('// docs:start\n') + 14, own.indexOf('// docs:end'))
      .trim();
    expect(snippet.length).toBeGreaterThan(100);
    expect(
      repoFile('site/content/docs/packages/react-edit/floating-parts.mdx')
    ).toContain(snippet);
  });

  it('places the part above the selection', async () => {
    const store = createDiagramStore({ doc: D });
    const view = render(
      <EditorRoot store={store}>
        <div style={{ position: 'relative' }}>
          <Canvas />
          <SelectionNote />
        </div>
      </EditorRoot>
    );
    const note = view.container.querySelector('.selection-note') as HTMLElement;
    expect(note.style.visibility).toBe('hidden');
    act(() => store.select(['a']));
    await waitFor(() => expect(note.style.visibility).toBe(''));
    expect(note.textContent).toBe('1 selected');
    expect(note.style.transform).toMatch(/^translate\(/);
  });
});
