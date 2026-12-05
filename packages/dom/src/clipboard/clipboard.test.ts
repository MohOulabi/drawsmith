// @vitest-environment happy-dom
import type { DiagramDoc, Id } from '@drawsmith/core';
import { createDiagramStore, type DiagramStore } from '@drawsmith/core/edit';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  attachClipboard,
  CLIPBOARD_TYPE,
  type ClipboardContext,
  type ClipboardResult,
  MAX_PASTE_CHARS,
} from './index';

// happy-dom's clipboard events carry no data, so each test builds the
// event and a stand-in for `clipboardData`.

class Data {
  readonly items = new Map<string, string>();
  setData(type: string, value: string): void {
    this.items.set(type, value);
  }
  getData(type: string): string {
    return this.items.get(type) ?? '';
  }
}

function fire(target: Element, type: string, data: Data | null): Event {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', { value: data });
  target.dispatchEvent(event);
  return event;
}

function plain(text: string): Data {
  const data = new Data();
  data.setData('text/plain', text);
  return data;
}

function pointerAt(target: Element, x: number, y: number): void {
  const event = new Event('pointermove');
  Object.assign(event, { clientX: x, clientY: y });
  target.dispatchEvent(event);
}

const DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  groups: [{ id: 'g', label: 'Group' }],
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0, w: 100, h: 50 },
    { id: 'b', label: 'B', x: 300, y: 0, w: 100, h: 50 },
    { id: 'c', label: 'C', x: 0, y: 200, w: 100, h: 50, group: 'g' },
    { id: 'd', label: 'D', x: 300, y: 200, w: 100, h: 50, group: 'g' },
  ],
  edges: [
    { id: 'ab', from: 'a', to: 'b' },
    { id: 'ac', from: 'a', to: 'c' },
    { id: 'bd', from: 'b', to: 'd' },
    { id: 'cd', from: 'c', to: 'd' },
  ],
};

const SEQ: DiagramDoc = {
  version: 1,
  kind: 'sequence',
  nodes: [
    { id: 'p', shape: 'lifeline', label: 'P', x: 0, y: 0 },
    { id: 'q', shape: 'lifeline', label: 'Q', x: 200, y: 0 },
    { id: 'bar', lifeline: 'q', x: 195, y: 100, w: 10, h: 60 },
  ],
  edges: [{ id: 'm', from: 'p', to: 'q', variant: 'message', y: 100 }],
};

let detachers: (() => void)[] = [];

afterEach(() => {
  for (const d of detachers) d();
  detachers = [];
  document.body.innerHTML = '';
});

interface Setup {
  el: HTMLElement;
  store: DiagramStore;
  results: ClipboardResult[];
  next(): Promise<ClipboardResult>;
}

function setup(doc: DiagramDoc = DOC, context: ClipboardContext = {}): Setup {
  const el = document.createElement('div');
  document.body.append(el);
  const store = createDiagramStore({ doc });
  const results: ClipboardResult[] = [];
  let waiting: ((r: ClipboardResult) => void) | null = null;
  detachers.push(
    attachClipboard(el, store, {
      worker: false,
      ...context,
      onResult(r) {
        results.push(r);
        context.onResult?.(r);
        waiting?.(r);
        waiting = null;
      },
    })
  );
  return {
    el,
    store,
    results,
    next: () =>
      new Promise(resolve => {
        waiting = resolve;
      }),
  };
}

function copy(s: Setup, ids: readonly Id[]): Data {
  s.store.select(ids);
  const data = new Data();
  const event = fire(s.el, 'copy', data);
  expect(event.defaultPrevented).toBe(true);
  return data;
}

const json = (d: unknown) => JSON.stringify(d);

