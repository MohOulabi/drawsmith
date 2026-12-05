/* Whether a kind's things on a free canvas are one unit (`Kind.grouped`):
   what the checker takes, and what making a region, ungrouping and
   pasting do with it. */

import { describe, expect, it } from 'vitest';
import { paste } from '../commands/insert';
import { contextFor } from '../commands/model';
import { ungroup } from '../commands/structure';
import { asRegion } from '../model/as-region';
import type { DiagramDoc } from '../model/types';
import { defineKind, type Kind } from './kind';
import { kindProblems } from './problems';
import { TIMELINE, timelineDoc } from './test-timeline';

const ALWAYS = defineKind({
  extends: TIMELINE,
  name: TIMELINE.name,
  grouped: 'always',
});

/** A kind laid out layered, whose places people give. */
const LOOSE: Kind = defineKind({
  name: 'custom:board',
  layout: 'layered',
  grouped: 'never',
});

/** A timeline held by a region beside a box on a free canvas. */
function canvas(): DiagramDoc {
  const line = timelineDoc();
  return {
    version: 1,
    nodes: [
      { id: 'a', label: 'A', x: 0, y: 300, w: 100, h: 40 },
      ...line.nodes.map(n => ({ ...n, group: 'region:1' })),
    ],
    edges: line.edges,
    groups: [
      { id: 'region:1', frame: false, layout: { name: 'custom:timeline' } },
    ],
  };
}

describe('grouped on a kind', () => {
  it('is taken as always or never, with a layout that agrees', () => {
    expect(kindProblems(ALWAYS)).toEqual([]);
    expect(kindProblems(LOOSE)).toEqual([]);
    expect(
      kindProblems(defineKind({ name: 'custom:map', layout: 'radial' }))
    ).toEqual([]);
  });

  it('refuses never with a layout that sets every place', () => {
    const never = defineKind({
      extends: TIMELINE,
      name: TIMELINE.name,
      grouped: 'never',
    });
    expect(kindProblems(never)).toEqual([
      "grouped 'never' cannot be given with a layout that sets every place (layout 'radial', or editing.byPosition false): its things could not stand loose on the canvas",
    ]);
    const map = defineKind({
      name: 'custom:map',
      layout: 'radial',
      grouped: 'never',
    });
    expect(kindProblems(map)).toHaveLength(1);
    // A kind that says its places count may be laid out radially and
    // still stand loose.
    const placed = defineKind({
      name: 'custom:map',
      layout: 'radial',
      editing: { byPosition: true },
      grouped: 'never',
    });
    expect(kindProblems(placed)).toEqual([]);
  });

  it('refuses always where no layout sets every place, and any other word', () => {
    const always = defineKind({ ...LOOSE, grouped: 'always' });
    expect(kindProblems(always)).toEqual([
      "grouped 'always' needs a layout that sets every place (layout 'radial', or editing.byPosition false): a region places what it holds",
    ]);
    const odd = { ...TIMELINE, grouped: 'optional' } as unknown as Kind;
    expect(kindProblems(odd)).toEqual(["grouped must be 'always' or 'never'"]);
  });

  it('makes a document of an always kind one region, as one that says nothing', () => {
    for (const kinds of [[ALWAYS], [TIMELINE]]) {
      const doc = asRegion(timelineDoc(), { kinds });
      expect(doc.kind).toBe('free');
      expect(doc.groups).toEqual([
        { id: 'region:1', frame: false, layout: { name: 'custom:timeline' } },
      ]);
    }
  });

  it('leaves a document of a never kind loose', () => {
    const doc: DiagramDoc = {
      version: 1,
      kind: 'custom:board',
      nodes: [{ id: 'a', label: 'A', x: 0, y: 0 }],
      edges: [],
    };
    expect(asRegion(doc, { kinds: [LOOSE] })).toBe(doc);
  });

  it('keeps a region of an always kind whole when it is ungrouped', () => {
    const doc = canvas();
    const kept = ungroup(contextFor(doc, { kinds: [ALWAYS] }), {
      ids: ['region:1'],
    });
    expect(kept.ops).toEqual([]);
    // From a member, too: the region round it stays.
    const fromMember = ungroup(
      contextFor(doc, { kinds: [ALWAYS], selection: ['launch'] }),
      {}
    );
    expect(fromMember.ops).toEqual([]);
    // A kind that says nothing may be taken apart, as before.
    const taken = ungroup(contextFor(doc, { kinds: [TIMELINE] }), {
      ids: ['region:1'],
    });
    expect(taken.ops).toEqual([{ op: 'ungroup', id: 'region:1' }]);
  });

  it('pastes what a region of a never kind held without the region', () => {
    const doc: DiagramDoc = { version: 1, nodes: [], edges: [] };
    const out = paste(contextFor(doc, { kinds: [LOOSE] }), {
      elements: {
        nodes: [
          { id: 'p', label: 'P', x: 0, y: 0, group: 'r' },
          { id: 'q', label: 'Q', x: 0, y: 80, group: 'inner' },
        ],
        edges: [],
        groups: [
          { id: 'r', frame: false, layout: { name: 'custom:board' } },
          { id: 'inner', label: 'Inner', group: 'r' },
        ],
      },
      offset: { x: 0, y: 0 },
      keepIds: true,
    });
    const added = out.ops.flatMap(op =>
      op.op === 'add' ? [op.node ?? op.group] : []
    );
    expect(added.map(el => [el?.id, el?.group])).toEqual([
      ['inner', undefined],
      ['p', undefined],
      ['q', 'inner'],
    ]);
  });
});
