// @vitest-environment happy-dom
import type { DiagramDoc, Point } from '@drawsmith/core';
import { createDiagramStore, type DiagramStore } from '@drawsmith/core/edit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_FEEL } from '../feel';
import { createEditor, type EditorSession } from '../session';

// Dropping things into and out of frames, collapsed frames, what a drag
// draws on top, and locks, through real pointer and key events on a
// session. happy-dom lays nothing out, so the canvas is given a size by
// hand, and animation frames are run by the tests.

/* Two frames: f1 holds c and d, f2 (with bounds of its own, large enough
   to take f1) holds e; a and b are loose. */
const DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  groups: [
    { id: 'f1', label: 'One' },
    { id: 'f2', label: 'Two', x: 700, y: 300, w: 700, h: 500 },
  ],
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0 },
    { id: 'b', label: 'B', x: 300, y: 0 },
    { id: 'c', label: 'C', x: 0, y: 300, group: 'f1' },
    { id: 'd', label: 'D', x: 200, y: 300, group: 'f1' },
    { id: 'e', label: 'E', x: 760, y: 360, group: 'f2' },
  ],
  edges: [
    { id: 'ac', from: 'a', to: 'c' },
    { id: 'be', from: 'b', to: 'e' },
  ],
};

let frames: Map<number, FrameRequestCallback>;
let nextFrame: number;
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
  nextFrame = 1;
  editors = [];
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(fn => {
    const id = nextFrame++;
    frames.set(id, fn);
    return id;
  });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => {
    frames.delete(id);
  });
  svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  document.body.append(svg);
  svg.getBoundingClientRect = () =>
    ({ left: 0, top: 0, x: 0, y: 0, width: 1000, height: 800 }) as DOMRect;
  Object.defineProperty(svg, 'clientWidth', { value: 1000 });
  Object.defineProperty(svg, 'clientHeight', { value: 800 });
  Object.defineProperty(svg, 'clientLeft', { value: 0 });
  Object.defineProperty(svg, 'clientTop', { value: 0 });
});

afterEach(() => {
  for (const e of editors) e.destroy();
  svg.remove();
  vi.restoreAllMocks();
});

async function open(doc: DiagramDoc = DOC): Promise<{
  store: DiagramStore;
  editor: EditorSession;
}> {
  const store = createDiagramStore({ doc });
  const editor = createEditor(svg, { store, worker: false });
  editors.push(editor);
  await vi.waitFor(() => expect(editor.getStatus()).toBe('ok'));
  runFrames();
  return { store, editor };
}

function screen(editor: EditorSession, p: Point): Point {
  return editor.viewport.toClient(p.x, p.y);
}

function pointer(
  target: EventTarget,
  type: string,
  at: Point,
  init: PointerEventInit = {}
): void {
  target.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      clientX: at.x,
      clientY: at.y,
      pointerId: 1,
      pointerType: 'mouse',
      button: 0,
      ...init,
    })
  );
}

interface DragOptions {
  steps?: number;
  release?: boolean;
  mod?: boolean;
  each?: (step: number) => void;
}

/** A press at `from` in canvas units, moved in `steps` frames to `to`,
 *  and let go unless `release` is false; with `mod`, Ctrl is held, so
 *  nothing snaps and nothing changes frame. */
function drag(
  editor: EditorSession,
  from: Point,
  to: Point,
  { steps = 6, release = true, mod = false, each }: DragOptions = {}
): void {
  const init = { ctrlKey: mod };
  pointer(svg, 'pointerdown', screen(editor, from), init);
  for (let i = 1; i <= steps; i++) {
    const p = {
      x: from.x + ((to.x - from.x) * i) / steps,
      y: from.y + ((to.y - from.y) * i) / steps,
    };
    pointer(window, 'pointermove', screen(editor, p), init);
    runFrames();
    each?.(i);
  }
  if (release) pointer(window, 'pointerup', screen(editor, to), init);
}