describe('copy', () => {
  it('writes the selection in our form and as the same JSON text', () => {
    const s = setup();
    const data = copy(s, ['a', 'b']);
    expect([...data.items.keys()]).toEqual([CLIPBOARD_TYPE, 'text/plain']);
    const text = data.getData(CLIPBOARD_TYPE);
    expect(data.getData('text/plain')).toBe(text);
    expect(JSON.parse(text)).toEqual({
      drawsmith: 'fragment',
      version: 1,
      nodes: [DOC.nodes[0], DOC.nodes[1]],
      edges: [DOC.edges[0]],
      groups: [],
    });
    expect(s.results.at(-1)).toMatchObject({
      operation: 'copy',
      status: 'ok',
      nodes: 2,
      edges: 1,
    });
  });

  it('carries group members, pinned nodes, and edges with both ends', () => {
    const s = setup();
    const f = JSON.parse(copy(s, ['g', 'a']).getData('text/plain'));
    expect(f.nodes.map((n: { id: Id }) => n.id)).toEqual(['a', 'c', 'd']);
    // ab and bd lose an end, so they stay behind.
    expect(f.edges.map((e: { id: Id }) => e.id)).toEqual(['ac', 'cd']);
    expect(f.groups.map((g: { id: Id }) => g.id)).toEqual(['g']);
    const q = setup(SEQ);
    const seq = JSON.parse(copy(q, ['q']).getData('text/plain'));
    expect(seq.nodes.map((n: { id: Id }) => n.id)).toEqual(['q', 'bar']);
  });

  it('leaves the clipboard alone with nothing selected', () => {
    const s = setup();
    const data = new Data();
    const event = fire(s.el, 'copy', data);
    expect(event.defaultPrevented).toBe(false);
    expect(data.items.size).toBe(0);
    expect(s.results).toEqual([]);
  });
});

describe('cut', () => {
  it('copies and removes the selection as one undo step', () => {
    const s = setup();
    const before = json(s.store.getState().doc);
    s.store.select(['g']);
    const data = new Data();
    expect(fire(s.el, 'cut', data).defaultPrevented).toBe(true);
    expect(JSON.parse(data.getData('text/plain')).nodes).toHaveLength(2);
    const doc = s.store.getState().doc;
    expect(doc.nodes.map(n => n.id)).toEqual(['a', 'b']);
    expect(doc.edges.map(e => e.id)).toEqual(['ab']);
    expect(s.results.at(-1)).toMatchObject({
      operation: 'cut',
      nodes: 2,
      edges: 3,
      groups: 0,
      frames: 1,
    });
    expect(s.store.undo()).toBe(true);
    expect(json(s.store.getState().doc)).toBe(before);
    expect(s.store.getState().canUndo).toBe(false);
  });
});

