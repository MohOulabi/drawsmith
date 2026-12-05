// @vitest-environment happy-dom
import { BUILTIN_SHAPES, type DiagramDoc, type Point } from '@drawsmith/core';
import { createDiagramStore, type DiagramStore } from '@drawsmith/core/edit';
import type { TextBlock } from '@drawsmith/core/svg';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createKeymap, DEFAULT_BINDINGS } from '../../keys';
import { typesCharacter } from '../../keys/chord';
import type { FieldEvent, TextField } from '../field';
import { createEditor, type EditorSession } from '../session';
import {
  fieldAt,
  fieldKey,
  fieldName,
  findRun,
  MIN_FIELD_FONT,
  midpointOf,
  sideOf,
} from './text';

// happy-dom lays nothing out, so the canvas is given a size by hand, and
// animation frames are run by the tests.

const DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  groups: [
    { id: 'g', label: 'Group' },
    { id: 'u', frame: false },
  ],
  nodes: [
    { id: 'a', label: 'Orders', x: 0, y: 0 },
    { id: 'b', label: 'B', x: 300, y: 0 },
    { id: 'c', label: 'C', x: 0, y: 200, group: 'g' },
    { id: 'd', label: 'D', x: 300, y: 200, group: 'g' },
    { id: 'lock', label: 'Locked', x: 600, y: 0, locked: true },
    { id: 'fixed', label: 'Fixed', x: 600, y: 200, w: 100, h: 50 },
    { id: 'm', label: 'Member', x: 900, y: 0, group: 'u' },
  ],
  edges: [
    { id: 'ab', from: 'a', to: 'b', label: 'calls' },
    { id: 'ac', from: 'a', to: 'c' },
    { id: 'cd', from: 'c', to: 'd' },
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
    ({ left: 0, top: 0, x: 0, y: 0, width: 1200, height: 800 }) as DOMRect;
  Object.defineProperty(svg, 'clientWidth', { value: 1200 });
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

function center(editor: EditorSession, id: string): Point {
  const b = editor.getGeometry()?.nodes.find(n => n.id === id);
  if (!b) throw new Error(`no box for ${id}`);
  const p = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  return editor.viewport.toClient(p.x, p.y);
}

function dblclick(at: Point): void {
  svg.dispatchEvent(
    new MouseEvent('dblclick', {
      bubbles: true,
      cancelable: true,
      clientX: at.x,
      clientY: at.y,
      button: 0,
    })
  );
}

function keyDown(k: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const e = new KeyboardEvent('keydown', {
    key: k,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  svg.dispatchEvent(e);
  return e;
}

const field = (editor: EditorSession): TextField | null =>
  editor.getOverlay().field;
const input = (value: string): FieldEvent => ({ type: 'input', value });
const press = (key: string, more: Partial<FieldEvent> = {}): FieldEvent =>
  ({
    type: 'key',
    key,
    shift: false,
    alt: false,
    mod: false,
    composing: false,
    ...more,
  }) as FieldEvent;

function nodeOf(store: DiagramStore, id: string) {
  return store.getState().doc.nodes.find(n => n.id === id);
}

/** Every text line the scene draws for an element's part. */
function drawnText(editor: EditorSession, id: string, part: string): string[] {
  const item = editor
    .getScene()
    ?.items.find(it => it.id === id && it.part === part);
  return (item?.elements ?? []).flatMap(e =>
    e.type === 'text' ? [e.text] : []
  );
}

describe('the rules', () => {
  it('reads printable keys and leaves everything else', () => {
    const k = (key: string, more: Partial<KeyboardEvent> = {}) =>
      typesCharacter({
        key,
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        isComposing: false,
        keyCode: 0,
        ...more,
      } as KeyboardEvent);
    expect(k('a')).toBe(true);
    expect(k('A')).toBe(true);
    expect(k('ب')).toBe(true);
    expect(k('😀')).toBe(true);
    expect(k(' ')).toBe(false);
    expect(k('Enter')).toBe(false);
    expect(k('Dead')).toBe(false);
    expect(k('ArrowLeft')).toBe(false);
    expect(k('a', { ctrlKey: true })).toBe(false);
    expect(k('a', { metaKey: true })).toBe(false);
    expect(k('å', { altKey: true })).toBe(false);
    expect(k('a', { isComposing: true })).toBe(false);
    expect(k('Process', { keyCode: 229 })).toBe(false);
  });

  it('commits on Enter and Tab, cancels on Escape, and leaves Enter to an input method', () => {
    const key = (k: string, more = {}) =>
      fieldKey(press(k, more) as Extract<FieldEvent, { type: 'key' }>);
    expect(key('Enter')).toBe('commit');
    expect(key('Enter', { mod: true })).toBe('newline');
    expect(key('Tab')).toBe('commit');
    expect(key('Tab', { shift: true })).toBe('commit');
    expect(key('Escape')).toBe('cancel');
    expect(key('Enter', { shift: true })).toBe('pass');
    expect(key('Enter', { alt: true })).toBe('newline');
    expect(key('Enter', { composing: true })).toBe('pass');
    expect(key('Escape', { composing: true })).toBe('pass');
    expect(key('a')).toBe('pass');
    expect(key('Delete')).toBe('pass');
  });

  it('turns text anchors into sides, right to left too', () => {
    expect(sideOf('middle', false)).toBe('center');
    expect(sideOf('middle', true)).toBe('center');
    expect(sideOf('start', false)).toBe('left');
    expect(sideOf('end', false)).toBe('right');
    expect(sideOf('start', true)).toBe('right');
    expect(sideOf('end', true)).toBe('left');
  });

  it('finds the drawn lines of a block among other text', () => {
    const block = {
      lines: ['', 'Orders', 'service'],
      font: { size: 15, weight: 500 },
    } as TextBlock;
    const t = (text: string, fontSize = 15) => ({
      type: 'text' as const,
      x: 0,
      y: 0,
      fill: '',
      fontSize,
      textAnchor: 'middle' as const,
      text,
    });
    const elements = [
      { type: 'path' as const, d: '', fill: '', stroke: '' },
      t('Orders', 11),
      t('Orders'),
      t('service'),
    ];
    expect(findRun(elements, block)).toEqual({ at: 2, count: 2, line: 1 });
    expect(findRun(elements, { ...block, lines: [''] })).toBeNull();
  });

  it('finds the middle of a line by its length', () => {
    expect(
      midpointOf([
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 100 },
      ])
    ).toEqual({ x: 100, y: 0 });
    expect(
      midpointOf([
        { x: 0, y: 0 },
        { x: 0, y: 40 },
      ])
    ).toEqual({ x: 0, y: 20 });
  });

  it('keeps the text readable far zoomed out, about the same middle', () => {
    const block = {
      lines: ['Orders'],
      widths: [49],
      w: 49,
      h: 20,
      lineHeight: 20,
      baseline: 15,
      font: { size: 15, weight: 500 },
      rtl: false,
    } as TextBlock;
    const at = {
      x: 100,
      top: 40,
      align: 'center' as const,
      block,
      color: 'var(--drawsmith-ink)',
      family: null,
    };
    const base = {
      id: 'a',
      kind: 'node' as const,
      part: 'node' as const,
      serial: 1,
      initial: 'Orders',
      select: 'all' as const,
      name: 'Edit label of Orders',
      runs: null,
      value: 'Orders',
      looks: null,
      selection: { from: 0, to: 6 },
      over: { style: {}, mixed: [] },
      revision: 0,
      pad: 2,
      fontSize: 0,
      fontWeight: 500,
      fontFamily: null,
      italic: false,
      lineHeight: 0,
      color: 'var(--drawsmith-ink)',
      background: null,
    };
    const near = fieldAt(at, 1, base);
    expect(near).toMatchObject({
      x: 75,
      y: 40,
      w: 50,
      h: 20,
      fontSize: 15,
      lineHeight: 20,
      outline: 1,
      background: null,
    });
    const far = fieldAt(at, 0.2, base);
    expect(far.fontSize * 0.2).toBeCloseTo(MIN_FIELD_FONT);
    expect(far.x + far.w / 2).toBeCloseTo(100);
    expect(far.y + far.h / 2).toBeCloseTo(50);
    expect(far.lineHeight / far.fontSize).toBeCloseTo(20 / 15);
    expect(far.outline).toBe(5);
    expect(far.background).toBe('var(--drawsmith-surface)');
  });

  it('names the field after the element', () => {
    expect(fieldName(DOC, 'a')).toBe('Edit label of Orders');
    expect(fieldName(DOC, 'ab')).toBe('Edit label of calls');
    expect(fieldName(DOC, 'ac')).toBe(
      'Edit label of the line from Orders to C'
    );
    expect(fieldName(DOC, 'g')).toBe('Edit title of Group');
    const map: DiagramDoc = {
      version: 1,
      groups: [{ id: 'region:1', frame: false, layout: { name: 'radial' } }],
      nodes: [{ id: 'r', label: 'Root', group: 'region:1' }],
      edges: [],
    };
    expect(fieldName(map, 'region:1')).toBe('Edit title of Mind map');
  });

  it('leaves keys typed into a text field to the field, but Escape', () => {
    const keymap = createKeymap(DEFAULT_BINDINGS, { platform: 'other' });
    const target = document.createElement('textarea');
    const at = (key: string, more: Partial<KeyboardEvent> = {}) =>
      keymap({
        key,
        shiftKey: false,
        altKey: false,
        ctrlKey: false,
        metaKey: false,
        target,
        ...more,
      } as KeyboardEvent);
    for (const k of ['Delete', 'Backspace', 'ArrowLeft', 'ArrowDown'])
      expect(at(k)).toBeNull();
    expect(at('z', { ctrlKey: true })).toBeNull();
    expect(at('a', { ctrlKey: true })).toBeNull();
    expect(at('d', { ctrlKey: true })).toBeNull();
    expect(at('Escape')).toEqual({ type: 'escape' });
  });
});

describe('starting', () => {
  it('opens on a double click on a node a click selects as itself', async () => {
    const { store, editor } = await open();
    store.select(['a']);
    dblclick(center(editor, 'a'));
    const f = field(editor);
    expect(f).toMatchObject({
      id: 'a',
      kind: 'node',
      part: 'node',
      initial: 'Orders',
      select: 'all',
      name: 'Edit label of Orders',
      align: 'center',
      background: null,
    });
    // The drawn label is left out while the field shows it.
    expect(drawnText(editor, 'a', 'node')).toEqual([]);
    expect(editor.getAnnouncement()).toMatch(/^Edit label of Orders/);
    expect(editor.field(press('Escape'))).toBe('handled');
    expect(field(editor)).toBeNull();
    expect(drawnText(editor, 'a', 'node')).toEqual(['Orders']);
  });

  it("turns the field over a turned node's label with the node, about its middle", async () => {
    const { store, editor } = await open({
      ...DOC,
      nodes: DOC.nodes.map(n => (n.id === 'a' ? { ...n, angle: 30 } : n)),
    });
    store.select(['a']);
    dblclick(center(editor, 'a'));
    const b = editor.getGeometry()?.nodes.find(n => n.id === 'a');
    const f = field(editor);
    expect(f?.angle).toBe(30);
    expect(f?.origin).toEqual({
      x: (b?.x ?? 0) + (b?.w ?? 0) / 2,
      y: (b?.y ?? 0) + (b?.h ?? 0) / 2,
    });
    // Laid out in the node's own frame: the field of the same node
    // upright, but for the turn.
    editor.field(press('Escape'));
    const upright = await open();
    upright.store.select(['a']);
    dblclick(center(upright.editor, 'a'));
    const { angle: _a, origin: _o, ...own } = f as TextField;
    expect(field(upright.editor)).toEqual({
      ...own,
      serial: expect.any(Number),
    });
  });

  it('opens the field of an upright node unturned', async () => {
    const { store, editor } = await open();
    store.select(['a']);
    dblclick(center(editor, 'a'));
    expect(field(editor)).not.toHaveProperty('angle');
    expect(field(editor)).not.toHaveProperty('origin');
  });

  it('enters an undrawn group first, and edits its member after', async () => {
    const { store, editor } = await open();
    store.select(['u']);
    dblclick(center(editor, 'm'));
    expect(field(editor)).toBeNull();
    expect(store.getState().entered).toBe('u');
    store.select(['m'], { entered: 'u' });
    dblclick(center(editor, 'm'));
    expect(field(editor)?.id).toBe('m');
  });

  it('opens with Enter or F2 on one selected node, edge or frame', async () => {
    const { store, editor } = await open();
    for (const [id, k, part] of [
      ['b', 'Enter', 'node'],
      ['ab', 'F2', 'edge-label'],
      ['g', 'Enter', 'frame-title'],
    ] as const) {
      store.select([id]);
      const e = keyDown(k);
      expect(e.defaultPrevented).toBe(true);
      expect(field(editor)).toMatchObject({ id, part, select: 'all' });
      editor.field(press('Escape'));
    }
    store.select(['a', 'b']);
    keyDown('Enter');
    expect(field(editor)).toBeNull();
  });

  it('replaces a node’s text with a typed character', async () => {
    const { store, editor } = await open();
    store.select(['b']);
    const e = keyDown('Q', { shiftKey: true });
    expect(e.defaultPrevented).toBe(true);
    expect(field(editor)).toMatchObject({ initial: 'Q', select: 'end' });
    expect(nodeOf(store, 'b')?.label).toBe('Q');
    expect(store.getState().gesture).toBe(true);
    // An edge or a frame is not started by typing.
    editor.field(press('Escape'));
    store.select(['ab']);
    keyDown('q');
    expect(field(editor)).toBeNull();
  });

  it('never opens on a locked element', async () => {
    const { store, editor } = await open();
    store.select(['lock']);
    keyDown('Enter');
    keyDown('x');
    dblclick(center(editor, 'lock'));
    expect(field(editor)).toBeNull();
    expect(nodeOf(store, 'lock')?.label).toBe('Locked');
  });
});

describe('typing and ending', () => {
  it('is one undo step however much is typed, and restores byte for byte', async () => {
    const { store, editor } = await open();
    const before = JSON.stringify(store.getState().doc);
    store.select(['a']);
    keyDown('Enter');
    for (const v of ['O', 'Or', 'Ord', 'Order', 'Order taking'])
      editor.field(input(v));
    runFrames();
    expect(nodeOf(store, 'a')?.label).toBe('Order taking');
    expect(editor.field(press('Enter'))).toBe('handled');
    expect(field(editor)).toBeNull();
    expect(store.getState().selection).toEqual(['a']);
    expect(store.getState().canUndo).toBe(true);
    store.undo();
    expect(JSON.stringify(store.getState().doc)).toBe(before);
    expect(store.getState().canUndo).toBe(false);
  });

  it('makes no undo step for text that did not change', async () => {
    const { store, editor } = await open();
    store.select(['a']);
    keyDown('Enter');
    editor.field(input('Order'));
    editor.field(input('Orders'));
    editor.field(press('Tab'));
    expect(store.getState().canUndo).toBe(false);
    store.select(['ab']);
    keyDown('Enter');
    editor.field({ type: 'blur' });
    expect(store.getState().canUndo).toBe(false);
  });

  it('grows a node without a fixed size as layout would, and Escape puts it back', async () => {
    const { store, editor } = await open();
    const box = () => editor.getGeometry()?.nodes.find(n => n.id === 'a');
    const was = box();
    const geometry = JSON.stringify(editor.getGeometry());
    const before = JSON.stringify(store.getState().doc);
    store.select(['a']);
    keyDown('Enter');
    const first = field(editor) as TextField;
    editor.field(
      input('Orders service that also takes refunds and partial shipments')
    );
    runFrames();
    const now = box();
    expect(now && was && now.w * now.h > was.w * was.h).toBe(true);
    // No size is written into the document: it is still layout's to give.
    expect(nodeOf(store, 'a')?.w).toBeUndefined();
    // The field follows the label's lines.
    const grown = field(editor) as TextField;
    expect(grown.serial).toBe(first.serial);
    expect(grown.h).toBeGreaterThan(first.h);
    editor.field(press('Escape'));
    expect(JSON.stringify(store.getState().doc)).toBe(before);
    expect(JSON.stringify(editor.getGeometry())).toBe(geometry);
    expect(store.getState().canUndo).toBe(false);
  });

  it('keeps a fixed width and grows only in height, back to its own height at least', async () => {
    const { store, editor } = await open();
    store.select(['fixed']);
    keyDown('Enter');
    editor.field(input('A label far too long for a box of a hundred units'));
    runFrames();
    const grown = nodeOf(store, 'fixed');
    expect(grown?.w).toBe(100);
    expect(grown?.h).toBeGreaterThan(50);
    const b = editor.getGeometry()?.nodes.find(n => n.id === 'fixed');
    expect(b?.h).toBe(grown?.h);
    editor.field(input('Short'));
    expect(nodeOf(store, 'fixed')?.h).toBe(50);
    editor.field(input('Short again'));
    editor.field(press('Enter'));
    expect(nodeOf(store, 'fixed')).toMatchObject({
      label: 'Short again',
      w: 100,
      h: 50,
    });
  });

  it('writes an edge label and a frame title as one command when the edit ends', async () => {
    const { store, editor } = await open();
    store.select(['ab']);
    keyDown('Enter');
    editor.field(input('sends'));
    // Nothing is pushed while it is typed.
    expect(store.getState().doc.edges[0]?.label).toBe('calls');
    expect(field(editor)?.background).toBeTruthy();
    editor.field(press('Enter'));
    expect(store.getState().doc.edges[0]?.label).toBe('sends');
    expect(store.getState().selection).toEqual(['ab']);
    store.undo();
    expect(store.getState().doc.edges[0]?.label).toBe('calls');

    store.select(['g']);
    keyDown('F2');
    expect(field(editor)).toMatchObject({ align: 'left', initial: 'Group' });
    editor.field(input('مجموعة'));
    expect(field(editor)?.align).toBe('right');
    editor.field(press('Enter'));
    expect(store.getState().doc.groups?.[0]?.label).toBe('مجموعة');
  });

  it('removes a label left empty', async () => {
    const { store, editor } = await open();
    store.select(['ab']);
    keyDown('Enter');
    editor.field(input(''));
    editor.field(press('Enter'));
    expect('label' in (store.getState().doc.edges[0] ?? {})).toBe(false);
    store.select(['b']);
    keyDown('Enter');
    editor.field(input(''));
    editor.field(press('Enter'));
    expect(nodeOf(store, 'b')).not.toHaveProperty('label');
  });

  it('starts a label on an edge with none, at the middle of its line', async () => {
    const { store, editor } = await open();
    store.select(['ac']);
    keyDown('Enter');
    const f = field(editor);
    const path = editor.getGeometry()?.edges.find(e => e.id === 'ac');
    expect(f?.initial).toBe('');
    expect(path && f && f.x + f.w / 2).toBeCloseTo(
      midpointOf(path?.points ?? []).x
    );
    editor.field(input('owns'));
    editor.field(press('Enter'));
    expect(store.getState().doc.edges[1]?.label).toBe('owns');
  });

  it('ends on a press on the canvas, keeping what was typed', async () => {
    const { store, editor } = await open();
    store.select(['a']);
    keyDown('Enter');
    editor.field(input('Orders and returns'));
    const at = editor.viewport.toClient(1100, 700);
    svg.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        clientX: at.x,
        clientY: at.y,
        button: 0,
        pointerId: 1,
        pointerType: 'mouse',
      })
    );
    expect(field(editor)).toBeNull();
    expect(nodeOf(store, 'a')?.label).toBe('Orders and returns');
    expect(store.getState().gesture).toBe(false);
  });

  it('lets an Enter that confirms a composition be, and a later one commit', async () => {
    const { store, editor } = await open();
    store.select(['a']);
    keyDown('Enter');
    editor.field(input('通'));
    expect(editor.field(press('Enter', { composing: true }))).toBe('pass');
    expect(field(editor)).not.toBeNull();
    expect(editor.field(press('Enter', { shift: true }))).toBe('pass');
    expect(editor.field(press('Enter', { alt: true }))).toBe('newline');
    expect(editor.field(press('Enter'))).toBe('handled');
    expect(nodeOf(store, 'a')?.label).toBe('通');
  });

  it('gives the canvas its keys back when the edit ends by a key', async () => {
    const { store, editor } = await open();
    store.select(['a']);
    keyDown('Enter');
    const outside = document.createElement('textarea');
    document.body.append(outside);
    outside.focus();
    editor.field(press('Escape'));
    expect(document.activeElement).toBe(svg);
    outside.remove();
    // Nothing open: events are passed over.
    expect(editor.field(input('x'))).toBe('pass');
  });
});