function key(target: EventTarget, k: string, init: KeyboardEventInit = {}) {
  target.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: k,
      bubbles: true,
      cancelable: true,
      ...init,
    })
  );
}

function center(editor: EditorSession, id: string): Point {
  const b = editor.getGeometry()?.nodes.find(n => n.id === id);
  if (!b) throw new Error(`no box for ${id}`);
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
}

function frameBox(editor: EditorSession, id: string) {
  const b = editor.getGeometry()?.groups.find(g => g.id === id);
  if (!b) throw new Error(`no frame ${id}`);
  return b;
}

const node = (store: DiagramStore, id: string) =>
  store.getState().doc.nodes.find(n => n.id === id);
const group = (store: DiagramStore, id: string) =>
  store.getState().doc.groups?.find(g => g.id === id);

/** Waits for the picture drawn again from the document after a drop. */
async function redrawn(
  editor: EditorSession,
  test: () => boolean
): Promise<void> {
  await vi.waitFor(() => expect(test()).toBe(true));
  runFrames();
  expect(editor.getStatus()).toBe('ok');
}

describe('dropping into and out of frames', () => {
  it('takes a node out of its frame onto open canvas, as one undo step', async () => {
    const { store, editor } = await open();
    const before = JSON.stringify(store.getState().doc);
    const c = center(editor, 'c');
    drag(editor, c, { x: c.x, y: c.y + 300 });
    expect(node(store, 'c')?.group).toBeUndefined();
    await redrawn(editor, () => frameBox(editor, 'f1').x >= 180);
    // The frame now fits only d.
    const d = editor.getGeometry()?.nodes.find(n => n.id === 'd');
    expect(frameBox(editor, 'f1').x).toBe((d?.x ?? 0) - 16);
    expect(store.undo()).toBe(true);
    expect(JSON.stringify(store.getState().doc)).toBe(before);
    expect(store.getState().canUndo).toBe(false);
  });

  it('keeps a node in its frame after a small move inside it', async () => {
    const { store, editor } = await open();
    const c = center(editor, 'c');
    drag(editor, c, { x: c.x + 20, y: c.y + 15 });
    expect(node(store, 'c')).toMatchObject({ x: 20, y: 315, group: 'f1' });
  });

  it('stops growing a frame once the node has clearly left it', async () => {
    const { editor } = await open();
    const f1 = frameBox(editor, 'f1');
    const c = center(editor, 'c');
    // How far down the node's centre is from the frame's bottom.
    const edge = f1.y + f1.h - c.y;
    const far = { x: c.x, y: c.y + edge + DEFAULT_FEEL.move.leave + 200 };
    drag(editor, c, far, { steps: 2, release: false });
    // Far away, its frame went back to fitting d alone.
    expect(frameBox(editor, 'f1').h).toBe(f1.h);
    key(window, 'Escape');
    pointer(window, 'pointerup', screen(editor, far));
    // A few units past the bottom, the frame still grows with it.
    const near = { x: c.x, y: c.y + edge + 4 };
    drag(editor, c, near, { release: false });
    expect(frameBox(editor, 'f1').h).toBeGreaterThan(f1.h);
    key(window, 'Escape');
    pointer(window, 'pointerup', screen(editor, near));
  });

  it('drops a loose node into the frame under the pointer, outlined while over it', async () => {
    const { store, editor } = await open();
    const a = center(editor, 'a');
    const inside = { x: 1100, y: 650 };
    const seen: (string | undefined)[] = [];
    drag(editor, a, inside, {
      each: () => {
        const drop = editor.getOverlay().drop;
        seen.push(drop?.id);
      },
    });
    expect(seen.at(-1)).toBe('f2');
    expect(seen[0]).toBeUndefined();
    expect(node(store, 'a')?.group).toBe('f2');
    expect(editor.getOverlay().drop).toBeNull();
  });

  it('moves a node from one frame to another, and Escape puts it all back', async () => {
    const { store, editor } = await open();
    const before = JSON.stringify(store.getState().doc);
    const geometry = JSON.stringify(editor.getGeometry());
    const c = center(editor, 'c');
    drag(editor, c, { x: 1100, y: 650 }, { release: false });
    expect(editor.getOverlay().drop?.id).toBe('f2');
    key(window, 'Escape');
    pointer(window, 'pointerup', screen(editor, { x: 1100, y: 650 }));
    expect(JSON.stringify(store.getState().doc)).toBe(before);
    expect(JSON.stringify(editor.getGeometry())).toBe(geometry);
    expect(editor.getOverlay().drop).toBeNull();

    drag(editor, c, { x: 1100, y: 650 });
    expect(node(store, 'c')?.group).toBe('f2');
    expect(store.undo()).toBe(true);
    expect(JSON.stringify(store.getState().doc)).toBe(before);
  });

  it('keeps membership while Cmd or Ctrl is held', async () => {
    const { store, editor } = await open();
    const a = center(editor, 'a');
    let outlined = false;
    drag(
      editor,
      a,
      { x: 1100, y: 650 },
      {
        mod: true,
        each: () => {
          if (editor.getOverlay().drop) outlined = true;
        },
      }
    );
    expect(outlined).toBe(false);
    expect(node(store, 'a')?.group).toBeUndefined();
    const c = center(editor, 'c');
    drag(editor, c, { x: c.x, y: c.y + 400 }, { mod: true });
    expect(node(store, 'c')?.group).toBe('f1');
  });

  it('nests a frame dropped into another, and never into itself', async () => {
    const { store, editor } = await open();
    const f1 = frameBox(editor, 'f1');
    const title = { x: f1.x + 12, y: f1.y + 8 };
    pointer(svg, 'pointerdown', screen(editor, title));
    pointer(window, 'pointerup', screen(editor, title));
    expect(store.getState().selection).toEqual(['f1']);
    // A small move over itself changes nothing.
    drag(editor, title, { x: title.x + 30, y: title.y + 10 });
    expect(group(store, 'f1')?.group).toBeUndefined();
    const t2 = { x: title.x + 30, y: title.y + 10 };
    drag(editor, t2, { x: 900, y: 420 });
    expect(group(store, 'f1')?.group).toBe('f2');
    // Its members stay its own.
    expect(node(store, 'c')?.group).toBe('f1');
  });

  it('keeps an emptied frame on the canvas with a box of its own', async () => {
    const { store, editor } = await open();
    const f2 = frameBox(editor, 'f2');
    const e = center(editor, 'e');
    // f2 has bounds: emptying it changes nothing about them.
    drag(editor, e, { x: e.x - 600, y: e.y + 500 });
    expect(node(store, 'e')?.group).toBeUndefined();
    expect(group(store, 'f2')).toMatchObject({
      x: f2.x,
      y: f2.y,
      w: f2.w,
      h: f2.h,
    });
    // f1 has none: once both members have gone it keeps a least size
    // where it was, in the same undo step as the move.
    const was = frameBox(editor, 'f1');
    store.select(['c', 'd']);
    const c = center(editor, 'c');
    drag(editor, c, { x: c.x, y: c.y + 500 });
    expect(group(store, 'f1')).toMatchObject({ x: was.x, y: was.y, h: 100 });
    expect(group(store, 'f1')?.w).toBeGreaterThanOrEqual(160);
    await redrawn(
      editor,
      () =>
        editor.getGeometry()?.groups.some(g => g.id === 'f1' && g.h === 100) ===
        true
    );
    expect(store.undo()).toBe(true);
    expect(group(store, 'f1')).toEqual({ id: 'f1', label: 'One' });
  });
});