describe('paste of our own form', () => {
  it('gives an equal fragment in a second store, every edge intact', () => {
    const from = setup();
    const data = copy(from, ['g', 'a', 'b']);
    const to = setup({ version: 1, nodes: [], edges: [] });
    const event = fire(to.el, 'paste', data);
    expect(event.defaultPrevented).toBe(true);
    const doc = to.store.getState().doc;
    // Ids are free there, so they are kept; positions step 28 away.
    const moved = (n: { x?: number; y?: number }) => ({
      ...n,
      x: (n.x as number) + 28,
      y: (n.y as number) + 28,
    });
    expect(doc.nodes).toEqual(DOC.nodes.map(moved));
    expect(doc.edges).toEqual(DOC.edges);
    expect(doc.groups).toEqual(DOC.groups);
    expect(to.store.getState().selection).toEqual(['g', 'a', 'b']);
    expect(to.results.at(-1)).toMatchObject({
      operation: 'paste',
      status: 'ok',
      format: 'drawsmith',
      nodes: 4,
      edges: 4,
      groups: 0,
      frames: 1,
    });
  });

  it('renames ids that collide and points edges at the copies', () => {
    const s = setup();
    const data = copy(s, ['a', 'b']);
    fire(s.el, 'paste', data);
    const doc = s.store.getState().doc;
    expect(doc.nodes.slice(4).map(n => [n.id, n.x, n.y])).toEqual([
      ['n1', 28, 28],
      ['n2', 328, 28],
    ]);
    expect(doc.edges.at(-1)).toEqual({ id: 'e1', from: 'n1', to: 'n2' });
    expect(s.store.getState().selection).toEqual(['n1', 'n2']);
  });

  it('is one undo step', () => {
    const s = setup();
    const data = copy(s, ['g']);
    const before = json(s.store.getState().doc);
    fire(s.el, 'paste', data);
    expect(s.store.undo()).toBe(true);
    expect(json(s.store.getState().doc)).toBe(before);
    expect(s.store.getState().canUndo).toBe(false);
  });

  it('steps further away with each repeated paste of the same copy', () => {
    const s = setup();
    const data = copy(s, ['a']);
    for (let i = 0; i < 3; i++) fire(s.el, 'paste', data);
    const xs = s.store
      .getState()
      .doc.nodes.slice(4)
      .map(n => [n.x, n.y]);
    expect(xs).toEqual([
      [28, 28],
      [56, 56],
      [84, 84],
    ]);
    // A new copy starts again.
    const again = copy(s, ['b']);
    fire(s.el, 'paste', again);
    expect(s.store.getState().doc.nodes.at(-1)).toMatchObject({
      x: 328,
      y: 28,
    });
  });

  it('pastes in place after Shift+Mod+V, whatever came before', () => {
    const s = setup(DOC, { toCanvas: (x, y) => ({ x: x / 2, y: y / 2 }) });
    const data = copy(s, ['a', 'b']);
    fire(s.el, 'paste', data);
    s.el.dispatchEvent(
      new PointerEvent('pointermove', { clientX: 900, clientY: 900 })
    );
    for (const mod of [{ metaKey: true }, { ctrlKey: true }]) {
      s.el.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'V',
          code: 'KeyV',
          shiftKey: true,
          ...mod,
        })
      );
      fire(s.el, 'paste', data);
    }
    const placed = s.store
      .getState()
      .doc.nodes.slice(4)
      .map(n => [n.x, n.y]);
    expect(placed.slice(2)).toEqual([
      [0, 0],
      [300, 0],
      [0, 0],
      [300, 0],
    ]);
    // A plain paste after it is not in place.
    fire(s.el, 'paste', data);
    expect(s.store.getState().doc.nodes.at(-1)?.x).not.toBe(300);
  });

  it('lands at the pointer, centred on it, then steps away there', () => {
    const s = setup(DOC, { toCanvas: (x, y) => ({ x: x / 2, y: y / 2 }) });
    const data = copy(s, ['a', 'b']);
    pointerAt(s.el, 1000, 800);
    fire(s.el, 'paste', data);
    fire(s.el, 'paste', data);
    // The pair is 400 by 50, so its centre at 500,400 puts a at 300,375.
    const placed = s.store.getState().doc.nodes.slice(4);
    expect(placed.map(n => [n.x, n.y])).toEqual([
      [300, 375],
      [600, 375],
      [328, 403],
      [628, 403],
    ]);
    s.el.dispatchEvent(new Event('pointerleave'));
    fire(s.el, 'paste', data);
    expect(s.store.getState().doc.nodes.at(-2)).toMatchObject({ x: 28 });
  });

  it('keeps a paste inside the view, in whole units', () => {
    const s = setup(DOC, {
      visibleRect: () => ({ x: -50.5, y: -40, w: 300, h: 200 }),
    });
    const data = copy(s, ['b']);
    fire(s.el, 'paste', data);
    expect(s.store.getState().doc.nodes.at(-1)).toMatchObject({
      x: 150,
      y: 28,
    });
    const wide = copy(s, ['a', 'b']);
    fire(s.el, 'paste', wide);
    // Wider than the view: its left edge goes to the view's left edge.
    expect(s.store.getState().doc.nodes.at(-2)).toMatchObject({
      x: -50,
      y: 28,
    });
  });

  it('runs a copied edge between the same nodes again in its document', () => {
    const s = setup();
    const data = copy(s, ['ab']);
    fire(s.el, 'paste', data);
    expect(s.store.getState().doc.edges.at(-1)).toEqual({
      id: 'e1',
      from: 'a',
      to: 'b',
    });
  });
});

