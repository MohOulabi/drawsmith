/* A kind's own rule for which lines may join its things: asked after the
   editor's `canConnect`, only about lines with an end in a unit of the
   kind, through the store's commands as through any other rule. */

import { describe, expect, it } from 'vitest';
import { connectRuleOf } from '../commands/connect-rule';
import { connect } from '../commands/elements';
import type { CanConnect, CanConnectQuestion } from '../commands/policy';
import { askCanConnect } from '../commands/policy';
import type { DiagramDoc } from '../model/types';
import { kindCommandProblems } from '../parts/commands';
import { createDiagramStore } from '../store/store';
import { defineKind, type Kind } from './kind';

/** A kind whose lines never go back to a node above. */
const DOWNHILL: Kind = defineKind({
  name: 'custom:downhill',
  canConnect: (({ from, to, doc }: CanConnectQuestion) => {
    const y = (id: string) => doc.nodes.find(n => n.id === id)?.y ?? 0;
    return y(to.id) > y(from.id) || { allowed: false, reason: 'uphill' };
  }) satisfies CanConnect,
});

/** Two nodes in a group of the kind and two loose ones beside it. */
function canvas(): DiagramDoc {
  return {
    version: 1,
    nodes: [
      { id: 'top', label: 'Top', x: 0, y: 0, w: 80, h: 40, group: 'hill' },
      { id: 'low', label: 'Low', x: 0, y: 100, w: 80, h: 40, group: 'hill' },
      { id: 'a', label: 'A', x: 300, y: 100, w: 80, h: 40 },
      { id: 'b', label: 'B', x: 300, y: 0, w: 80, h: 40 },
    ],
    edges: [],
    groups: [{ id: 'hill', frame: false, layout: { name: 'custom:downhill' } }],
  };
}

/** A question about a new line from `from` to `to`. */
function ask(doc: DiagramDoc, from: string, to: string): CanConnectQuestion {
  return { from: { id: from }, to: { id: to }, dragging: 'to', doc };
}

describe("a kind's canConnect", () => {
  it('is asked about lines with an end in its unit, and only those', () => {
    const rule = connectRuleOf(undefined, [DOWNHILL]) as CanConnect;
    const doc = canvas();
    expect(askCanConnect(rule, ask(doc, 'top', 'low'))).toBe(true);
    expect(askCanConnect(rule, ask(doc, 'low', 'top'))).toBe('uphill');
    // One end in the unit is enough.
    expect(askCanConnect(rule, ask(doc, 'low', 'b'))).toBe('uphill');
    // Loose things on the canvas are not the kind's to judge.
    expect(askCanConnect(rule, ask(doc, 'a', 'b'))).toBe(true);
  });

  it("comes after the editor's own rule, the first no winning", () => {
    const own: CanConnect = ({ to }) =>
      to.id === 'low' ? { allowed: false, reason: 'closed' } : true;
    const rule = connectRuleOf(own, [DOWNHILL]) as CanConnect;
    const doc = canvas();
    expect(askCanConnect(rule, ask(doc, 'top', 'low'))).toBe('closed');
    expect(askCanConnect(rule, ask(doc, 'low', 'top'))).toBe('uphill');
  });

  it('is the same function for the same rule and list, and nothing without one', () => {
    const kinds = [DOWNHILL];
    const own: CanConnect = () => true;
    expect(connectRuleOf(own, kinds)).toBe(connectRuleOf(own, kinds));
    expect(connectRuleOf(own, kinds)).not.toBe(connectRuleOf(undefined, kinds));
    const plain = [defineKind({ name: 'custom:plain' })];
    expect(connectRuleOf(undefined, plain)).toBeUndefined();
    expect(connectRuleOf(own, plain)).toBe(own);
    expect(connectRuleOf(undefined, undefined)).toBeUndefined();
  });

  it('counts one that throws as yes', () => {
    const throwing = defineKind({
      name: 'custom:throwing',
      canConnect: () => {
        throw new Error('no answer');
      },
    });
    const doc: DiagramDoc = { ...canvas(), kind: 'custom:throwing' };
    const rule = connectRuleOf(undefined, [throwing]) as CanConnect;
    expect(askCanConnect(rule, ask(doc, 'a', 'b'))).toBe(true);
  });

  it("refuses a store's connect, with the kind's reason", () => {
    const store = createDiagramStore({ doc: canvas(), kinds: [DOWNHILL] });
    const lines = () => store.getState().doc.edges.length;
    store.run(connect, { from: 'low', to: 'top' });
    expect(lines()).toBe(0);
    store.run(connect, { from: 'top', to: 'low' });
    expect(lines()).toBe(1);
    store.run(connect, { from: 'b', to: 'a' });
    expect(lines()).toBe(2);
  });

  it('is checked with the commands', () => {
    const bad = { name: 'custom:bad', canConnect: 'yes' } as unknown as Kind;
    expect(kindCommandProblems(bad)).toEqual([
      'canConnect must be a function from a line to whether it may be made',
    ]);
    expect(kindCommandProblems(DOWNHILL)).toEqual([]);
  });
});
