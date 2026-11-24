// @vitest-environment happy-dom
import type { DiagramDoc, Point } from '@drawsmith/core';
import { createDiagramStore } from '@drawsmith/core/edit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_LABELS, mergeLabels } from '../labels';
import { createEditor, type EditorSession } from './session';

// What the session tells its listeners and its getters say: the node being
// placed, the selection said again in new words, and the theme its
// element is drawn in. happy-dom lays nothing out, so the canvas is given
// a size by hand, and animation frames are run by the tests.

const DOC: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0 },
    { id: 'b', label: 'B', x: 240, y: 0 },
  ],
  edges: [],
};

let frames: Map<number, FrameRequestCallback>;
let host: HTMLDivElement;
let svg: SVGSVGElement;
let editors: EditorSession[];

function runFrames(): void {
  for (let i = 0; i < 100 && frames.size > 0; i++) {
    const batch = [...frames.values()];
    frames.clear();
    for (const fn of batch) fn(performance.now());
  }
}

beforeEach(() => {
  frames = new Map();
  let next = 1;
  editors = [];
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(fn => {
    const id = next++;
    frames.set(id, fn);
    return id;
  });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => {
    frames.delete(id);
  });
  host = document.createElement('div');
  svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  host.append(svg);
  document.body.append(host);
  svg.getBoundingClientRect = () =>
    ({
      left: 0,
      top: 0,
      x: 0,
      y: 0,
      width: 1000,
      height: 800,
      right: 1000,
      bottom: 800,
    }) as DOMRect;
  Object.defineProperty(svg, 'clientWidth', { value: 1000 });
  Object.defineProperty(svg, 'clientHeight', { value: 800 });
});

afterEach(() => {
  for (const e of editors) e.destroy();
  host.remove();
  document.documentElement.classList.remove('dark', 'light');
  vi.restoreAllMocks();
});

async function open() {
  const store = createDiagramStore({ doc: DOC });
  const editor = createEditor(svg, { store, worker: false });
  editors.push(editor);
  await vi.waitFor(() => expect(editor.getStatus()).toBe('ok'));
  runFrames();
  return { store, editor };
}

function pointer(target: EventTarget, type: string, at: Point): void {
  target.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      clientX: at.x,
      clientY: at.y,
      pointerId: 1,
      pointerType: 'mouse',
      button: 0,
      altKey: true,
    })
  );
}

describe('the node being placed', () => {
  it('is told to listeners as soon as a drag in is let go, with nothing shown', async () => {
    const { editor } = await open();
    const spec = { shape: 'diamond', label: 'Choose' } as const;
    // What a listener reads each time it is told, as React reads it.
    let read: unknown = editor.place.get();
    const off = editor.subscribe(() => {
      read = editor.place.get();
    });
    const down = new PointerEvent('pointerdown', { pointerId: 1 });
    editor.place.begin(spec, down);
    const over = editor.viewport.toClient(100, 300);
    pointer(window, 'pointermove', over);
    expect(read).toBe(spec);
    // Out again, so the ghost goes, and then let go of by a key.
    pointer(window, 'pointermove', { x: 2000, y: 2000 });
    expect(editor.getOverlay().ghost).toBeNull();
    editor.place.cancel();
    expect(editor.place.get()).toBeNull();
    expect(read).toBeNull();
    off();
  });
});

describe('the selection in words', () => {
  it('is said again in the new words when they change', async () => {
    const { store, editor } = await open();
    expect(editor.getAnnouncement()).toBe('');
    // Nothing said yet: nothing to say again.
    editor.setLabels(mergeLabels({ selection: () => 'nothing yet' }));
    expect(editor.getAnnouncement()).toBe('');
    store.select(['a']);
    expect(editor.getAnnouncement()).toBe('nothing yet');
    let told = 0;
    const off = editor.subscribe(() => told++);
    editor.setLabels(
      mergeLabels({ selection: c => `${c.nodes} عقدة محددة` }, DEFAULT_LABELS)
    );
    expect(editor.getAnnouncement()).toBe('1 عقدة محددة');
    expect(told).toBe(1);
    off();
  });
});

describe('the theme the canvas draws with', () => {
  it('is the nearest data-drawsmith-mode or data-theme, else the page class, else light', async () => {
    const { editor } = await open();
    expect(editor.getColorMode()).toBe('light');
    document.documentElement.classList.add('dark');
    expect(editor.getColorMode()).toBe('dark');
    host.setAttribute('data-theme', 'light');
    expect(editor.getColorMode()).toBe('light');
    host.setAttribute('data-theme', 'dark');
    document.documentElement.classList.replace('dark', 'light');
    expect(editor.getColorMode()).toBe('dark');
    // The mode the engine writes on its own roots is read the same way.
    host.removeAttribute('data-theme');
    host.setAttribute('data-drawsmith-mode', 'dark');
    expect(editor.getColorMode()).toBe('dark');
  });
});
