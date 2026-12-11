/* The library's mind map as a kind: a kind of a host's own name started
   from it is sized and drawn as the library's mind map is, its order and
   its walk read a tree, and a kind that names another layout still draws
   its lines as branches when it says so. */

import { describe, expect, it } from 'vitest';

import { describeDoc } from '../../describe/describe';
import { mindMap as mapOf } from '../../layout/radial/test-maps';
import type { DiagramDoc, Id } from '../../model/types';
import {
  commandRegistry,
  kindCommandProblems,
  runCommand,
} from '../../parts/commands';
import { renderDiagram } from '../../render';
import { here, readText } from '../../schema/test-files';
import { createDiagramStore } from '../../store/store';
import { measure } from '../../svg/measure/measure';
import { MEASURER, SHAPES } from '../../svg/test-setup';
import type { KindTypes } from '../commands';
import { defineKind, type Kind } from '../kind';
import type { KindDrawn } from '../moves';
import { kindProblems } from '../problems';
import { mindMap } from './mind-map';

const MINE: Kind = defineKind({ extends: mindMap, name: 'custom:map' });

const CORPUS: DiagramDoc = JSON.parse(
  readText(here('../../../../corpus/json/mindmap/product-launch.json'))
);

/** The corpus map with no topic naming a shape or a colour, so every
 *  part of the look shows. */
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

describe('the mind map kind', () => {
  it('is a kind with nothing wrong, under the library’s own name', () => {
    expect(kindProblems(mindMap)).toEqual([]);
    expect(mindMap.name).toBe('mindmap');
    expect(kindProblems(MINE)).toEqual([]);
  });

  const maps: [string, DiagramDoc][] = [
    ['the corpus map', CORPUS],
    ['the corpus map with no shapes or colours of its own', bare(CORPUS)],
    ['a map of 24 topics', mapOf(24)],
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
    const theirs: DiagramDoc = { ...rest, kind: 'custom:map' };

    it(`under a host's name, sizes ${name} as the library does`, () => {
      const a = measure(ours, OPTIONS);
      const b = measure(theirs, { ...OPTIONS, kinds: [MINE] });
      expect(b.sizes).toEqual(a.sizes);
    });

    it(`under a host's name, draws ${name} as the library does`, async () => {
      const a = await renderDiagram(ours);
      const b = await renderDiagram(theirs, { kinds: [MINE] });
      expect(b.status).toBe('ok');
      expect(drawn(b.status === 'ok' && b.svg)).toBe(
        drawn(a.status === 'ok' && a.svg)
      );
    });
  }
});

/** root: a (a1, a2), b. */
const MAP: DiagramDoc = {
  version: 1,
  kind: 'mindmap',
  nodes: [
    { id: 'root', label: 'Root' },
    { id: 'a', label: 'A' },
    { id: 'a1', label: 'A1' },
    { id: 'a2', label: 'A2' },
    { id: 'b', label: 'B' },
  ],
  edges: [
    { id: 'ra', from: 'root', to: 'a' },
    { id: 'aa1', from: 'a', to: 'a1' },
    { id: 'aa2', from: 'a', to: 'a2' },
    { id: 'rb', from: 'root', to: 'b' },
  ],
};

describe('the order a mind map is read in', () => {
  const order = mindMap.editing?.order as (doc: DiagramDoc) => readonly Id[];

  it('is the tree from its root, each line before the topic it leads to', () => {
    expect(order(MAP)).toEqual([
      'root',
      'ra',
      'a',
      'aa1',
      'a1',
      'aa2',
      'a2',
      'rb',
      'b',
    ]);
  });

  it('leaves out what is hidden under a folded topic', () => {
    const folded: DiagramDoc = {
      ...MAP,
      nodes: MAP.nodes.map(n =>
        n.id === 'a1' || n.id === 'a2' ? { ...n, hidden: true } : n
      ),
    };
    expect(order(folded)).toEqual(['root', 'ra', 'a', 'rb', 'b']);
  });
});

