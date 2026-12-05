// @vitest-environment happy-dom
/* A kind's keys beyond the selection's own unit: with nothing selected
   they reach the only unit of the kind, an arrow bound to a command that
   only selects walks between its things, and Escape then Tab leaves a
   kind that binds Tab. */

import type { DiagramDoc } from '@drawsmith/core';
import { defineKind } from '@drawsmith/core';
import type { KindCommand } from '@drawsmith/core/edit';
import { describe, expect, it } from 'vitest';
import {
  EDITED_TIMELINE,
  timelineDoc,
} from '../../../core/src/kinds/test-timeline';
import { setUpSessions } from './test-session';

const s = setUpSessions();

/** Selects the event `by` places after the selected one, or the first
 *  event with nothing selected. It changes nothing in the document. */
const step = (by: number): KindCommand => ({
  run({ unit }) {
    const at = unit.nodes.findIndex(n => n.id === unit.selection[0]);
    const to = at < 0 ? unit.nodes[0] : unit.nodes[at + by];
    return { ops: [], ...(to ? { select: [to.id] } : {}) };
  },
});

/** The timeline with arrows that walk its events and Tab adding one. */
const WALKED = defineKind({
  extends: EDITED_TIMELINE,
  name: EDITED_TIMELINE.name,
  commands: { next: step(1), previous: step(-1) },
  keys: { ArrowRight: 'next', ArrowLeft: 'previous', Tab: 'addAfter' },
});
const KINDS = [WALKED];

/** Two boxes on a free canvas beside `count` timelines held by groups. */
function canvas(count = 1): DiagramDoc {
  const events = timelineDoc();
  const lines = Array.from({ length: count }, (_, i) => `line${i}`);
  return {
    version: 1,
    nodes: [
      { id: 'a', label: 'A', x: 0, y: 300, w: 100, h: 40 },
      { id: 'b', label: 'B', x: 0, y: 400, w: 100, h: 40 },
      ...lines.flatMap((line, i) =>
        events.nodes.map(n => ({ ...n, id: `${n.id}${i}`, group: line }))
      ),
    ],
    edges: [
      { id: 'ab', from: 'a', to: 'b' },
      ...lines.flatMap((_, i) =>
        events.edges.map(e => ({
          ...e,
          id: `${e.id}${i}`,
          from: `${e.from}${i}`,
          to: `${e.to}${i}`,
        }))
      ),
    ],
    groups: lines.map((id, i) => ({
      id,
      frame: false,
      x: 0,
      y: i * 120,
      layout: { name: 'custom:timeline' },
    })),
  };
}

function keyDown(k: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const e = new KeyboardEvent('keydown', {
    key: k,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  s.svg().dispatchEvent(e);
  return e;
}

describe("a kind's keys with nothing selected", () => {
  it('reach the document when it is of the kind', async () => {
    const { store } = await s.open(timelineDoc(), { kinds: KINDS });
    expect(keyDown('ArrowRight').defaultPrevented).toBe(true);
    expect(store.getState().selection).toEqual(['founded']);
  });

  it('reach the only unit of the kind on a plain canvas', async () => {
    const { store } = await s.open(canvas(), { kinds: KINDS });
    expect(keyDown('ArrowRight').defaultPrevented).toBe(true);
    expect(store.getState().selection).toEqual(['founded0']);
  });

  it('reach nothing when the canvas holds two units of it', async () => {
    const { store } = await s.open(canvas(2), { kinds: KINDS });
    keyDown('ArrowRight');
    expect(store.getState().selection).toEqual([]);
  });

  it('are not the keys of a selection outside the unit', async () => {
    const { store } = await s.open(canvas(), { kinds: KINDS });
    store.select(['a']);
    keyDown('Tab');
    expect(store.getState().doc.nodes).toHaveLength(5);
    expect(store.getState().selection).toEqual(['a']);
  });
});

describe('an arrow a kind binds to a command that only selects', () => {
  it('walks between its things and leaves no undo step', async () => {
    const { store } = await s.open(timelineDoc(), { kinds: KINDS });
    const doc = store.getState().doc;
    store.select(['founded']);
    keyDown('ArrowRight');
    expect(store.getState().selection).toEqual(['launch']);
    keyDown('ArrowRight');
    expect(store.getState().selection).toEqual(['today']);
    // Past the end it stays.
    keyDown('ArrowRight');
    expect(store.getState().selection).toEqual(['today']);
    keyDown('ArrowLeft');
    expect(store.getState().selection).toEqual(['launch']);
    expect(store.getState().doc).toBe(doc);
    expect(store.getState().canUndo).toBe(false);
  });

  it('walks inside the unit that holds the selection', async () => {
    const { store } = await s.open(canvas(2), { kinds: KINDS });
    store.select(['launch1']);
    keyDown('ArrowRight');
    expect(store.getState().selection).toEqual(['today1']);
  });
});

describe('Tab in a kind that binds it', () => {
  it('is the kind’s', async () => {
    const { store } = await s.open(timelineDoc(), { kinds: KINDS });
    store.select(['today']);
    expect(keyDown('Tab').defaultPrevented).toBe(true);
    expect(store.getState().doc.nodes).toHaveLength(4);
  });

  it('leaves the canvas after Escape', async () => {
    const { store } = await s.open(timelineDoc(), { kinds: KINDS });
    store.select(['today']);
    keyDown('Escape');
    const tab = keyDown('Tab');
    expect(tab.defaultPrevented).toBe(false);
    expect(store.getState().doc.nodes).toHaveLength(3);
  });

  it('is the kind’s again once something is chosen after Escape', async () => {
    const { store } = await s.open(timelineDoc(), { kinds: KINDS });
    store.select(['today']);
    keyDown('Escape');
    store.select(['launch']);
    expect(keyDown('Tab').defaultPrevented).toBe(true);
    expect(store.getState().doc.nodes).toHaveLength(4);
  });

  it('leaves Tab to the page in a kind that does not bind it', async () => {
    const { store } = await s.open(timelineDoc(), {
      kinds: [EDITED_TIMELINE],
    });
    store.select(['today']);
    expect(keyDown('Tab').defaultPrevented).toBe(false);
    keyDown('Escape');
    expect(keyDown('Tab').defaultPrevented).toBe(false);
    expect(store.getState().doc.nodes).toHaveLength(3);
  });
});
