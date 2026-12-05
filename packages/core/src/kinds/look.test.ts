/* A kind's `look`: what each of its nodes is measured as and drawn as
   where it stands. A look written for a mind map gives the sizes and the
   drawing the library's own mind map has, and one that throws or says
   nothing leaves a node as it is. */

import { describe, expect, it } from 'vitest';

import { mindMap } from '../layout/radial/test-maps';
import { docTree } from '../model/tree-doc';
import type { DiagramDoc, DiagramNode } from '../model/types';
import { renderDiagram } from '../render';
import { here, readText } from '../schema/test-files';
import type { KindLookContext } from '../svg/measure/kind-look';
import { measure } from '../svg/measure/measure';
import { MEASURER, SHAPES } from '../svg/test-setup';
import { defineKind, type Kind } from './kind';
import type { KindLook } from './look';
import { TIMELINE, timelineDoc } from './test-timeline';

/** A mind map's look, written as a host would write it: the root bolder
 *  with a heavier outline, a first-level topic a pill filled with its
 *  colour, a leaf its text on a line, any other topic a rounded box. A
 *  topic that names its own shape keeps it. */
function mindLook(node: DiagramNode, ctx: KindLookContext): KindLook {
  const t = ctx.theme.mindmap;
  // Read once for the whole map.
  if (!ctx.memo.tree) ctx.memo.tree = docTree(ctx.doc);
  const tree = ctx.memo.tree as ReturnType<typeof docTree>;
  const up = tree.parent.get(node.id);
  if (node.compartments !== undefined) return {};
  if (up === undefined)
    return {
      shape: node.shape ?? 'round',
      style: {
        fontSize: t.rootFontSize,
        fontWeight: t.rootFontWeight,
        strokeWidth: t.rootStrokeWidth,
      },
    };
  if (node.shape !== undefined) return {};
  if (!tree.parent.has(up)) {
    const pad = ctx.theme.node.padding;
    return {
      shape: 'stadium',
      fill: 'solid',
      style: {
        padding: { t: pad, b: pad, l: pad + t.pillPadX, r: pad + t.pillPadX },
      },
    };
  }
  if ((tree.children.get(node.id)?.length ?? 0) === 0)
    return { shape: 'round', underline: true };
  return { shape: 'round' };
}

const MIND: Kind = defineKind({
  name: 'custom:mind',
  label: 'Mind map',
  layout: 'radial',
  look: mindLook,
});

const CORPUS: DiagramDoc = JSON.parse(
  readText(here('../../../../corpus/json/mindmap/product-launch.json'))
);

/** The corpus map with no topic naming a shape or a colour, so every
 *  part of the look shows: pills, lines under leaves, branch colours. */
function bare(doc: DiagramDoc): DiagramDoc {
  return {
    ...doc,
    nodes: doc.nodes.map(({ shape: _s, style: _y, ...n }) => n),
  };
}

/** What is drawn, without the words that name the picture. */
function drawn(svg: string | false): string | false {
  return typeof svg === 'string'
    ? svg
        .replace(/<(title|desc)\b[\s\S]*?<\/\1>/g, '')
        .replace(/drawsmith-[0-9a-f]{8}/g, 'drawsmith-id')
    : svg;
}

const OPTIONS = { shapes: SHAPES, measurer: MEASURER };

describe('a look written for a mind map', () => {
  const maps: [string, DiagramDoc][] = [
    ['the corpus map', CORPUS],
    ['the corpus map with no shapes or colours of its own', bare(CORPUS)],
    ['a map of 24 topics', mindMap(24)],
    [
      'a map with a folded branch',
      {
        ...bare(CORPUS),
        nodes: bare(CORPUS).nodes.map(n =>
          n.id === 'product' ? { ...n, collapsed: true } : n
        ),
      },
    ],
  ];

  for (const [name, doc] of maps) {
    const ours: DiagramDoc = { ...doc, kind: 'mindmap', layout: 'radial' };
    const { layout: _l, ...rest } = doc;
    const theirs: DiagramDoc = { ...rest, kind: 'custom:mind' };

    it(`sizes ${name} as the library's own mind map is sized`, () => {
      const a = measure(ours, OPTIONS);
      const b = measure(theirs, { ...OPTIONS, kinds: [MIND] });
      expect(b.sizes).toEqual(a.sizes);
      // The text is the same block for block. The root's heavier outline
      // is part of the kind's style, where the library keeps a word.
      expect(b.nodes.map(({ styled: _s, ...n }) => n)).toEqual(
        a.nodes.map(({ look, ...n }) => (look === 'root' ? n : { ...n, look }))
      );
    });

    it(`draws ${name} as the library's own mind map is drawn`, async () => {
      const a = await renderDiagram(ours);
      const b = await renderDiagram(theirs, { kinds: [MIND] });
      expect(b.status).toBe('ok');
      expect(drawn(b.status === 'ok' && b.svg)).toBe(
        drawn(a.status === 'ok' && a.svg)
      );
    });
  }

  it('shows every part of the look in the map that names none', () => {
    const m = measure(
      { ...bare(CORPUS), kind: 'custom:mind', layout: undefined },
      { ...OPTIONS, kinds: [MIND] }
    );
    expect(m.nodes.some(n => n.look === 'branch')).toBe(true);
    expect(m.nodes.some(n => n.underline)).toBe(true);
    expect(m.nodes.find(n => n.id === 'root')?.styled?.fontWeight).toBe(700);
  });
});

