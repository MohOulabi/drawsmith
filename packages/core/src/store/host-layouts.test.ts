/* What the host says about layout, held by the store: commands answer for
   the layout a document is drawn with, a host's own or its default. */

import { describe, expect, it } from 'vitest';

import { setLayout } from '../commands/document';
import { setWaypoints } from '../commands/geometry';
import { placesByPosition } from '../commands/model';
import type { DiagramDoc } from '../model/types';
import type { LayoutEngine } from '../parts/layouts';
import { type ApplyResult, createDiagramStore } from './store';

/** Whether a run changed the document. */
function changed(r: ApplyResult): boolean {
  return r.ok && r.changed;
}

const DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  nodes: [
    { id: 'a', x: 0, y: 0, w: 100, h: 40 },
    { id: 'b', x: 300, y: 200, w: 100, h: 40 },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b' }],
};

const run: LayoutEngine['run'] = async doc => ({ doc });
/** A layout that sets every place and draws every line itself. */
const FIXED: LayoutEngine = {
  name: 'custom:fixed',
  editing: { byPosition: false, bends: false },
  run,
};
const BEND = { id: 'ab', waypoints: [{ x: 150, y: 20 }] };

describe('a store that holds the host’s layouts', () => {
  it('takes them when made and again in place', () => {
    const store = createDiagramStore({ doc: DOC });
    expect(store.getState().layouts).toBeUndefined();
    let heard = 0;
    store.subscribe(() => heard++);
    const layouts = [FIXED];
    store.setLayouts({ layouts, defaultLayout: { flowchart: 'custom:fixed' } });
    expect(heard).toBe(1);
    expect(store.getState().layouts).toBe(layouts);
    // The same list and a default that says the same change nothing.
    const held = store.getState().defaultLayout;
    store.setLayouts({ layouts, defaultLayout: { flowchart: 'custom:fixed' } });
    expect(heard).toBe(1);
    expect(store.getState().defaultLayout).toBe(held);
    store.setLayouts({ layouts });
    expect(heard).toBe(2);
    expect(store.getState().defaultLayout).toBeUndefined();
  });

  it('keeps commands to what the layout keeps', () => {
    const plain = createDiagramStore({ doc: DOC });
    expect(changed(plain.run(setWaypoints, BEND))).toBe(true);
    const store = createDiagramStore({
      doc: DOC,
      layouts: [FIXED],
      defaultLayout: 'custom:fixed',
    });
    // The layout draws every line, so no bend is set.
    expect(changed(store.run(setWaypoints, BEND))).toBe(false);
    expect(placesByPosition(DOC, null, store.getState())).toBe(false);
    // A document that names another layout is edited as that one is.
    store.run(setLayout, { layout: 'layered' });
    expect(store.getState().doc.layout).toBe('layered');
    expect(changed(store.run(setWaypoints, BEND))).toBe(true);
    expect(placesByPosition(store.getState().doc, null, store.getState())).toBe(
      true
    );
  });

  it('writes the host’s default as no layout at all', () => {
    const store = createDiagramStore({
      doc: { ...DOC, layout: 'tree' },
      layouts: [FIXED],
      defaultLayout: 'custom:fixed',
    });
    store.run(setLayout, { layout: 'custom:fixed' });
    expect(store.getState().doc.layout).toBeUndefined();
    // Without the default, the engine's own choice is what goes unwritten.
    const own = createDiagramStore({ doc: { ...DOC, layout: 'tree' } });
    own.run(setLayout, { layout: 'layered' });
    expect(own.getState().doc.layout).toBeUndefined();
    own.run(setLayout, { layout: 'custom:fixed' });
    expect(own.getState().doc.layout).toBe('custom:fixed');
  });
});
