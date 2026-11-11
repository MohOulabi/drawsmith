import { describe, expect, it } from 'vitest';

import { LIMITS } from '../model/constants';
import type { DiagramDoc } from '../model/types';
import { here, listFiles, readText } from '../schema/test-files';
import { validateDoc } from '../schema/validate';
import { coerceDoc } from './coerce';

/* The id rules, case by case. */

function coerce(input: unknown): { doc: DiagramDoc; notes: string[] } {
  const result = coerceDoc(input);
  expect(validateDoc(result.doc).ok).toBe(true);
  return {
    doc: result.doc,
    notes: result.notes.map(n => `${n.path} ${n.code}`),
  };
}

const nodeIds = (d: DiagramDoc) => d.nodes.map(n => n.id);
const edgeIds = (d: DiagramDoc) => d.edges.map(e => e.id);
const ends = (d: DiagramDoc) => d.edges.map(e => `${e.from}>${e.to}`);

describe('ids', () => {
  it('authored ids are kept verbatim, whatever they look like', () => {
    const { doc, notes } = coerce({
      nodes: [{ id: 'api' }, { id: 'node2' }, { id: 'db' }, { id: 'e1' }],
      edges: [
        { id: 'link1', from: 'api', to: 'db' },
        { id: 'n_0', from: 'e1', to: 'node2' },
      ],
    });
    expect(nodeIds(doc)).toEqual(['api', 'node2', 'db', 'e1']);
    expect(edgeIds(doc)).toEqual(['link1', 'n_0']);
    expect(ends(doc)).toEqual(['api>db', 'e1>node2']);
    expect(notes).toEqual(['version added-version']);
  });

  it('a duplicate is suffixed, and references mean the first holder', () => {
    const { doc, notes } = coerce({
      version: 1,
      nodes: [
        { id: 'n1', label: 'first' },
        { id: 'n1', label: 'second' },
      ],
      edges: [{ id: 'e', from: 'n1', to: 'n1' }],
    });
    expect(nodeIds(doc)).toEqual(['n1', 'n1-2']);
    expect(ends(doc)).toEqual(['n1>n1']);
    expect(notes).toEqual(['nodes[1].id renamed-id']);
  });

  it('a suffix skips every id the input uses', () => {
    const { doc } = coerce({
      version: 1,
      nodes: [{ id: 'a' }, { id: 'a' }, { id: 'a-2' }, { id: 'a' }, {}],
      edges: [{ from: 'a', to: 'a-4' }],
    });
    // a-4 is used as a reference, so it is skipped too, and the edge that
    // names it (nothing holds it) is left out.
    expect(nodeIds(doc)).toEqual(['a', 'a-3', 'a-2', 'a-5', 'n1']);
    expect(doc.edges).toEqual([]);
  });

  it('an authored edge id next to edges without ids', () => {
    const { doc, notes } = coerce({
      version: 1,
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [
        { from: 'a', to: 'b' },
        { id: 'e_0', from: 'b', to: 'a' },
        { from: 'a', to: 'a' },
        { id: 'e1', from: 'b', to: 'b' },
      ],
    });
    expect(edgeIds(doc)).toEqual(['e2', 'e_0', 'e3', 'e1']);
    expect(new Set(edgeIds(doc)).size).toBe(4);
    expect(notes).toEqual(['edges[0].id minted-id', 'edges[2].id minted-id']);
  });

  it('an id shared by a node and a group: references name the kind they need', () => {
    const { doc, notes } = coerce({
      version: 1,
      nodes: [{ id: 'x', group: 'x' }, { id: 'y' }],
      groups: [
        { id: 'x', label: 'frame' },
        { id: 'inner', parent: 'x' },
      ],
      edges: [
        { id: 'x', from: 'y', to: 'x' },
        { id: 'e', from: 'inner', to: 'y' },
      ],
    });
    expect(nodeIds(doc)).toEqual(['x', 'y']);
    expect(doc.groups?.map(g => g.id)).toEqual(['x-2', 'inner']);
    // A node's group and a group's parent name groups; an edge end names the
    // first node or group with the id.
    expect(doc.nodes[0]?.group).toBe('x-2');
    expect(doc.groups?.[1]?.parent).toBe('x-2');
    expect(ends(doc)).toEqual(['y>x', 'inner>y']);
    expect(edgeIds(doc)).toEqual(['x-3', 'e']);
    expect(notes).toEqual([
      'groups[0].id renamed-id',
      'edges[0].id renamed-id',
    ]);
  });

  it('minted ids never equal a string the input uses as an id or a reference', () => {
    const { doc } = coerce({
      version: 1,
      nodes: [{}, { id: 'n2' }, {}],
      groups: [{}, { id: 'g1-x' }],
      edges: [
        { from: 'n2', to: 'n2' },
        { from: 'n2', to: 'n1' },
        { from: 'n2', to: 'e1' },
      ],
    });
    // n1 and e1 appear only as references, so minting skips them.
    expect(nodeIds(doc)).toEqual(['n3', 'n2', 'n4']);
    expect(doc.groups?.map(g => g.id)).toEqual(['g1', 'g1-x']);
    expect(edgeIds(doc)).toEqual(['e2']);
  });

  it('numbers are read as ids, and ids over the limit are replaced but still followed', () => {
    const long = 'x'.repeat(LIMITS.idLength + 1);
    const { doc, notes } = coerce({
      version: 1,
      nodes: [{ id: 7 }, { id: long }],
      edges: [
        { from: 7, to: long },
        { from: '7', to: '7' },
      ],
    });
    expect(nodeIds(doc)).toEqual(['7', 'n1']);
    expect(ends(doc)).toEqual(['7>n1', '7>7']);
    expect(notes).toContain('nodes[1].id minted-id');
  });

  it('a suffix keeps a long id within the limit', () => {
    const max = 'y'.repeat(LIMITS.idLength);
    const { doc } = coerce({
      version: 1,
      nodes: [{ id: max }, { id: max }],
      edges: [],
    });
    expect(doc.nodes[1]?.id).toBe(`${'y'.repeat(LIMITS.idLength - 2)}-2`);
  });

  it('the same input mints the same ids on every run', () => {
    const input = {
      nodes: [{}, {}, { id: 'n1' }],
      edges: ['n1 -> n1', ['n1', 'n1']],
    };
    const first = coerce(input).doc;
    for (let i = 0; i < 3; i++) expect(coerce(input).doc).toEqual(first);
    expect(nodeIds(first)).toEqual(['n2', 'n3', 'n1']);
    expect(edgeIds(first)).toEqual(['e1', 'e2']);
  });

  it('no source in core reads meaning from the first character of an id', () => {
    const offenders = listFiles(here('..'), '.ts')
      .filter(f => !f.endsWith('.test.ts'))
      .filter(f =>
        /\bid\s*\[\s*0\s*\]|\bid\.(?:charAt\(0\)|startsWith\(|at\(0\))/.test(
          readText(f)
        )
      );
    expect(offenders).toEqual([]);
  });
});