describe('a look', () => {
  const looked = (look: Kind['look']) =>
    defineKind({ extends: TIMELINE, name: TIMELINE.name, look });

  it('is asked for each node of a unit, with the unit’s own document', () => {
    const seen: string[] = [];
    const kind = looked((node, ctx: KindLookContext) => {
      seen.push(`${node.id} of ${ctx.doc.nodes.length} ${ctx.direction}`);
      return undefined;
    });
    measure(timelineDoc({ direction: 'RL' }), { ...OPTIONS, kinds: [kind] });
    expect(seen).toEqual([
      'founded of 3 RL',
      'launch of 3 RL',
      'today of 3 RL',
    ]);
  });

  it('keeps one memo for a unit and another for the next', () => {
    const memos = new Set<object>();
    const kind = looked((_node, ctx: KindLookContext) => {
      memos.add(ctx.memo);
      return undefined;
    });
    const events = timelineDoc();
    measure(
      {
        version: 1,
        nodes: [
          ...events.nodes.map(n => ({ ...n, group: 'a' })),
          ...events.nodes.map(n => ({ ...n, id: `${n.id}2`, group: 'b' })),
        ],
        edges: [],
        groups: [
          { id: 'a', frame: false, layout: { name: 'custom:timeline' } },
          { id: 'b', frame: false, layout: { name: 'custom:timeline' } },
        ],
      },
      { ...OPTIONS, kinds: [kind] }
    );
    expect(memos.size).toBe(2);
  });

  it('changes what a node is measured as and keeps its own style on top', () => {
    const doc: DiagramDoc = {
      version: 1,
      kind: 'custom:timeline',
      nodes: [
        { id: 'a', label: 'Founded' },
        { id: 'b', label: 'Founded', style: { fontSize: 12 } },
        { id: 'c', label: 'Founded' },
      ],
      edges: [],
    };
    const kind = looked(node =>
      node.id === 'c' ? undefined : { style: { fontSize: 30, color: 'teal' } }
    );
    const plain = measure(doc, { ...OPTIONS, kinds: [TIMELINE] });
    const m = measure(doc, { ...OPTIONS, kinds: [kind] });
    const w = (of: typeof m, id: string) =>
      of.sizes.nodes.find(n => n.id === id)?.w ?? 0;
    expect(w(m, 'a')).toBeGreaterThan(w(plain, 'a'));
    expect(w(m, 'b')).toBe(w(plain, 'b'));
    expect(w(m, 'c')).toBe(w(plain, 'c'));
    expect(m.nodes[1]?.styled).toEqual({ fontSize: 12, color: 'teal' });
    expect(m.nodes[2]?.styled).toBeUndefined();
  });

  it('draws a count beside a node', async () => {
    const kind = looked(node => (node.id === 'launch' ? { count: 4 } : {}));
    const out = await renderDiagram(timelineDoc(), { kinds: [kind] });
    const plain = await renderDiagram(timelineDoc(), { kinds: [TIMELINE] });
    const text = (r: typeof out) => (r.status === 'ok' ? r.svg : '');
    expect(text(out)).toMatch(/>4</);
    expect(text(plain)).not.toMatch(/>4</);
  });

  it('leaves a node as it is when it throws', () => {
    const kind = looked(() => {
      throw new Error('no');
    });
    const a = measure(timelineDoc(), { ...OPTIONS, kinds: [kind] });
    const b = measure(timelineDoc(), { ...OPTIONS, kinds: [TIMELINE] });
    expect(a.sizes).toEqual(b.sizes);
  });

  it('is nothing to a document of no kind', () => {
    const kind = looked(() => ({ shape: 'diamond' }));
    const doc = mindMap(6);
    expect(measure(doc, { ...OPTIONS, kinds: [kind] })).toEqual(
      measure(doc, OPTIONS)
    );
  });
});