describe('paste of what a rule seats', () => {
  /** A mind map region and a board column beside a free node. */
  const SEATED: DiagramDoc = {
    version: 1,
    groups: [
      { id: 'map', frame: false, layout: { name: 'radial' }, x: 400, y: 0 },
      { id: 'col', label: 'To do', layout: { name: 'stack' }, x: 0, y: 200 },
    ],
    nodes: [
      { id: 'free', label: 'Free', x: 0, y: 0, w: 100, h: 50 },
      { id: 'root', label: 'Root', group: 'map' },
      { id: 't1', label: 'One', group: 'map' },
      { id: 't2', label: 'Two', group: 'map' },
      { id: 'k1', label: 'Card', group: 'col' },
      { id: 'k2', label: 'Card two', group: 'col' },
    ],
    edges: [
      { id: 'r1', from: 'root', to: 't1', toHead: 'none' },
      { id: 'r2', from: 'root', to: 't2', toHead: 'none' },
    ],
  };

  it('puts a copied topic beside its source in its map, not beside the diagram', () => {
    const s = setup(SEATED);
    fire(s.el, 'paste', copy(s, ['t1']));
    const doc = s.store.getState().doc;
    const made = s.store.getState().selection[0] as Id;
    expect(doc.nodes.find(n => n.id === made)).toMatchObject({
      label: 'One',
      group: 'map',
    });
    expect(doc.edges.filter(e => e.from === 'root').map(e => e.to)).toEqual([
      't1',
      made,
      't2',
    ]);
    expect(doc.groups?.length).toBe(2);
  });

  it('puts a copied card next in its column', () => {
    const s = setup(SEATED);
    fire(s.el, 'paste', copy(s, ['k1']));
    const doc = s.store.getState().doc;
    const made = s.store.getState().selection[0] as Id;
    expect(doc.nodes.filter(n => n.group === 'col').map(n => n.id)).toEqual([
      'k1',
      made,
      'k2',
    ]);
  });
});

