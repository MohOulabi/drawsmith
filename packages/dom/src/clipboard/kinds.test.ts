// @vitest-environment happy-dom
import { type DiagramDoc, defineKind, type Kind } from '@drawsmith/core';
import {
  createDiagramStore,
  type DiagramStore,
  type EditPolicy,
} from '@drawsmith/core/edit';
import { afterEach, describe, expect, it } from 'vitest';
import {
  TIMELINE,
  TIMELINE_HEADER,
} from '../../../core/src/kinds/test-timeline';
import { attachClipboard, CLIPBOARD_TYPE, type ClipboardResult } from './index';
import { addBeside, replaceDoc } from './insert';

// A kind's own text pasted, and the host's say on what a paste brings in
// and what a copy or a cut lets out.

class Data {
  readonly items = new Map<string, string>();
  setData(type: string, value: string): void {
    this.items.set(type, value);
  }
  getData(type: string): string {
    return this.items.get(type) ?? '';
  }
}

function fire(target: Element, type: string, data: Data): Event {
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

const DOC: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0, w: 100, h: 50 },
    { id: 'b', label: 'B', x: 300, y: 0, w: 100, h: 50 },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b' }],
};

const TEXT = `${TIMELINE_HEADER}\nFounded\nLaunch\nToday\n`;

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

