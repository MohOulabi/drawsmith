// @vitest-environment happy-dom
import type { DiagramDoc } from '@drawsmith/core';
import { describe, expect, it } from 'vitest';
import type { ClipboardResult } from '../clipboard';
import { setUpSessions } from './test-session';

// The host's say on what comes in and goes out, given to `createEditor`
// as `onImport` and `onExport`, through real clipboard events on a
// session.

const s = setUpSessions();

const DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0 },
    { id: 'b', label: 'B', x: 300, y: 0 },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b' }],
};

class Data {
  readonly items = new Map<string, string>();
  setData(type: string, value: string): void {
    this.items.set(type, value);
  }
  getData(type: string): string {
    return this.items.get(type) ?? '';
  }
}

function fire(type: string, data: Data): void {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', { value: data });
  s.svg().dispatchEvent(event);
}

/** One node as JSON text, as the browser hands a paste over. */
function pastedNode(): Data {
  const data = new Data();
  data.setData(
    'text/plain',
    JSON.stringify({
      version: 1,
      nodes: [{ id: 'p', label: 'P', x: 600, y: 600 }],
      edges: [],
    })
  );
  return data;
}

/** A recorder for `onClipboard`, and a promise of its next result. */
function results() {
  const all: ClipboardResult[] = [];
  let waiting: ((r: ClipboardResult) => void) | null = null;
  return {
    all,
    onClipboard(r: ClipboardResult) {
      all.push(r);
      waiting?.(r);
      waiting = null;
    },
    next(): Promise<ClipboardResult> {
      return new Promise(resolve => {
        waiting = resolve;
      });
    },
  };
}

describe('onImport given to createEditor', () => {
  it('refuses a paste, which adds nothing and says so', async () => {
    const seen: string[] = [];
    const said = results();
    const { store } = await s.open(DOC, {
      onClipboard: said.onClipboard,
      onImport: ({ format }) => {
        seen.push(format);
        return false;
      },
    });
    const done = said.next();
    fire('paste', pastedNode());
    expect(await done).toMatchObject({
      operation: 'paste',
      status: 'refused',
      message: 'Nothing was pasted.',
    });
    expect(seen).toEqual(['json']);
    expect(store.getState().doc).toEqual(DOC);
    expect(store.getState().canUndo).toBe(false);
  });

  it('brings in the document it gives back', async () => {
    const said = results();
    const { store } = await s.open(DOC, {
      onClipboard: said.onClipboard,
      onImport: ({ doc }) => ({
        ...doc,
        nodes: doc.nodes.map(n => ({ ...n, label: `${n.label}!` })),
      }),
    });
    const done = said.next();
    fire('paste', pastedNode());
    expect(await done).toMatchObject({ operation: 'paste', status: 'ok' });
    expect(store.getState().doc.nodes.map(n => n.label)).toEqual([
      'A',
      'B',
      'P!',
    ]);
  });
});

describe('onExport given to createEditor', () => {
  it('refuses a cut, which deletes nothing and says so', async () => {
    const said = results();
    const { store } = await s.open(DOC, {
      onClipboard: said.onClipboard,
      onExport: () => false,
    });
    store.select(['a']);
    const data = new Data();
    fire('cut', data);
    expect(data.items.size).toBe(0);
    expect(store.getState().doc).toEqual(DOC);
    expect(said.all.map(r => [r.operation, r.status, r.message])).toEqual([
      ['cut', 'refused', 'Nothing was cut.'],
    ]);
  });
});