describe('what a drag draws on top', () => {
  it('draws the moving node last, and back in place on release', async () => {
    const { editor } = await open();
    const order = () =>
      (editor.getScene()?.items ?? [])
        .filter(i => i.part === 'node')
        .map(i => i.id);
    expect(order()).toEqual(['a', 'b', 'c', 'd', 'e']);
    const a = center(editor, 'a');
    drag(editor, a, { x: a.x + 30, y: a.y + 30 }, { release: false });
    expect(order()).toEqual(['b', 'c', 'd', 'e', 'a']);
    pointer(window, 'pointerup', screen(editor, { x: a.x + 30, y: a.y + 30 }));
    expect(order()).toEqual(['a', 'b', 'c', 'd', 'e']);
    drag(editor, a, { x: a.x + 30, y: a.y + 30 }, { release: false });
    key(window, 'Escape');
    expect(order()).toEqual(['a', 'b', 'c', 'd', 'e']);
  });
});

describe('collapsed frames', () => {
  const FOLDED: DiagramDoc = {
    ...DOC,
    groups: [
      { id: 'f1', label: 'One', collapsed: true },
      ...(DOC.groups ?? []).slice(1),
    ],
  };

  it('moves as one box and opens on a double click with members in place', async () => {
    const { store, editor } = await open(FOLDED);
    const box = frameBox(editor, 'f1');
    const items = editor.getScene()?.items ?? [];
    expect(items.some(i => i.part === 'collapsed' && i.id === 'f1')).toBe(true);
    expect(items.some(i => i.part === 'node' && i.id === 'c')).toBe(false);
    // The edge to c ends on the box.
    const end = editor
      .getGeometry()
      ?.edges.find(e => e.id === 'ac')
      ?.points.at(-1);
    expect(end?.y).toBeCloseTo(box.y, 1);
    const at = { x: box.x + box.w / 2, y: box.y + box.h / 2 };
    pointer(svg, 'pointerdown', screen(editor, at));
    pointer(window, 'pointerup', screen(editor, at));
    expect(store.getState().selection).toEqual(['f1']);
    drag(editor, at, { x: at.x + 50, y: at.y + 40 }, { mod: true });
    expect(node(store, 'c')).toMatchObject({ x: 50, y: 340 });
    expect(node(store, 'd')).toMatchObject({ x: 250, y: 340 });
    const moved = frameBox(editor, 'f1');
    expect(moved.x).toBe(box.x + 50);
    svg.dispatchEvent(
      new MouseEvent('dblclick', {
        bubbles: true,
        clientX: screen(editor, { x: moved.x + 10, y: moved.y + 10 }).x,
        clientY: screen(editor, { x: moved.x + 10, y: moved.y + 10 }).y,
        button: 0,
      })
    );
    expect(group(store, 'f1')?.collapsed).toBeUndefined();
    await redrawn(editor, () =>
      (editor.getScene()?.items ?? []).some(
        i => i.part === 'node' && i.id === 'c'
      )
    );
  });
});