function setup(kinds: readonly Kind[], policy: EditPolicy = {}): Setup {
  const el = document.createElement('div');
  document.body.append(el);
  const store = createDiagramStore({ doc: DOC, kinds, ...policy });
  const results: ClipboardResult[] = [];
  let waiting: ((r: ClipboardResult) => void) | null = null;
  detachers.push(
    attachClipboard(el, store, {
      worker: false,
      onResult(r) {
        results.push(r);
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

const labels = (store: DiagramStore) =>
  store.getState().doc.nodes.map(n => n.label);

describe("paste of a kind's own text", () => {
  it('reads it with the kind and adds it beside, as one step', async () => {
    const s = setup([TIMELINE]);
    const done = s.next();
    expect(fire(s.el, 'paste', plain(TEXT)).defaultPrevented).toBe(true);
    expect(await done).toMatchObject({
      status: 'ok',
      format: 'kind',
      nodes: 3,
      edges: 2,
    });
    expect(labels(s.store)).toEqual(['A', 'B', 'Founded', 'Launch', 'Today']);
    expect(s.store.undo()).toBe(true);
    expect(s.store.getState().doc).toEqual(DOC);
  });

  it('is left alone where no kind given reads it', () => {
    const s = setup([]);
    expect(fire(s.el, 'paste', plain(TEXT)).defaultPrevented).toBe(false);
    expect(s.store.getState().doc).toEqual(DOC);
  });

  it('asks kinds after JSON and before Mermaid', async () => {
    const claimsAll = defineKind({
      name: 'custom:all',
      read: text => ({
        doc: {
          version: 1,
          nodes: [{ id: 'k', label: `kind read ${text.length}` }],
          edges: [],
        },
      }),
    });
    const s = setup([claimsAll]);
    // Mermaid a kind takes is the kind's.
    let done = s.next();
    fire(s.el, 'paste', plain('flowchart TD\n  x --> y\n'));
    expect(await done).toMatchObject({ status: 'ok', format: 'kind' });
    expect(labels(s.store).at(-1)).toMatch(/^kind read/);
    // A document as JSON is never a kind's text.
    done = s.next();
    fire(
      s.el,
      'paste',
      plain(
        JSON.stringify({
          version: 1,
          nodes: [{ id: 'j', label: 'J' }],
          edges: [],
        })
      )
    );
    expect(await done).toMatchObject({ status: 'ok', format: 'json' });
    expect(labels(s.store).at(-1)).toBe('J');
  });
});

describe('onImport', () => {
  it('refuses a paste, which changes nothing and says so', async () => {
    const seen: string[] = [];
    const s = setup([TIMELINE], {
      onImport: ({ format }) => {
        seen.push(format);
        return false;
      },
    });
    let done = s.next();
    fire(s.el, 'paste', plain(TEXT));
    expect(await done).toMatchObject({
      operation: 'paste',
      status: 'refused',
      message: 'Nothing was pasted.',
    });
    // Our own copy, placed, is asked too.
    s.store.select(['a']);
    const data = new Data();
    fire(s.el, 'copy', data);
    done = s.next();
    fire(s.el, 'paste', data);
    expect(await done).toMatchObject({ status: 'refused' });
    expect(seen).toEqual(['kind', 'drawsmith']);
    expect(s.store.getState().doc).toEqual(DOC);
    expect(s.store.getState().canUndo).toBe(false);
  });

  it('brings in the document it gives back', async () => {
    const s = setup([TIMELINE], {
      onImport: ({ doc }) => ({
        ...doc,
        nodes: doc.nodes.map(n => ({ ...n, label: `${n.label}!` })),
      }),
    });
    const done = s.next();
    fire(s.el, 'paste', plain(TEXT));
    await done;
    expect(labels(s.store).slice(2)).toEqual(['Founded!', 'Launch!', 'Today!']);
  });

  it('is asked by an import beside the diagram and in its place', async () => {
    const formats: string[] = [];
    const store = createDiagramStore({
      doc: DOC,
      onImport: ({ format }) => {
        formats.push(format);
        return false;
      },
    });
    const doc: DiagramDoc = {
      version: 1,
      nodes: [{ id: 'n', label: 'N', x: 0, y: 0, w: 80, h: 40 }],
      edges: [],
    };
    expect(await addBeside(store, doc, { worker: false })).toEqual({
      status: 'error',
      message: 'refused',
    });
    expect(
      await replaceDoc(store, doc, { worker: false }, { format: 'mermaid' })
    ).toEqual({ status: 'error', message: 'refused' });
    expect(formats).toEqual(['drawsmith', 'mermaid']);
    expect(store.getState().doc).toEqual(DOC);
  });

  it('refuses what it throws on', async () => {
    const store = createDiagramStore({
      doc: DOC,
      onImport: () => {
        throw new Error('no');
      },
    });
    const doc: DiagramDoc = { version: 1, nodes: [], edges: [] };
    expect(await replaceDoc(store, doc, { worker: false })).toEqual({
      status: 'error',
      message: 'refused',
    });
  });
});

describe('onExport', () => {
  it('refuses a copy, and a cut then deletes nothing', () => {
    const s = setup([], { onExport: () => false });
    s.store.select(['a']);
    const data = new Data();
    expect(fire(s.el, 'copy', data).defaultPrevented).toBe(false);
    expect(data.items.size).toBe(0);
    fire(s.el, 'cut', data);
    expect(s.store.getState().doc).toEqual(DOC);
    expect(s.results.map(r => [r.operation, r.status, r.message])).toEqual([
      ['copy', 'refused', 'Nothing was copied.'],
      ['cut', 'refused', 'Nothing was cut.'],
    ]);
  });

  it('writes what it gives back, from a copy of what leaves', () => {
    const s = setup([], {
      onExport: ({ doc, format }) => {
        expect(format).toBe('clipboard');
        doc.nodes[0].label = 'changed';
        return {
          ...doc,
          nodes: doc.nodes.map(n => ({ ...n, meta: { out: 1 } })),
        };
      },
    });
    s.store.select(['a']);
    const data = new Data();
    fire(s.el, 'copy', data);
    const written = JSON.parse(data.getData(CLIPBOARD_TYPE));
    expect(written.drawsmith).toBe('fragment');
    expect(written.nodes).toEqual([
      { ...DOC.nodes[0], label: 'changed', meta: { out: 1 } },
    ]);
    // The document itself is untouched.
    expect(s.store.getState().doc).toEqual(DOC);
  });
});

describe('a copy of a kind that keeps ids in its own fields', () => {
  it('takes along what names a copied thing', async () => {
    const { leavingFragment } = await import('./fragment');
    const noted = defineKind({
      name: 'custom:noted',
      editing: { idFields: ['meta.about'] },
    });
    const doc: DiagramDoc = {
      version: 1,
      kind: 'custom:noted',
      nodes: [
        { id: 'event', label: 'Launch' },
        { id: 'note', label: 'Press day', meta: { about: 'event' } },
      ],
      edges: [],
    };
    const copied = leavingFragment(doc, ['event'], {}, [noted]);
    expect((copied || { nodes: [] }).nodes.map(n => n.id)).toEqual([
      'event',
      'note',
    ]);
    expect(
      (leavingFragment(doc, ['event'], {}) || { nodes: [] }).nodes
    ).toHaveLength(1);
  });
});
