import { describe, expect, it } from 'vitest';
import { ARROW_HEADS } from '../../model/constants';
import type { DiagramDoc, Routing } from '../../model/types';
import { themeVariables } from '../../theme/css';
import { createTheme, DEFAULT_THEME, inkOnFill } from '../../theme/theme';
import { measure } from '../measure/measure';
import { samples } from '../test-docs';
import { drawDoc, MEASURER, SHAPES } from '../test-setup';
import { buildScene } from './build';
import type { SceneElement, SceneItem, ScenePath, SceneText } from './types';

function flat(elements: SceneElement[]): SceneElement[] {
  return elements.flatMap(e =>
    e.type === 'g' ? [e, ...flat(e.children)] : [e]
  );
}

function texts(item: SceneItem | undefined): string[] {
  return flat(item?.elements ?? [])
    .filter((e): e is SceneText => e.type === 'text')
    .map(t => t.text);
}

const DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  groups: [
    { id: 'outer', label: 'Outer' },
    { id: 'inner', label: 'Inner', group: 'outer' },
    { id: 'off', label: 'Not drawn', hidden: true },
  ],
  nodes: [
    { id: 'a', label: 'Start', group: 'inner' },
    { id: 'b', label: 'Done', group: 'outer', shape: 'stadium' },
    { id: 'h', label: 'Hidden', hidden: true },
    { id: 'c', label: 'Class', compartments: [['+id'], ['+run()']] },
  ],
  edges: [
    { id: 'e1', from: 'a', to: 'b', label: 'next' },
    { id: 'e2', from: 'a', to: 'h' },
    { id: 'e3', from: 'b', to: 'c', dash: true },
  ],
};