describe('a kind that says its order', () => {
  it('is told by describeDoc in that order', () => {
    const kind = defineKind({
      name: 'custom:backwards',
      layout: 'layered',
      editing: { order: doc => doc.nodes.map(n => n.id).reverse() },
    });
    const doc: DiagramDoc = {
      version: 1,
      kind: 'custom:backwards',
      nodes: [
        { id: 'x', label: 'First' },
        { id: 'y', label: 'Second' },
        { id: 'z', label: 'Third' },
      ],
      edges: [],
    };
    const plain = describeDoc(doc, { kinds: [{ ...kind, editing: {} }] }).text;
    const said = describeDoc(doc, { kinds: [kind] }).text;
    const at = (text: string) =>
      ['First', 'Second', 'Third'].map(w => text.indexOf(w));
    const [a, b, c] = at(plain) as [number, number, number];
    expect(a < b && b < c).toBe(true);
    const [d, e, f] = at(said) as [number, number, number];
    expect(f < e && e < d).toBe(true);
  });
});

describe('where an arrow goes in a mind map', () => {
  const walk = mindMap.editing?.walk as NonNullable<
    NonNullable<Kind['editing']>['walk']
  >;
  // root in the middle, a to its right with a1 above a2, b to its left.
  const boxes = new Map([
    ['root', { x: 200, y: 100, w: 80, h: 40 }],
    ['a', { x: 400, y: 100, w: 80, h: 40 }],
    ['a1', { x: 600, y: 50, w: 80, h: 40 }],
    ['a2', { x: 600, y: 150, w: 80, h: 40 }],
    ['b', { x: 0, y: 100, w: 80, h: 40 }],
  ]);
  const unit = {
    doc: MAP,
    nodes: MAP.nodes,
    edges: MAP.edges,
    boxes,
    lines: new Map(MAP.edges.map(e => [e.id, []])),
  } as unknown as KindDrawn;

  it('goes out to a child, in to the parent, and to a sibling', () => {
    expect(walk(unit, 'root', 'right')).toBe('a');
    expect(walk(unit, 'root', 'left')).toBe('b');
    expect(walk(unit, 'a', 'left')).toBe('root');
    expect(walk(unit, 'b', 'right')).toBe('root');
    expect(walk(unit, 'a1', 'down')).toBe('a2');
    expect(walk(unit, 'a2', 'up')).toBe('a1');
  });

  it('says nothing where the tree has nowhere that way', () => {
    expect(walk(unit, 'root', 'up')).toBeUndefined();
    expect(walk(unit, 'a1', 'up')).toBeUndefined();
    expect(walk(unit, 'b', 'left')).toBeUndefined();
  });
});

describe('a kind that draws its lines as branches', () => {
  it('is drawn so under a layout that is not a mind map’s', async () => {
    const plain = defineKind({ name: 'custom:org', layout: 'tree' });
    const branched = defineKind({
      extends: plain,
      name: plain.name,
      lines: 'branches',
    });
    const doc: DiagramDoc = { ...MAP, kind: 'custom:org' };
    const a = await renderDiagram(doc, { kinds: [plain] });
    const b = await renderDiagram(doc, { kinds: [branched] });
    expect(a.status).toBe('ok');
    expect(b.status).toBe('ok');
    const lines = (svg: string | false) =>
      typeof svg === 'string' ? (svg.match(/<path\b[^>]*>/g) ?? []) : [];
    // Each first-level topic takes a branch colour, and its line with it.
    expect(lines(b.status === 'ok' && b.svg)).not.toEqual(
      lines(a.status === 'ok' && a.svg)
    );
  });
});

describe('a kind that takes the mind map’s own name', () => {
  const marked = defineKind<KindTypes>({
    extends: mindMap,
    name: 'mindmap',
    words: { mark: 'Mark' },
    commands: {
      mark: {
        run: ctx => ({
          ops: ctx.unit.selection.map(id => ({
            op: 'update',
            id,
            set: { meta: { marked: true } },
          })),
        }),
      },
    },
    keys: { 'Alt+M': 'mark' },
  });

  it('brings commands, named mindmap/<short>', () => {
    expect(kindProblems(marked)).toEqual([]);
    expect(kindCommandProblems(marked)).toEqual([]);
    expect(commandRegistry(undefined, [marked]).has('mindmap/mark')).toBe(true);
    const store = createDiagramStore({ doc: MAP, kinds: [marked] });
    store.select(['a1']);
    runCommand(store, undefined, 'mindmap/mark');
    const a1 = store.getState().doc.nodes.find(n => n.id === 'a1');
    expect(a1?.meta).toEqual({ marked: true });
  });

  it('still refuses a command name too long to be a name', () => {
    const long = defineKind({
      extends: mindMap,
      name: 'mindmap',
      commands: { ['x'.repeat(70)]: { run: () => ({ ops: [] }) } },
    });
    expect(kindCommandProblems(long)).toHaveLength(1);
  });
});
