/* A kind of a name of the host's own made from the library's sequence
   diagram: a document of it, and a region of it beside a plain sequence
   region, is laid out and drawn as a sequence diagram and edited by the
   host's kind, with its changes. */

import { describe, expect, it } from 'vitest';
import { layoutDoc } from '../../layout/layout-doc';
import { testSizes } from '../../layout/test-sizes';
import { asRegion } from '../../model/as-region';
import { directionsOf, editingOf } from '../../model/editing';
import type { DiagramDoc, Id } from '../../model/types';
import { runCommand } from '../../parts/commands';
import { renderDiagram } from '../../render';
import { createDiagramStore } from '../../store/store';
import type { KindCommands } from '../commands';
import { isSequenceCanvas, isSequenceRule } from '../find';
import { defineKind } from '../kind';
import { kindProblems } from '../problems';
import { unitHolding } from '../unit';
import { sequence } from './sequence';

/** A call flow: a sequence diagram with another word, a command of its
 *  own with a key, and no tail handle. */
const CALL_FLOW = defineKind({
  extends: sequence,
  name: 'custom:call-flow',
  label: 'Call flow',
  words: { tail: 'Wait' },
  commands: {
    hangUp: {
      run: ctx => {
        const last = ctx.unit.edges.at(-1);
        return last ? { ops: [{ op: 'remove', id: last.id }] } : { ops: [] };
      },
    },
  } satisfies KindCommands,
  keys: { 'Mod+H': 'hangUp' },
  handles: (ctx, thing) =>
    (sequence.handles?.(ctx, thing) ?? []).filter(h => h.name !== 'tail'),
});
const KINDS = [CALL_FLOW];

const PARTS = {
  nodes: [
    { id: 'a', label: 'Caller', shape: 'lifeline' as const },
    { id: 'b', label: 'Switch', shape: 'lifeline' as const },
    { id: 'c', label: 'Callee', shape: 'lifeline' as const },
  ],
  edges: [
    {
      id: 'm0',
      from: 'a',
      to: 'b',
      label: 'dial',
      variant: 'message' as const,
    },
    {
      id: 'm1',
      from: 'b',
      to: 'c',
      label: 'ring',
      variant: 'message' as const,
    },
  ],
};

const WHOLE: DiagramDoc = { version: 1, kind: 'custom:call-flow', ...PARTS };
const PLAIN: DiagramDoc = { version: 1, kind: 'sequence', ...PARTS };

/** A free canvas with a call flow region and a plain sequence region
 *  holding the same diagram, ids of the second ending in `2`. */
function canvas(): DiagramDoc {
  const two = (id: Id) => `${id}2`;
  return {
    version: 1,
    kind: 'free',
    nodes: [
      ...PARTS.nodes.map(n => ({ ...n, group: 'calls' })),
      ...PARTS.nodes.map(n => ({ ...n, id: two(n.id), group: 'seq' })),
    ],
    edges: [
      ...PARTS.edges,
      ...PARTS.edges.map(e => ({
        ...e,
        id: two(e.id),
        from: two(e.from),
        to: two(e.to),
      })),
    ],
    groups: [
      {
        id: 'calls',
        frame: false,
        x: 0,
        y: 0,
        layout: { name: 'custom:call-flow' },
      },
      { id: 'seq', frame: false, x: 0, y: 600, layout: { name: 'sequence' } },
    ],
  };
}

async function laid(doc: DiagramDoc) {
  const out = await layoutDoc(doc, testSizes(doc), { kinds: KINDS });
  if (!out.ok) throw new Error(out.reason);
  return out;
}

const order = (doc: DiagramDoc, group?: Id) =>
  doc.nodes.filter(n => n.group === group).map(n => n.id);

