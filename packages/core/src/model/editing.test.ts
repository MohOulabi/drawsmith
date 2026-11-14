import { describe, expect, it } from 'vitest';

import { placesByPosition } from '../commands/model';
import { DIAGRAM_KINDS, LAYOUTS } from './constants';
import { type DocEditing, editingOf } from './editing';
import type { DiagramDoc, DiagramKind, LayoutName } from './types';

/* Two nodes and a line between them, of `kind` and with `layout`; an
   org chart with two lines into one node (`fan`) is not a forest. */
function doc(
  kind: DiagramKind | undefined,
  layout: LayoutName | undefined,
  fan = false
): DiagramDoc {
  return {
    version: 1,
    ...(kind ? { kind } : {}),
    ...(layout ? { layout } : {}),
    nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
    edges: [
      { id: 'ab', from: 'a', to: 'b' },
      ...(fan ? [{ id: 'cb', from: 'c', to: 'b' }] : []),
    ],
  };
}

const PLAIN: DocEditing = { byPosition: true, model: null, bends: true };
const TREE: DocEditing = { byPosition: true, model: null, bends: false };
const MIND_MAP: DocEditing = {
  byPosition: false,
  model: 'mindmap',
  bends: false,
};
const SEQUENCE: DocEditing = {
  byPosition: false,
  model: 'sequence',
  bends: false,
};

describe('editingOf', () => {
  it('reads a sequence diagram by its kind, a lifeline or a message', () => {
    for (const layout of [undefined, ...LAYOUTS, 'custom:lanes'] as const)
      expect(editingOf(doc('sequence', layout))).toEqual(SEQUENCE);
    const lifeline = doc('flowchart', undefined);
    lifeline.nodes[0] = { id: 'a', shape: 'lifeline' };
    expect(editingOf(lifeline)).toEqual(SEQUENCE);
    const message = doc(undefined, 'radial');
    message.edges[0] = { id: 'ab', from: 'a', to: 'b', variant: 'message' };
    expect(editingOf(message)).toEqual(SEQUENCE);
  });

  it('reads every other document by its layout', () => {
    for (const kind of DIAGRAM_KINDS) {
      if (kind === 'sequence') continue;
      expect(editingOf(doc(kind, 'layered'))).toEqual(PLAIN);
      expect(editingOf(doc(kind, 'radial'))).toEqual(MIND_MAP);
      expect(editingOf(doc(kind, 'tree'))).toEqual(TREE);
      expect(editingOf(doc(kind, 'custom:lanes'))).toEqual({
        byPosition: true,
        model: 'custom:lanes',
        bends: true,
      });
    }
  });

  it('takes the layout a kind implies when the document names none', () => {
    expect(editingOf(doc('mindmap', undefined))).toEqual(MIND_MAP);
    expect(editingOf(doc('org', undefined))).toEqual(TREE);
    expect(editingOf(doc('org', undefined, true))).toEqual(PLAIN);
    for (const kind of [
      undefined,
      'flowchart',
      'class',
      'er',
      'state',
      'network',
      'free',
    ] as const)
      expect(editingOf(doc(kind, undefined))).toEqual(PLAIN);
  });

  it('is what placesByPosition answers', () => {
    for (const kind of [undefined, ...DIAGRAM_KINDS])
      for (const layout of [undefined, ...LAYOUTS] as const) {
        const d = doc(kind, layout);
        expect(placesByPosition(d)).toBe(editingOf(d).byPosition);
      }
  });
});