describe('locks and paint order by key', () => {
  it('locks and unlocks the selection with Ctrl+Shift+L', async () => {
    const { store, editor } = await open();
    store.select(['a']);
    key(svg, 'L', { ctrlKey: true, shiftKey: true });
    expect(node(store, 'a')?.locked).toBe(true);
    // Still selectable by a click, and not moved or deleted by hand.
    store.clearSelection();
    const a = center(editor, 'a');
    pointer(svg, 'pointerdown', screen(editor, a));
    pointer(window, 'pointerup', screen(editor, a));
    expect(store.getState().selection).toEqual(['a']);
    drag(editor, a, { x: a.x + 60, y: a.y + 60 });
    expect(node(store, 'a')).toMatchObject({ x: 0, y: 0 });
    store.select(['a']);
    key(svg, 'Delete');
    expect(node(store, 'a')).toBeDefined();
    key(svg, 'L', { ctrlKey: true, shiftKey: true });
    expect(node(store, 'a')?.locked).toBeUndefined();
  });

  it('frames the selection with Ctrl+Alt+G, titled and selected', async () => {
    const { store } = await open();
    store.select(['a', 'b']);
    key(svg, 'g', { ctrlKey: true, altKey: true, code: 'KeyG' });
    const made = store.getState().doc.groups?.at(-1);
    expect(made).toMatchObject({ label: 'Frame' });
    expect(made?.frame).toBeUndefined();
    expect(store.getState().selection).toEqual([made?.id]);
    expect(node(store, 'a')?.group).toBe(made?.id);
  });

  it('steps the selection forward past what it overlaps, and back', async () => {
    // b laid over a, so a step forward has something to pass.
    const { store } = await open({
      ...DOC,
      nodes: DOC.nodes.map(n => (n.id === 'b' ? { ...n, x: 40 } : n)),
    });
    store.select(['a']);
    key(svg, ']', { ctrlKey: true, code: 'BracketRight' } as KeyboardEventInit);
    expect(store.getState().doc.nodes.map(n => n.id)).toEqual([
      'b',
      'a',
      'c',
      'd',
      'e',
    ]);
    key(svg, '[', { ctrlKey: true, code: 'BracketLeft' } as KeyboardEventInit);
    expect(store.getState().doc.nodes[0]?.id).toBe('a');
  });

  it('one more step back sends the rearmost behind the lines, and says so once', async () => {
    const { store, editor } = await open();
    store.select(['a']);
    const back = () =>
      key(svg, '[', {
        ctrlKey: true,
        code: 'BracketLeft',
      } as KeyboardEventInit);
    back();
    expect(node(store, 'a')?.backdrop).toBe(true);
    expect(editor.getAnnouncement()).toBe('Sent A behind the lines');
    expect(store.getState().history.undo[0]?.name.value).toBe(true);
    // A held key does not repeat it: the rearmost backdrop stays.
    key(svg, '[', {
      ctrlKey: true,
      code: 'BracketLeft',
      repeat: true,
    } as KeyboardEventInit);
    expect(store.getState().history.undo.length).toBe(1);
    key(svg, ']', { ctrlKey: true, code: 'BracketRight' } as KeyboardEventInit);
    expect(node(store, 'a')?.backdrop).toBeUndefined();
    expect(editor.getAnnouncement()).toBe('Brought A in front of the lines');
  });
});