describe('the field of a node with no text yet', () => {
  /** Where a field's first line is anchored: its side for the alignment,
   *  and the top of its text. */
  const anchor = (f: TextField) => ({
    x:
      f.align === 'center'
        ? f.x + f.w / 2
        : f.align === 'left'
          ? f.x
          : f.x + f.w,
    y: f.y,
  });

  it('stands where its first letter is drawn, in every shape, size and alignment', async () => {
    const ALIGNS = ['left', 'center', 'right'] as const;
    const VALIGNS = ['top', 'middle', 'bottom'] as const;
    const nodes: DiagramDoc['nodes'] = [];
    for (const shape of BUILTIN_SHAPES)
      for (const sized of [false, true])
        for (const align of ALIGNS)
          for (const valign of VALIGNS) {
            // Resized, the corners and the middle are enough: the text area
            // only grows.
            const corner = ALIGNS.indexOf(align) === VALIGNS.indexOf(valign);
            if (sized && !corner) continue;
            nodes.push({
              id: `${shape}-${sized ? 'sized' : 'auto'}-${align}-${valign}`,
              shape,
              label: '',
              x: (nodes.length % 24) * 260,
              y: Math.floor(nodes.length / 24) * 260,
              ...(sized ? { w: 200, h: 150 } : {}),
              style: { align, valign },
            });
          }
    const { store, editor } = await open({
      version: 1,
      kind: 'flowchart',
      nodes,
      edges: [],
    });
    // At full size, so no field is scaled up to be read.
    editor.viewport.set({ x: 0, y: 0, zoom: 1 });
    const off: string[] = [];
    const closed: string[] = [];
    for (const n of nodes) {
      store.select([n.id]);
      keyDown('Enter');
      const empty = field(editor);
      if (!empty) {
        closed.push(n.id);
        continue;
      }
      editor.field(input('W'));
      runFrames();
      editor.field(press('Enter'));
      runFrames();
      if (drawnText(editor, n.id, 'node').join() !== 'W')
        await vi.waitFor(() =>
          expect(drawnText(editor, n.id, 'node')).toEqual(['W'])
        );
      // The field opened again on the letter as drawn.
      keyDown('Enter');
      const drawn = field(editor) as TextField;
      const a = anchor(empty);
      const b = anchor(drawn);
      const d = Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
      // A fragment's title is centred in a tab that grows to the right
      // with it, so its middle moves by half of what the first letter
      // adds; the field follows it as it is typed. A text element with no
      // width of its own is as wide as its words, from its left edge, so
      // its middle and right edge move with them in the same way.
      const reach =
        n.shape === 'fragment'
          ? 4
          : n.shape === 'text' && n.w === undefined
            ? 8
            : 1;
      if (d > reach) off.push(`${n.id}: ${d.toFixed(2)}`);
      editor.field(press('Escape'));
      store.undo();
      runFrames();
    }
    expect(closed).toEqual([]);
    expect(off.join('\n')).toBe('');
  }, 120_000); // Some 550 fields opened, typed into, committed and opened again.
});