describe('a kind made from the sequence diagram', () => {
  it('has no problems and keeps the sequence layout', () => {
    expect(kindProblems(CALL_FLOW)).toEqual([]);
    expect(CALL_FLOW.layout).toBe('sequence');
    expect(isSequenceRule('custom:call-flow', KINDS)).toBe(true);
    expect(isSequenceRule('custom:call-flow', undefined)).toBe(false);
    expect(isSequenceRule('sequence', KINDS)).toBe(true);
    expect(
      isSequenceCanvas(
        { version: 1, kind: 'custom:call-flow', nodes: [], edges: [] },
        KINDS
      )
    ).toBe(true);
  });

  it('lays out a whole document of it as the library lays out its own', async () => {
    const mine = await laid(WHOLE);
    const ours = await laid(PLAIN);
    expect(mine.method).toBe('sequence');
    expect(mine.geometry.nodes).toEqual(ours.geometry.nodes);
    expect(mine.geometry.edges).toEqual(ours.geometry.edges);
  });

  it('lays out a region of it as a sequence region beside a plain one', async () => {
    const { geometry } = await laid(canvas());
    const box = (id: Id) => geometry.nodes.find(n => n.id === id);
    for (const id of ['a', 'b', 'c']) {
      const mine = box(id);
      const ours = box(`${id}2`);
      if (!mine || !ours) throw new Error(`${id} is not drawn`);
      // The same columns and tails, the second region 600 lower.
      expect(mine.stem).toBeDefined();
      expect(mine.stem).toBe(ours.stem);
      expect(mine.x).toBe(ours.x);
      expect(ours.y - mine.y).toBe(600);
    }
  });

  it('is drawn with its tails, in a region as in a whole document', async () => {
    for (const doc of [WHOLE, canvas()]) {
      const out = await renderDiagram(doc, { kinds: KINDS });
      if (out.status !== 'ok') throw new Error(out.status);
      const stems = out.svg.match(/data-drawsmith-part="stem"/g) ?? [];
      expect(stems).toHaveLength(doc.nodes.length);
    }
  });

  it('is edited as a sequence diagram under its own name', () => {
    const editing = editingOf(WHOLE, null, { kinds: KINDS });
    expect(editing).toEqual({
      byPosition: false,
      bySize: false,
      model: 'custom:call-flow',
      drawnAs: 'sequence',
      bends: false,
      ends: true,
    });
    const doc = canvas();
    expect(editingOf(doc, 'a', { kinds: KINDS }).model).toBe(
      'custom:call-flow'
    );
    expect(editingOf(doc, 'a2', { kinds: KINDS }).model).toBe('sequence');
    expect(directionsOf(doc, 'a', { kinds: KINDS }).offered).toEqual([
      'LR',
      'RL',
    ]);
  });

  it('finds its own units, never the plain sequence region', () => {
    const doc = canvas();
    expect(unitHolding(doc, KINDS, CALL_FLOW, ['m0'])?.region).toBe('calls');
    expect(unitHolding(doc, KINDS, CALL_FLOW, ['m02'])).toBeUndefined();
    expect(unitHolding(WHOLE, KINDS, CALL_FLOW, [])?.region).toBeNull();
  });

  it('runs the sequence commands in its region and in a whole document', () => {
    const store = createDiagramStore({ doc: canvas(), kinds: KINDS });
    runCommand(store, undefined, 'moveLifeline', { id: 'a', index: 2 });
    expect(order(store.getState().doc, 'calls')).toEqual(['b', 'c', 'a']);
    expect(order(store.getState().doc, 'seq')).toEqual(['a2', 'b2', 'c2']);
    runCommand(store, undefined, 'moveMessage', { id: 'm1', index: 0 });
    expect(store.getState().doc.edges.map(e => e.id)).toEqual([
      'm1',
      'm0',
      'm02',
      'm12',
    ]);
    const whole = createDiagramStore({ doc: WHOLE, kinds: KINDS });
    runCommand(whole, undefined, 'addMessage', {
      from: 'c',
      to: 'a',
      index: 2,
    });
    expect(whole.getState().doc.edges).toHaveLength(3);
    // Its own command runs in its unit.
    whole.select(['m0']);
    runCommand(whole, undefined, 'custom:call-flow/hangUp', {});
    expect(whole.getState().doc.edges).toHaveLength(2);
  });

  it('stays of its kind as a region on a free canvas, its places kept', () => {
    const placed: DiagramDoc = {
      ...WHOLE,
      nodes: WHOLE.nodes.map((n, i) => ({ ...n, x: i * 200, y: 0 })),
    };
    const made = asRegion(placed, { kinds: KINDS });
    expect(made.kind).toBe('free');
    expect(made.groups?.[0]?.layout?.name).toBe('custom:call-flow');
    expect(made.nodes.map(n => n.x)).toEqual([0, 200, 400]);
  });
});