describe('backdrops', () => {
  /* DOC with a backdrop `sheet` loose, far below, and a backdrop `pad` in
     f1, beside its members. */
  const WITH: DiagramDoc = {
    ...DOC,
    nodes: [
      { id: 'sheet', x: 53, y: 900, w: 400, h: 300, backdrop: true },
      ...DOC.nodes,
      { id: 'pad', x: 0, y: 420, w: 200, h: 100, backdrop: true, group: 'f1' },
    ],
  };

  it('a backdrop dragged onto a frame does not go in, and one dragged out stays in', async () => {
    const { store, editor } = await open(WITH);
    const s = center(editor, 'sheet');
    const e = center(editor, 'e');
    drag(editor, s, { x: e.x, y: e.y + 100 });
    expect(node(store, 'sheet')?.group).toBeUndefined();
    expect(node(store, 'sheet')?.x).not.toBe(53);
    await redrawn(editor, () => true);
    const p = center(editor, 'pad');
    drag(editor, p, { x: p.x + 1200, y: p.y + 600 });
    expect(node(store, 'pad')?.group).toBe('f1');
    // Its frame grows after it.
    await redrawn(editor, () => frameBox(editor, 'f1').w > 1000);
  });

  it('a node dropped on a backdrop joins nothing', async () => {
    const { store, editor } = await open(WITH);
    const a = center(editor, 'a');
    const s = center(editor, 'sheet');
    drag(editor, a, s);
    expect(node(store, 'a')?.group).toBeUndefined();
  });

  it('a dragged backdrop is drawn above other backdrops only', async () => {
    const { editor } = await open(WITH);
    const s = center(editor, 'sheet');
    drag(editor, s, { x: s.x + 30, y: s.y }, { release: false });
    const parts = (editor.getScene()?.items ?? [])
      .filter(i => i.id !== undefined)
      .map(i => `${i.part}:${i.id}`);
    const sheet = parts.indexOf('node:sheet');
    expect(sheet).toBeGreaterThan(parts.indexOf('node:pad'));
    expect(sheet).toBeLessThan(parts.indexOf('edge:ac'));
    pointer(window, 'pointerup', screen(editor, { x: s.x + 30, y: s.y }));
  });

  it('nothing snaps to a backdrop, and a backdrop snaps to the rest', async () => {
    /** Where b lands, dragged to three units right of the sheet's left. */
    const landing = async (doc: DiagramDoc): Promise<number | undefined> => {
      const { store, editor } = await open(doc);
      const b = center(editor, 'b');
      const bx = node(store, 'b')?.x ?? 0;
      pointer(svg, 'pointerdown', screen(editor, b));
      const to = { x: b.x - (bx - 53) + 3, y: b.y + 5 };
      for (const step of [0.5, 1]) {
        pointer(
          window,
          'pointermove',
          screen(editor, {
            x: b.x + (to.x - b.x) * step,
            y: b.y + (to.y - b.y) * step,
          })
        );
        runFrames();
      }
      pointer(window, 'pointerup', screen(editor, to));
      return node(store, 'b')?.x;
    };
    const plain: DiagramDoc = {
      ...WITH,
      nodes: WITH.nodes.map(n => ({ ...n, backdrop: false })),
    };
    expect(await landing(plain)).toBe(53);
    expect(await landing(WITH)).not.toBe(53);
    const { store, editor } = await open(WITH);
    // The sheet, moved to three units from a's left side, snaps to it.
    const s = center(editor, 'sheet');
    pointer(svg, 'pointerdown', screen(editor, s));
    for (const step of [0.5, 1]) {
      pointer(
        window,
        'pointermove',
        screen(editor, { x: s.x - 50 * step, y: s.y + 10 * step })
      );
      runFrames();
    }
    pointer(window, 'pointerup', screen(editor, { x: s.x - 50, y: s.y + 10 }));
    expect(node(store, 'sheet')?.x).toBe(0);
  });
});

