/* A host's kind made from the library's sequence diagram or mind map is
   one everywhere a document or a region is asked what it draws: in the
   words that tell it, in the document its region is laid out as, and in
   the commands that treat a sequence diagram's nodes apart. */

import { describe, expect, it } from 'vitest';
import { describeDoc } from '../../describe/describe';
import { regionParts } from '../../describe/parts';
import { testSizes } from '../../layout/test-sizes';
import { regionDoc } from '../../model/region-doc';
import type {
  DiagramDoc,
  DiagramNode,
  GroupLayoutName,
} from '../../model/types';
import { runCommand } from '../../parts/commands';
import { createDiagramStore } from '../../store/store';
import { ruleDrawnAs } from '../find';
import { defineKind } from '../kind';
import { mindMap } from './mind-map';
import { sequence } from './sequence';

const CALL_FLOW = defineKind({
  extends: sequence,
  name: 'custom:call-flow',
  label: 'Call flow',
});
const IDEAS = defineKind({ extends: mindMap, name: 'custom:ideas' });
const KINDS = [CALL_FLOW, IDEAS];

const LIFELINES: DiagramNode[] = [
  { id: 'a', label: 'Caller', shape: 'lifeline' },
  { id: 'b', label: 'Switch', shape: 'lifeline' },
];
const MESSAGE = {
  id: 'm0',
  from: 'a',
  to: 'b',
  label: 'dial',
  variant: 'message' as const,
};
const TOPICS: DiagramNode[] = [
  { id: 'r', label: 'Plan' },
  { id: 't', label: 'Goals' },
];

/** A free canvas holding one region of `rule` with the lifelines and a
 *  message, or with two topics for a mind map. */
function canvasOf(rule: GroupLayoutName): DiagramDoc {
  const map = rule === 'radial' || rule === 'custom:ideas';
  const nodes = map ? TOPICS : LIFELINES;
  return {
    version: 1,
    kind: 'free',
    nodes: nodes.map(n => ({ ...n, group: 'g' })),
    edges: map ? [{ id: 'e0', from: 'r', to: 't' }] : [MESSAGE],
    groups: [{ id: 'g', frame: false, x: 0, y: 0, layout: { name: rule } }],
  };
}

describe('a region of a kind made from a built-in one', () => {
  it.each<[GroupLayoutName, string]>([
    ['custom:call-flow', 'sequence'],
    ['custom:ideas', 'mindmap'],
  ])('%s is told as the kind it is made from', (rule, kind) => {
    expect(regionParts(canvasOf(rule), KINDS).parts[0]?.doc.kind).toBe(kind);
    // Beside a node of the canvas's own, the canvas names the region by
    // what it draws, as it names the library's own.
    const beside = (doc: DiagramDoc): DiagramDoc => ({
      ...doc,
      nodes: [...doc.nodes, { id: 'x', label: 'X' }],
    });
    const plain = rule === 'custom:call-flow' ? 'sequence' : 'radial';
    expect(describeDoc(beside(canvasOf(rule)), { kinds: KINDS }).summary).toBe(
      describeDoc(beside(canvasOf(plain))).summary
    );
  });

  it.each<[GroupLayoutName, string]>([
    ['custom:call-flow', 'sequence'],
    ['custom:ideas', 'mindmap'],
  ])(
    '%s is laid out as a document of the kind it is made from, by the rule it draws as',
    (rule, kind) => {
      const doc = canvasOf(rule);
      const drawn = ruleDrawnAs(rule, KINDS) as GroupLayoutName;
      const own = regionDoc(doc, 'g', testSizes(doc), new Map(), drawn);
      expect(own?.doc.kind).toBe(kind);
    }
  );
});

describe('a whole document of a kind made from the sequence diagram', () => {
  /** A call flow with nothing but two notes yet: no lifeline or message
   *  says what it is, its kind does. */
  const NOTES: DiagramDoc = {
    version: 1,
    kind: 'custom:call-flow',
    nodes: [
      { id: 'n1', label: 'One', shape: 'note', x: 0, y: 0, w: 80, h: 40 },
      { id: 'n2', label: 'Two', shape: 'note', x: 400, y: 0, w: 80, h: 40 },
    ],
    edges: [],
  };

  it('keeps its nodes out of the backdrop, as a sequence diagram does', () => {
    const store = createDiagramStore({ doc: NOTES, kinds: KINDS });
    runCommand(store, undefined, 'setBackdrop', { ids: ['n1'] });
    expect(store.getState().doc.nodes[0]?.backdrop).toBeUndefined();
  });

  it('steps a node one place forward, as a sequence diagram does', () => {
    const store = createDiagramStore({ doc: NOTES, kinds: KINDS });
    runCommand(store, undefined, 'bringForward', { ids: ['n1'] });
    expect(store.getState().doc.nodes.map(n => n.id)).toEqual(['n2', 'n1']);
    const plain = createDiagramStore({
      doc: { ...NOTES, kind: 'sequence' },
    });
    runCommand(plain, undefined, 'bringForward', { ids: ['n1'] });
    expect(plain.getState().doc.nodes.map(n => n.id)).toEqual(['n2', 'n1']);
  });
});
