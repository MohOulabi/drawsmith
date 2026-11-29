/* Fit to contents in the registry's inspector and menus, imported from
   the registry's source as a host's copy runs it: which frames it is
   offered for, and that it takes their stored bounds off as one undo step.
   Type-checked against the registry's own types (tsconfig.registry.json). */

import type { DiagramDoc } from '@drawsmith/core';
import { createDiagramStore } from '@drawsmith/core/edit';
import { describe, expect, it } from 'vitest';
import { fitToContents, framesWithBounds } from '@/components/editor/arrange';
import { EDITOR_LABELS } from '@/components/editor/labels';
import { EDITOR_LABELS_AR } from '@/components/editor/labels-ar';

/** A frame resized by hand beside every kind Fit to contents leaves
 *  alone. */
const DOC: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'a', label: 'A', x: 40, y: 60, group: 'sized' },
    { id: 'b', label: 'B', x: 240, y: 60, group: 'sized' },
    { id: 'c', label: 'C', group: 'stacked' },
    { id: 'd', label: 'D', x: 40, y: 400, group: 'locked' },
    { id: 'e', label: 'E', x: 240, y: 400, group: 'plain' },
    { id: 'f', label: 'F', x: 440, y: 400, group: 'fitted' },
  ],
  edges: [],
  groups: [
    { id: 'sized', label: 'Sized', x: 0, y: 0, w: 600, h: 300 },
    { id: 'empty', label: 'Empty', x: 700, y: 0, w: 200, h: 100 },
    {
      id: 'stacked',
      label: 'Stack',
      layout: { name: 'stack' },
      x: 700,
      y: 200,
    },
    { id: 'locked', label: 'Locked', locked: true, x: 0, y: 360, w: 180 },
    { id: 'plain', frame: false, x: 200, y: 360, w: 180, h: 100 },
    { id: 'fitted', label: 'Fitted' },
  ],
};

const ALL = (DOC.groups ?? []).map(g => g.id);

describe('Fit to contents', () => {
  it('is offered only for a drawn frame with members and bounds of its own', () => {
    expect(framesWithBounds(DOC, ALL)).toEqual(['sized']);
    // Nodes and lines in the selection are passed over.
    expect(framesWithBounds(DOC, ['a', 'sized', 'nothing'])).toEqual(['sized']);
  });

  it('takes the bounds off as one undo step, which gives them back', () => {
    const store = createDiagramStore({ doc: DOC });
    fitToContents(store, ['sized'], EDITOR_LABELS.fitToContents);
    const sized = store.getState().doc.groups?.find(g => g.id === 'sized');
    expect(sized).toEqual({ id: 'sized', label: 'Sized' });
    expect(framesWithBounds(store.getState().doc, ALL)).toEqual([]);
    const { undo } = store.getState().history;
    expect(undo).toHaveLength(1);
    expect(undo[0]?.name.label).toBe('Fit to contents');
    store.undo();
    expect(store.getState().doc.groups).toEqual(DOC.groups);
  });

  it('makes one step for several frames', () => {
    const doc: DiagramDoc = {
      ...DOC,
      groups: [
        ...(DOC.groups ?? []),
        { id: 'more', label: 'More', x: 0, y: 600, w: 400, h: 200 },
      ],
      nodes: [
        ...DOC.nodes,
        { id: 'g', label: 'G', x: 40, y: 640, group: 'more' },
      ],
    };
    const store = createDiagramStore({ doc });
    const frames = framesWithBounds(doc, ['sized', 'more']);
    expect(frames).toEqual(['sized', 'more']);
    fitToContents(store, frames, EDITOR_LABELS_AR.fitToContents);
    expect(framesWithBounds(store.getState().doc, frames)).toEqual([]);
    expect(store.getState().history.undo).toHaveLength(1);
    expect(store.getState().history.undo[0]?.name.label).toBe('ملاءمة المحتوى');
  });

  it('changes nothing while resizing is off', () => {
    const store = createDiagramStore({
      doc: DOC,
      abilities: { resize: false, move: false },
    });
    fitToContents(store, ['sized'], EDITOR_LABELS.fitToContents);
    expect(store.getState().doc.groups).toEqual(DOC.groups);
    expect(store.getState().history.undo).toHaveLength(0);
  });
});