describe('the scene', () => {
  const { scene } = drawDoc(DOC);

  it('is in paint order: background, frames outer first, edges, labels, nodes', () => {
    expect(scene.items.map(i => `${i.part}:${i.id ?? ''}`)).toEqual([
      'background:',
      'frame:outer',
      'frame:inner',
      'edge:e1',
      'edge:e3',
      'frame-title:outer',
      'frame-title:inner',
      'edge-label:e1',
      'node:a',
      'node:b',
      'node:c',
    ]);
  });

  it('marks every item with the kind and id of what it draws', () => {
    for (const item of scene.items) {
      if (item.kind === 'background') continue;
      const list =
        item.kind === 'node'
          ? DOC.nodes
          : item.kind === 'edge'
            ? DOC.edges
            : (DOC.groups ?? []);
      expect(list.some(e => e.id === item.id)).toBe(true);
    }
  });

  it('draws labels, titles and compartments as text lines', () => {
    const by = (id: string) => scene.items.find(i => i.id === id);
    expect(texts(by('a'))).toEqual(['Start']);
    expect(
      texts(scene.items.find(i => i.id === 'outer' && i.part === 'frame-title'))
    ).toEqual(['Outer']);
    expect(texts(by('c'))).toEqual(['Class', '+id', '+run()']);
    const label = scene.items.find(i => i.part === 'edge-label');
    expect(texts(label)).toEqual(['next']);
    const backing = label?.elements[0] as ScenePath;
    expect(backing.type).toBe('path');
    expect(backing.fill).toMatch(/^var\(--drawsmith-/);
  });

  it('backs a label in the ground it sits on, unless the theme says otherwise', () => {
    const doc: DiagramDoc = {
      version: 1,
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [{ id: 'ab', from: 'a', to: 'b', label: 'on the ground' }],
    };
    const backingOf = (s: { items: readonly SceneItem[] }) =>
      s.items
        .find(i => i.part === 'edge-label')
        ?.elements.find((e): e is ScenePath => e.type === 'path');
    const plain = drawDoc(doc).scene;
    const ground = plain.items.find(i => i.part === 'background')
      ?.elements[0] as ScenePath;
    expect(backingOf(plain)?.fill).toBe(ground.fill);
    // A theme may give the backing a colour of its own, as a variable.
    const own = createTheme({ light: { labelBackground: '#ffffff' } });
    expect(backingOf(drawDoc(doc, { theme: own }).scene)?.fill).toBe(
      'var(--drawsmith-label-background)'
    );
    expect(themeVariables(own, 'light')).toContainEqual([
      '--drawsmith-label-background',
      '#ffffff',
    ]);
    // The other mode takes its background.
    expect(themeVariables(own, 'dark')).toContainEqual([
      '--drawsmith-label-background',
      own.dark.background,
    ]);
    expect(
      themeVariables(DEFAULT_THEME, 'light').map(([k]) => k)
    ).not.toContain('--drawsmith-label-background');
    // Or draw no backing at all, the text over the line.
    const bare = drawDoc(doc, {
      theme: createTheme({ edge: { labelBacking: false } }),
    }).scene;
    const label = bare.items.find(i => i.part === 'edge-label');
    expect(backingOf(bare)).toBeUndefined();
    expect(texts(label)).toEqual(['on the ground']);
  });

  it('names theme colours as variables, never as resolved values', () => {
    const json = JSON.stringify(scene);
    expect(json).toContain('var(--drawsmith-slate)');
    expect(json).toContain('var(--drawsmith-slate-soft)');
    expect(json).not.toMatch(/#[0-9a-f]{6}/i);
  });

  it('is plain JSON and the same every time', () => {
    expect(JSON.parse(JSON.stringify(scene))).toEqual(scene);
    expect(JSON.stringify(drawDoc(DOC).scene)).toBe(JSON.stringify(scene));
  });

  it('draws nothing the geometry leaves out', () => {
    const measured = measure(DOC, { shapes: SHAPES, measurer: MEASURER });
    const empty = buildScene(
      DOC,
      measured,
      { nodes: [], groups: [], edges: [], bounds: { x: 0, y: 0, w: 0, h: 0 } },
      { shapes: SHAPES }
    );
    expect(empty.items.map(i => i.part)).toEqual(['background']);
    expect(empty.viewBox.w).toBeGreaterThan(0);
  });
});

function edgeScene(routing: Routing, points: { x: number; y: number }[]) {
  const doc: DiagramDoc = {
    version: 1,
    nodes: [
      { id: 'a', label: 'A' },
      { id: 'b', label: 'B' },
    ],
    edges: [{ id: 'e', from: 'a', to: 'b', routing, toHead: 'none' }],
  };
  const measured = measure(doc, { shapes: SHAPES, measurer: MEASURER });
  const scene = buildScene(
    doc,
    measured,
    {
      nodes: [
        { id: 'a', x: 0, y: 0, w: 138, h: 56 },
        { id: 'b', x: 300, y: 200, w: 138, h: 56 },
      ],
      groups: [],
      edges: [{ id: 'e', points }],
      bounds: { x: 0, y: 0, w: 438, h: 256 },
    },
    { shapes: SHAPES }
  );
  const edge = scene.items.find(i => i.part === 'edge');
  return (edge?.elements[0] as ScenePath | undefined)?.d;
}

describe('edge lines', () => {
  const elbow = [
    { x: 69, y: 56 },
    { x: 69, y: 128 },
    { x: 369, y: 128 },
    { x: 369, y: 200 },
  ];

  it('rounds the corners of orthogonal edges', () => {
    expect(edgeScene('orthogonal', elbow)).toBe(
      'M69,56 L69,118 Q69,128 79,128 L359,128 Q369,128 369,138 L369,200'
    );
  });

  it('draws straight edges with sharp corners', () => {
    expect(edgeScene('straight', elbow)).toBe(
      'M69,56 L69,128 L369,128 L369,200'
    );
  });

  it('draws curved edges as a smooth curve through the points', () => {
    expect(edgeScene('curved', elbow)).toMatch(/^M69,56 C.* C.* C.* 369,200$/);
    expect(
      edgeScene('curved', [elbow[0] ?? { x: 0, y: 0 }, { x: 369, y: 200 }])
    ).toBe('M69,56 C219,56 219,200 369,200');
  });
});

describe('mind map branches', () => {
  const map: DiagramDoc = {
    version: 1,
    kind: 'mindmap',
    nodes: [
      { id: 'root', label: 'Root' },
      { id: 'a', label: 'A' },
      { id: 'a1', label: 'A one' },
      { id: 'b', label: 'B', style: { color: 'emerald' } },
      { id: 'b1', label: 'B one' },
      { id: 'c', label: 'C' },
    ],
    edges: [
      { id: 'ra', from: 'root', to: 'a' },
      { id: 'aa', from: 'a', to: 'a1' },
      { id: 'rb', from: 'root', to: 'b' },
      { id: 'bb', from: 'b', to: 'b1' },
      { id: 'rc', from: 'root', to: 'c', style: { color: 'slate' } },
    ],
  };
  const strokeOf = (doc: DiagramDoc, id: string): string | undefined => {
    const item = drawDoc(doc).scene.items.find(
      i => i.id === id && (i.part === 'node' || i.part === 'edge')
    );
    const path = flat(item?.elements ?? []).find(
      (e): e is ScenePath => e.type === 'path' && e.stroke !== 'none'
    );
    return path?.stroke;
  };

  it('colours each branch as one, nodes and the lines into them', () => {
    const ids = ['root', 'a', 'a1', 'b', 'b1', 'c', 'ra', 'aa', 'bb', 'rc'];
    expect(ids.map(id => strokeOf(map, id))).toEqual([
      'var(--drawsmith-slate)',
      'var(--drawsmith-indigo)',
      'var(--drawsmith-indigo)',
      'var(--drawsmith-emerald)',
      'var(--drawsmith-emerald)',
      // C is the third branch, and takes the third colour: B's own
      // colour takes B's turn, never C's.
      'var(--drawsmith-rose)',
      'var(--drawsmith-indigo)',
      'var(--drawsmith-indigo)',
      'var(--drawsmith-emerald)',
      'var(--drawsmith-slate)',
    ]);
  });

  it('leaves documents that are not radial in the theme colours', () => {
    const flow = { ...map, kind: 'flowchart' as const };
    expect(strokeOf(flow, 'a1')).toBe('var(--drawsmith-slate)');
    expect(strokeOf(flow, 'aa')).toBe('var(--drawsmith-edge)');
    const asked = { ...flow, layout: 'radial' as const };
    expect(strokeOf(asked, 'a1')).toBe('var(--drawsmith-indigo)');
  });
});

describe('arrowheads', () => {
  it('draws every head at both ends, in the edge colour', () => {
    const doc: DiagramDoc = {
      version: 1,
      nodes: ARROW_HEADS.flatMap((_, i) => [
        { id: `a${i}`, label: 'a' },
        { id: `b${i}`, label: 'b' },
      ]),
      edges: ARROW_HEADS.map((head, i) => ({
        id: `e${i}`,
        from: `a${i}`,
        to: `b${i}`,
        fromHead: head,
        toHead: head,
        style: { color: 'rose' as const },
      })),
    };
    const { scene } = drawDoc(doc, { columns: 2 });
    ARROW_HEADS.forEach((head, i) => {
      const edge = scene.items.find(
        it => it.id === `e${i}` && it.part === 'edge'
      );
      const paths = (edge?.elements ?? []) as ScenePath[];
      const heads = paths.slice(1);
      if (head === 'none') expect(heads).toHaveLength(0);
      else {
        expect(heads.length, head).toBeGreaterThanOrEqual(2);
        for (const p of heads)
          expect([p.fill, p.stroke]).toContain('var(--drawsmith-rose)');
      }
    });
  });
});

describe('text on author fills', () => {
  const sample = samples().find(s => s.name === 'fills');
  if (!sample) throw new Error('no fills sample');
  const { scene } = drawDoc(sample.doc, { columns: sample.columns });
  const dark = DEFAULT_THEME.light.ink;
  const light = DEFAULT_THEME.dark.ink;
  const fillsOf = (id: string, part = 'node'): string[] =>
    flat(scene.items.find(i => i.id === id && i.part === part)?.elements ?? [])
      .filter((e): e is SceneText => e.type === 'text')
      .map(t => t.fill);

  it('draws text on a light hex fill in the dark ink, whatever the mode', () => {
    expect(fillsOf('pink')).toEqual([dark]);
    expect(fillsOf('pale', 'frame-title')).toEqual([dark]);
  });

  it('draws text on a dark hex fill in the light ink, whatever the mode', () => {
    expect(fillsOf('navy')).toEqual([light]);
    expect(fillsOf('deep', 'frame-title')).toEqual([light]);
    const table = fillsOf('table');
    expect(table[1]).toBe(light);
    expect(table).toContain(inkOnFill(DEFAULT_THEME, '#0f766e')?.muted);
  });

  it('keeps the theme ink on a half-transparent fill it reads better on', () => {
    // Over the light ground the navy shows grey, which the dark ink reads
    // on better than the light one; over the dark ground, the light ink.
    expect(fillsOf('half')).toEqual(['var(--drawsmith-ink)']);
  });

  it('draws text on a palette fill in the ink that reads on that colour', () => {
    expect(fillsOf('key')).toEqual(['var(--drawsmith-amber-on)']);
  });

  it('keeps the theme ink on tints and faint fills', () => {
    expect(fillsOf('tint')).toEqual(['var(--drawsmith-ink)']);
    expect(fillsOf('faint')).toEqual(['var(--drawsmith-ink)']);
    expect(fillsOf('inpale')).toEqual(['var(--drawsmith-ink)']);
  });

  it('uses a text colour the author gave, as given', () => {
    expect(fillsOf('own')).toEqual(['#7c2d12']);
  });
});