describe('paste of JSON text', () => {
  it('pastes a Drawsmith document', () => {
    const s = setup({ version: 1, nodes: [], edges: [] });
    const event = fire(s.el, 'paste', plain(json(DOC)));
    expect(event.defaultPrevented).toBe(true);
    const doc = s.store.getState().doc;
    expect(doc.nodes.map(n => n.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(doc.edges).toEqual(DOC.edges);
    expect(s.results.at(-1)).toMatchObject({
      format: 'json',
      nodes: 4,
      warnings: [],
    });
  });

  it('repairs what it reads and reports it', () => {
    const s = setup({ version: 1, nodes: [], edges: [] });
    const text = json({
      drawsmith: 'fragment',
      version: 1,
      nodes: [{ id: 'x', x: 1.4, y: 2.6, shape: 7 }],
      edges: [{ id: 'gone', from: 'x', to: 'nowhere' }],
    });
    fire(s.el, 'paste', plain(text));
    const doc = s.store.getState().doc;
    // The offset is whole; positions the text gave are kept as written.
    expect(doc.nodes).toEqual([{ id: 'x', x: 29.4, y: 30.6 }]);
    expect(doc.edges).toEqual([]);
    expect(s.results.at(-1)?.warnings.length).toBeGreaterThan(0);
  });

  it('lays out a document without positions and puts it beside', async () => {
    const s = setup();
    const done = s.next();
    const text = json({
      version: 1,
      nodes: [{ id: 'a' }, { id: 'z' }],
      edges: [{ id: 'az', from: 'a', to: 'z' }],
    });
    expect(fire(s.el, 'paste', plain(text)).defaultPrevented).toBe(true);
    expect(await done).toMatchObject({ status: 'ok', nodes: 2, edges: 1 });
    const added = s.store.getState().doc.nodes.slice(4);
    expect(added.map(n => n.id)).toEqual(['n1', 'z']);
    for (const n of added) expect(n.x).toBeGreaterThanOrEqual(480);
    expect(s.store.getState().doc.edges.at(-1)).toMatchObject({
      from: 'n1',
      to: 'z',
    });
  });
});

const MERMAID = `Here is the diagram:

\`\`\`mermaid
flowchart LR
  a[Start] --> x[Middle]
  x --> y[End]
\`\`\`
`;

describe('paste of Mermaid', () => {
  it('adds the diagram beside the current one as one undo step', async () => {
    const s = setup();
    const before = json(s.store.getState().doc);
    const done = s.next();
    expect(fire(s.el, 'paste', plain(MERMAID)).defaultPrevented).toBe(true);
    const result = await done;
    expect(result).toMatchObject({
      operation: 'paste',
      status: 'ok',
      format: 'mermaid',
      nodes: 3,
      edges: 2,
    });
    const state = s.store.getState();
    const added = state.doc.nodes.slice(4);
    // `a` was taken, so it is renamed and the edge from it follows.
    expect(added.map(n => n.id)).toEqual(['n1', 'x', 'y']);
    expect(state.doc.edges.slice(4).map(e => [e.from, e.to])).toEqual([
      ['n1', 'x'],
      ['x', 'y'],
    ]);
    // Every node has a whole-unit position right of the diagram (which
    // ends at 400) with the gap, tops level with it.
    for (const n of added) {
      expect(Number.isInteger(n.x) && Number.isInteger(n.y)).toBe(true);
      expect(n.x).toBeGreaterThanOrEqual(480);
    }
    expect(Math.min(...added.map(n => n.y as number))).toBe(0);
    expect(Math.min(...added.map(n => n.x as number))).toBe(480);
    expect(state.selection).toEqual(['n1', 'x', 'y']);
    expect(s.store.undo()).toBe(true);
    expect(json(s.store.getState().doc)).toBe(before);
    expect(s.store.getState().canUndo).toBe(false);
  });

  it('goes to the left of a right-to-left diagram', async () => {
    const s = setup({ ...DOC, direction: 'RL' });
    const done = s.next();
    fire(s.el, 'paste', plain('graph TD\n  p --> q'));
    await done;
    const added = s.store.getState().doc.nodes.slice(4);
    const right = Math.max(...added.map(n => (n.x as number) + 1));
    expect(right).toBeLessThanOrEqual(-80 + 1);
  });

  it('changes nothing for a type that cannot be drawn, nor for prose', () => {
    const s = setup();
    const before = json(s.store.getState().doc);
    for (const text of [
      'pie title Pets\n  "Dogs" : 386',
      'gantt\n  title A plan',
      'Graphs are drawn from text.\nThe flowchart below is missing.',
      '',
      '{"not": "a diagram"}',
      '[1, 2, 3]',
    ]) {
      const event = fire(s.el, 'paste', plain(text));
      expect(event.defaultPrevented, text).toBe(false);
    }
    expect(fire(s.el, 'paste', new Data()).defaultPrevented).toBe(false);
    expect(fire(s.el, 'paste', null).defaultPrevented).toBe(false);
    expect(json(s.store.getState().doc)).toBe(before);
    expect(s.results).toEqual([
      expect.objectContaining({ status: 'unsupported', detail: 'pie' }),
      expect.objectContaining({ status: 'unsupported', detail: 'gantt' }),
    ]);
  });

  it('changes nothing for text over the limit', () => {
    const s = setup();
    const before = json(s.store.getState().doc);
    const big = `flowchart LR\n${'a --> b\n'.repeat(MAX_PASTE_CHARS / 8 + 1)}`;
    expect(fire(s.el, 'paste', plain(big)).defaultPrevented).toBe(false);
    const own = new Data();
    own.setData(CLIPBOARD_TYPE, ' '.repeat(MAX_PASTE_CHARS + 1));
    expect(fire(s.el, 'paste', own).defaultPrevented).toBe(false);
    expect(json(s.store.getState().doc)).toBe(before);
    expect(s.results.map(r => r.status)).toEqual(['too-large', 'too-large']);
  });
});

const DRAWIO_PAGE =
  '<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>' +
  '<mxCell id="p" value="Picked" style="rhombus;" vertex="1" parent="1"><mxGeometry x="10" y="20" width="100" height="60" as="geometry"/></mxCell>' +
  '<mxCell id="s" value="Shipped" style="rounded=1;" vertex="1" parent="1"><mxGeometry x="210" y="20" width="100" height="60" as="geometry"/></mxCell>' +
  '<mxCell id="ps" value="then" edge="1" parent="1" source="p" target="s"><mxGeometry relative="1" as="geometry"/></mxCell>' +
  '<mxCell id="loose" edge="1" parent="1" source="p"><mxGeometry relative="1" as="geometry"><mxPoint x="900" y="900" as="targetPoint"/></mxGeometry></mxCell>' +
  '</root></mxGraphModel>';

describe('paste of draw.io', () => {
  it('adds the diagram beside the current one, with its shapes and warnings', async () => {
    for (const text of [DRAWIO_PAGE, encodeURIComponent(DRAWIO_PAGE)]) {
      const s = setup();
      const before = json(s.store.getState().doc);
      const done = s.next();
      expect(fire(s.el, 'paste', plain(text)).defaultPrevented).toBe(true);
      const result = await done;
      expect(result).toMatchObject({
        operation: 'paste',
        status: 'ok',
        format: 'drawio',
        nodes: 2,
        edges: 1,
        warnings: [expect.objectContaining({ code: 'free-end', id: 'loose' })],
      });
      const added = s.store.getState().doc.nodes.slice(4);
      expect(added.map(n => [n.id, n.shape])).toEqual([
        ['p', 'diamond'],
        ['s', 'round'],
      ]);
      // Placed beside the diagram, keeping the page's own spacing.
      expect(added[0]?.x).toBe(480);
      expect((added[1]?.x as number) - (added[0]?.x as number)).toBe(200);
      expect(s.store.undo()).toBe(true);
      expect(json(s.store.getState().doc)).toBe(before);
    }
  });

  it('says so when the XML holds nothing to add', async () => {
    const s = setup();
    const done = s.next();
    expect(
      fire(s.el, 'paste', plain('<mxfile></mxfile>')).defaultPrevented
    ).toBe(true);
    expect(await done).toMatchObject({ status: 'error', format: 'drawio' });
  });
});

describe('paste of PlantUML', () => {
  it('adds the diagram beside the current one, with its warnings', async () => {
    const s = setup();
    const before = json(s.store.getState().doc);
    const done = s.next();
    const text =
      'Here is the flow:\n@startuml\nAlice -> Bob : hello\nnot a statement\n@enduml\n';
    expect(fire(s.el, 'paste', plain(text)).defaultPrevented).toBe(true);
    const result = await done;
    expect(result).toMatchObject({
      operation: 'paste',
      status: 'ok',
      format: 'plantuml',
      edges: 1,
      warnings: expect.arrayContaining([
        expect.objectContaining({ code: 'invalid-line' }),
      ]),
    });
    const ids = s.store.getState().doc.nodes.map(n => n.id);
    expect(ids).toEqual(expect.arrayContaining(['Alice', 'Bob']));
    expect(s.store.undo()).toBe(true);
    expect(json(s.store.getState().doc)).toBe(before);
  });

  it('says which PlantUML type cannot be pasted, and changes nothing', async () => {
    const s = setup();
    const before = json(s.store.getState().doc);
    const done = s.next();
    expect(
      fire(s.el, 'paste', plain('@startgantt\n[Build] lasts 2 days\n@endgantt'))
        .defaultPrevented
    ).toBe(true);
    expect(await done).toMatchObject({
      status: 'unsupported',
      format: 'plantuml',
      detail: 'gantt',
    });
    expect(json(s.store.getState().doc)).toBe(before);
  });
});

describe('attachClipboard', () => {
  it('removes every listener it added when detached', () => {
    const el = document.createElement('div');
    const add = vi.spyOn(el, 'addEventListener');
    const remove = vi.spyOn(el, 'removeEventListener');
    const winAdd = vi.spyOn(window, 'addEventListener');
    const docAdd = vi.spyOn(document, 'addEventListener');
    const store = createDiagramStore({ doc: DOC });
    const onResult = vi.fn();
    const detach = attachClipboard(el, store, { onResult });
    expect(winAdd).not.toHaveBeenCalled();
    expect(docAdd).not.toHaveBeenCalled();
    detach();
    expect(remove.mock.calls).toEqual(add.mock.calls);
    store.select(['a']);
    const data = new Data();
    expect(fire(el, 'copy', data).defaultPrevented).toBe(false);
    expect(fire(el, 'paste', plain(json(DOC))).defaultPrevented).toBe(false);
    expect(onResult).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });
});
