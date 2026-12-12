import { describe, expect, it } from 'vitest';

import { placesByPosition } from '../commands/model';
import { BUILTIN_KINDS, BUILTIN_LAYOUTS } from './constants';
import { type DocEditing, editingOf } from './editing';
import type { BuiltinKind, DiagramDoc, LayoutName } from './types';

/* Two nodes and a line between them, of `kind` and with `layout`; an
   org chart with two lines into one node (`fan`) is not a forest. */
function doc(
  kind: BuiltinKind | undefined,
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

const PLAIN: DocEditing = {
  byPosition: true,
  bySize: true,
  model: null,
  drawnAs: null,
  bends: true,
  ends: true,
};
const MIND_MAP: DocEditing = {
  byPosition: false,
  bySize: false,
  model: 'mindmap',
  drawnAs: 'mindmap',
  bends: false,
  ends: false,
};
const SEQUENCE: DocEditing = {
  byPosition: false,
  bySize: false,
  model: 'sequence',
  drawnAs: 'sequence',
  bends: false,
  ends: true,
};

describe('editingOf', () => {
  it('reads a sequence diagram by its kind, a lifeline or a message', () => {
    for (const layout of [
      undefined,
      ...BUILTIN_LAYOUTS,
      'custom:lanes',
    ] as const)
      expect(editingOf(doc('sequence', layout), null)).toEqual(SEQUENCE);
    const lifeline = doc('flowchart', undefined);
    lifeline.nodes[0] = { id: 'a', shape: 'lifeline' };
    expect(editingOf(lifeline, null)).toEqual(SEQUENCE);
    const message = doc(undefined, 'radial');
    message.edges[0] = { id: 'ab', from: 'a', to: 'b', variant: 'message' };
    expect(editingOf(message, null)).toEqual(SEQUENCE);
  });

  it('reads every other document by its layout', () => {
    for (const kind of BUILTIN_KINDS) {
      if (kind === 'sequence') continue;
      expect(editingOf(doc(kind, 'layered'), null)).toEqual(PLAIN);
      expect(editingOf(doc(kind, 'radial'), null)).toEqual(MIND_MAP);
      // A tree is edited as a plain diagram is, bends and all.
      expect(editingOf(doc(kind, 'tree'), null)).toEqual(PLAIN);
      expect(editingOf(doc(kind, 'custom:lanes'), null)).toEqual({
        byPosition: true,
        bySize: true,
        model: 'custom:lanes',
        drawnAs: null,
        bends: true,
        ends: true,
      });
    }
  });

  it('takes the layout a kind implies when the document names none', () => {
    expect(editingOf(doc('mindmap', undefined), null)).toEqual(MIND_MAP);
    expect(editingOf(doc('org', undefined), null)).toEqual(PLAIN);
    expect(editingOf(doc('org', undefined, true), null)).toEqual(PLAIN);
    for (const kind of [
      undefined,
      'flowchart',
      'class',
      'er',
      'state',
      'network',
      'free',
    ] as const)
      expect(editingOf(doc(kind, undefined), null)).toEqual(PLAIN);
  });

  it('is what placesByPosition answers', () => {
    for (const kind of [undefined, ...BUILTIN_KINDS])
      for (const layout of [undefined, ...BUILTIN_LAYOUTS] as const) {
        const d = doc(kind, layout);
        expect(placesByPosition(d, null)).toBe(editingOf(d, null).byPosition);
      }
  });
});
