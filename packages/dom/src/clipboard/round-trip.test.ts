// @vitest-environment happy-dom
import { coerceDoc, type DiagramDoc, type Id } from '@drawsmith/core';
import { createDiagramStore, type DiagramStore } from '@drawsmith/core/edit';
import { validateDoc } from '@drawsmith/core/validate';
import { describe, expect, it } from 'vitest';
import { attachClipboard, CLIPBOARD_TYPE } from './index';

/* For random documents and selections: copy, paste into an empty store,
   copy everything there and paste it back. Nothing may throw, every
   document must stay valid, and no edge may point at nothing. */

function random(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

function randomDoc(next: () => number): DiagramDoc {
  const pick = <T>(list: readonly T[]): T =>
    list[Math.floor(next() * list.length)] as T;
  const int = (n: number) => Math.floor(next() * n);
  const groups: Record<string, unknown>[] = [];
  const nodes: Record<string, unknown>[] = [];
  const edges: Record<string, unknown>[] = [];
  const groupCount = int(4);
  for (let i = 0; i < groupCount; i++)
    groups.push({
      id: `g${i}`,
      label: `G${i}`,
      ...(i > 0 && next() < 0.5 ? { group: `g${int(i)}` } : {}),
    });
  const nodeCount = 1 + int(10);
  for (let i = 0; i < nodeCount; i++) {
    const lifeline = next() < 0.2;
    const node: Record<string, unknown> = {
      id: pick(['n', 'a', 'x']) + i,
      x: int(800),
      y: int(600),
      ...(lifeline ? { shape: 'lifeline' } : {}),
      ...(groupCount > 0 && next() < 0.4
        ? { group: `g${int(groupCount)}` }
        : {}),
    };
    nodes.push(node);
  }
  // Bars pinned to lifelines.
  for (const n of [...nodes])
    if (n.shape === 'lifeline' && next() < 0.7)
      nodes.push({
        id: `bar-${n.id}`,
        lifeline: n.id,
        x: (n.x as number) - 5,
        y: 100,
        w: 10,
        h: 40,
      });
  const ends = [...nodes.map(n => n.id), ...groups.map(g => g.id)];
  const edgeCount = int(14);
  for (let i = 0; i < edgeCount; i++)
    edges.push({
      id: `e${i}`,
      from: pick(ends),
      to: pick(ends),
      ...(next() < 0.3 ? { waypoints: [{ x: int(800), y: int(600) }] } : {}),
    });
  return coerceDoc({ version: 1, nodes, edges, groups }).doc;
}

class Data {
  readonly items = new Map<string, string>();
  setData(type: string, value: string): void {
    this.items.set(type, value);
  }
  getData(type: string): string {
    return this.items.get(type) ?? '';
  }
}

function fire(target: Element, type: string, data: Data): void {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', { value: data });
  target.dispatchEvent(event);
}

function editor(doc: DiagramDoc): { el: HTMLElement; store: DiagramStore } {
  const el = document.createElement('div');
  const store = createDiagramStore({ doc });
  attachClipboard(el, store, { worker: false });
  return { el, store };
}

function sound(doc: DiagramDoc): void {
  const valid = validateDoc(doc);
  expect(valid.ok ? [] : valid.issues).toEqual([]);
  const ids = new Set<Id>([
    ...doc.nodes.map(n => n.id),
    ...(doc.groups ?? []).map(g => g.id),
  ]);
  for (const e of doc.edges) {
    expect(ids.has(e.from), e.id).toBe(true);
    expect(ids.has(e.to), e.id).toBe(true);
  }
}

/** Copies the selection, keeping only the text form when `textOnly`. */
function copy(el: HTMLElement, textOnly: boolean): Data {
  const data = new Data();
  fire(el, 'copy', data);
  if (textOnly) data.items.delete(CLIPBOARD_TYPE);
  return data;
}

describe('copy and paste between stores', () => {
  it('keeps every document valid with no edge pointing at nothing', () => {
    // How much was pasted, so the test cannot pass by pasting nothing.
    let pasted = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const next = random(seed);
      const source = editor(randomDoc(next));
      const all = [
        ...source.store.getState().doc.nodes.map(n => n.id),
        ...source.store.getState().doc.edges.map(e => e.id),
        ...(source.store.getState().doc.groups ?? []).map(g => g.id),
      ];
      const selection = all.filter(() => next() < 0.35);
      source.store.select(selection);
      const textOnly = next() < 0.5;
      const first = copy(source.el, textOnly);

      const empty = editor({ version: 1, nodes: [], edges: [] });
      fire(empty.el, 'paste', first);
      sound(empty.store.getState().doc);
      pasted += empty.store.getState().doc.nodes.length;

      empty.store.selectAll();
      const back = copy(empty.el, textOnly);
      fire(source.el, 'paste', back);
      fire(source.el, 'paste', back);
      sound(source.store.getState().doc);
    }
    expect(pasted).toBeGreaterThan(600);
  });

  it('takes the icons a document carries along with the nodes that draw them', () => {
    const logo = {
      id: 'logo',
      viewBox: [0, 0, 24, 24] as [number, number, number, number],
      paths: [{ d: 'M2 2h20v20H2z', paint: 'fill' as const, color: '#ff0000' }],
      colors: 'keep' as const,
    };
    const mark = { ...logo, id: 'mark', paths: [logo.paths[0], logo.paths[0]] };
    for (const textOnly of [false, true]) {
      const source = editor({
        version: 1,
        nodes: [
          { id: 'a', x: 0, y: 0, icon: 'doc:logo' },
          { id: 'b', x: 200, y: 0, icon: 'doc:mark' },
          { id: 'c', x: 400, y: 0 },
        ],
        edges: [],
        icons: [logo, mark],
      });
      source.store.select(['a', 'c']);
      const data = copy(source.el, textOnly);
      const other = editor({ version: 1, nodes: [], edges: [] });
      fire(other.el, 'paste', data);
      const doc = other.store.getState().doc;
      sound(doc);
      // Only the icon a copied node draws comes, and it is drawn there.
      expect(doc.icons).toEqual([logo]);
      expect(doc.nodes.map(n => n.icon)).toEqual(['doc:logo', undefined]);
      // Pasted again, the document still keeps it once.
      fire(other.el, 'paste', data);
      expect(other.store.getState().doc.icons).toEqual([logo]);
      // Undo takes the icons with the nodes.
      other.store.undo();
      other.store.undo();
      expect(other.store.getState().doc.icons).toBeUndefined();
    }
  });
});