describe("a frame's body", () => {
  /** A point of f2's body where no member is. */
  const BODY = { x: 1200, y: 650 };

  it('moves a selected frame with what it holds, as one undo step', async () => {
    const { store, editor } = await open();
    store.select(['f2']);
    const was = frameBox(editor, 'f2');
    drag(editor, BODY, { x: BODY.x + 40, y: BODY.y + 20 }, { mod: true });
    expect(group(store, 'f2')).toMatchObject({ x: was.x + 40, y: was.y + 20 });
    expect(node(store, 'e')).toMatchObject({ x: 800, y: 380, group: 'f2' });
    expect(editor.getOverlay().marquee).toBeNull();
    expect(store.getState().selection).toEqual(['f2']);
    expect(store.undo()).toBe(true);
    expect(group(store, 'f2')).toMatchObject({ x: 700, y: 300 });
    expect(node(store, 'e')).toMatchObject({ x: 760, y: 360 });
  });

  it('moves a selected frame fitted round its members the same way', async () => {
    const { store, editor } = await open();
    store.select(['f1']);
    const f1 = frameBox(editor, 'f1');
    const c = editor.getGeometry()?.nodes.find(n => n.id === 'c');
    // Between c and d, where the frame shows through.
    const gap = { x: ((c?.x ?? 0) + (c?.w ?? 0) + 200) / 2, y: 320 };
    drag(editor, gap, { x: gap.x + 30, y: gap.y + 50 }, { mod: true });
    expect(node(store, 'c')).toMatchObject({ x: 30, y: 350 });
    expect(node(store, 'd')).toMatchObject({ x: 230, y: 350 });
    await redrawn(editor, () => frameBox(editor, 'f1').x === f1.x + 30);
  });

  it('draws the selection rectangle from a frame that is not selected', async () => {
    const { store, editor } = await open();
    drag(editor, BODY, { x: BODY.x + 40, y: BODY.y + 20 }, { release: false });
    expect(editor.getOverlay().marquee).not.toBeNull();
    pointer(
      window,
      'pointerup',
      screen(editor, { x: BODY.x + 40, y: BODY.y + 20 })
    );
    expect(group(store, 'f2')).toMatchObject({ x: 700, y: 300 });
    expect(store.getState().canUndo).toBe(false);
    // A click there selects the frame, and a click again keeps it.
    pointer(svg, 'pointerdown', screen(editor, BODY));
    pointer(window, 'pointerup', screen(editor, BODY));
    expect(store.getState().selection).toEqual(['f2']);
    pointer(svg, 'pointerdown', screen(editor, BODY));
    pointer(window, 'pointerup', screen(editor, BODY));
    expect(store.getState().selection).toEqual(['f2']);
    expect(store.getState().canUndo).toBe(false);
  });

  it('moves the whole selection when the frame is one of several', async () => {
    const { store, editor } = await open();
    store.select(['a', 'f2']);
    drag(editor, BODY, { x: BODY.x + 40, y: BODY.y }, { mod: true });
    expect(node(store, 'a')).toMatchObject({ x: 40, y: 0 });
    expect(group(store, 'f2')).toMatchObject({ x: 740, y: 300 });
    // A click on the body then picks the frame out.
    const at = { x: BODY.x + 40, y: BODY.y };
    pointer(svg, 'pointerdown', screen(editor, at));
    pointer(window, 'pointerup', screen(editor, at));
    expect(store.getState().selection).toEqual(['f2']);
  });

  it('leaves a locked frame to the selection rectangle', async () => {
    const { store, editor } = await open({
      ...DOC,
      groups: DOC.groups?.map(g =>
        g.id === 'f2' ? { ...g, locked: true } : g
      ),
    });
    store.select(['f2']);
    drag(editor, BODY, { x: BODY.x + 40, y: BODY.y + 20 }, { release: false });
    expect(editor.getOverlay().marquee).not.toBeNull();
    pointer(
      window,
      'pointerup',
      screen(editor, { x: BODY.x + 40, y: BODY.y + 20 })
    );
    expect(group(store, 'f2')).toMatchObject({ x: 700, y: 300 });
  });

  it('moves a selected frame under a finger, and pans from one that is not', async () => {
    const { store, editor } = await open();
    const finger = { pointerType: 'touch' };
    const to = { x: BODY.x + 60, y: BODY.y + 40 };
    const view = editor.viewport.get();
    pointer(svg, 'pointerdown', screen(editor, BODY), finger);
    pointer(window, 'pointermove', screen(editor, to), finger);
    runFrames();
    pointer(window, 'pointerup', screen(editor, to), finger);
    expect(group(store, 'f2')).toMatchObject({ x: 700, y: 300 });
    expect(editor.viewport.get()).not.toEqual(view);
    editor.viewport.set(view);
    store.select(['f2']);
    pointer(svg, 'pointerdown', screen(editor, BODY), finger);
    for (const step of [0.5, 1]) {
      pointer(
        window,
        'pointermove',
        screen(editor, {
          x: BODY.x + 60 * step,
          y: BODY.y + 40 * step,
        }),
        { ...finger, ctrlKey: true }
      );
      runFrames();
    }
    pointer(window, 'pointerup', screen(editor, to), finger);
    expect(group(store, 'f2')).toMatchObject({ x: 760, y: 340 });
    expect(node(store, 'e')).toMatchObject({ x: 820, y: 400 });
    expect(editor.viewport.get()).toEqual(view);
  });
});
