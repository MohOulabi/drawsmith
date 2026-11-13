import { describe, expect, it } from 'vitest';

import type { IssueCode } from './issues';
import { MAX_ISSUES, validateDoc } from './validate';

type Obj = Record<string, unknown>;

/** A small valid document; each case breaks exactly one thing in it. */
function base(): Obj {
  return {
    version: 1,
    nodes: [
      { id: 'a', label: 'A' },
      { id: 'b', label: 'B' },
      { id: 'c', label: 'C, referenced by nothing' },
    ],
    edges: [{ id: 'e', from: 'a', to: 'b' }],
    groups: [{ id: 'g', label: 'G' }],
  };
}

function nodes(d: Obj): Obj[] {
  return d.nodes as Obj[];
}
function edges(d: Obj): Obj[] {
  return d.edges as Obj[];
}
function groups(d: Obj): Obj[] {
  return d.groups as Obj[];
}

function make(change: (d: Obj) => void): Obj {
  const d = base();
  change(d);
  return d;
}

const nested = (depth: number): unknown => {
  let v: unknown = 1;
  for (let i = 0; i < depth; i++) v = { k: v };
  return v;
};

const CASES: [string, unknown, string, IssueCode][] = [
  ['root is an array', [], '', 'invalid-type'],
  ['root is a string', 'graph TD', '', 'invalid-type'],
  ['version missing', make(d => delete d.version), 'version', 'required'],
  ['version 2', make(d => (d.version = 2)), 'version', 'unsupported-version'],
  [
    'version "1"',
    make(d => (d.version = '1')),
    'version',
    'unsupported-version',
  ],
  [
    'unknown top-level key',
    make(d => (d.groupNames = {})),
    'groupNames',
    'unknown-key',
  ],
  [
    'v0 flat colour on a node',
    make(d => (nodes(d)[0].color = 'teal')),
    'nodes[0].color',
    'unknown-key',
  ],
  [
    'unknown style key',
    make(d => (nodes(d)[1].style = { stroke: 'teal' })),
    'nodes[1].style.stroke',
    'unknown-key',
  ],
  [
    'kind not in the list',
    make(d => (d.kind = 'gantt')),
    'kind',
    'invalid-value',
  ],
  [
    'direction TD',
    make(d => (d.direction = 'TD')),
    'direction',
    'invalid-value',
  ],
  [
    'layout not built in',
    make(d => (d.layout = 'force')),
    'layout',
    'invalid-layout',
  ],
  ['nodes not an array', make(d => (d.nodes = {})), 'nodes', 'invalid-type'],
  ['edges missing', make(d => delete d.edges), 'edges', 'required'],
  [
    'node is null',
    make(d => (nodes(d)[2] = null as unknown as Obj)),
    'nodes[2]',
    'invalid-type',
  ],
  [
    'node id missing',
    make(d => delete nodes(d)[2].id),
    'nodes[2].id',
    'required',
  ],
  [
    'node id a number',
    make(d => (nodes(d)[2].id = 7)),
    'nodes[2].id',
    'invalid-type',
  ],
  [
    'node id empty',
    make(d => (nodes(d)[2].id = '')),
    'nodes[2].id',
    'too-small',
  ],
  [
    'node id too long',
    make(d => (nodes(d)[2].id = 'x'.repeat(257))),
    'nodes[2].id',
    'too-big',
  ],
  [
    'shape frame (a group in v1)',
    make(d => (nodes(d)[0].shape = 'frame')),
    'nodes[0].shape',
    'invalid-shape',
  ],
  [
    'custom shape without a name',
    make(d => (nodes(d)[0].shape = 'custom:')),
    'nodes[0].shape',
    'invalid-shape',
  ],
  [
    'colour name',
    make(d => (nodes(d)[0].style = { color: 'red' })),
    'nodes[0].style.color',
    'invalid-color',
  ],
  [
    'colour as CSS',
    make(d => (groups(d)[0].style = { fill: 'url(#x)' })),
    'groups[0].style.fill',
    'invalid-color',
  ],
  [
    'colour as a number',
    make(d => (d.background = 0xffffff)),
    'background',
    'invalid-color',
  ],
  [
    'five-digit hex',
    make(d => (edges(d)[0].style = { color: '#12345' })),
    'edges[0].style.color',
    'invalid-color',
  ],
  [
    'font weight 550',
    make(d => (nodes(d)[0].style = { fontWeight: 550 })),
    'nodes[0].style.fontWeight',
    'invalid-value',
  ],
  [
    'font that ends a CSS rule',
    make(d => (nodes(d)[0].style = { font: 'Arial;} *{x' })),
    'nodes[0].style.font',
    'invalid-font',
  ],
  [
    'align justify',
    make(d => (nodes(d)[0].style = { align: 'justify' })),
    'nodes[0].style.align',
    'invalid-value',
  ],
  [
    'padding with long side names',
    make(d => (nodes(d)[0].style = { padding: { top: 4 } })),
    'nodes[0].style.padding.top',
    'unknown-key',
  ],
  [
    'negative padding',
    make(d => (nodes(d)[0].style = { padding: { l: -1 } })),
    'nodes[0].style.padding.l',
    'too-small',
  ],
  [
    'font size 0',
    make(d => (edges(d)[0].style = { fontSize: 0 })),
    'edges[0].style.fontSize',
    'too-small',
  ],
  ['width 0', make(d => (nodes(d)[0].w = 0)), 'nodes[0].w', 'too-small'],
  [
    'negative height',
    make(d => (nodes(d)[0].h = -10)),
    'nodes[0].h',
    'too-small',
  ],
  [
    'huge coordinate',
    make(d => Object.assign(nodes(d)[0], { x: 1e12, y: 0 })),
    'nodes[0].x',
    'too-big',
  ],
  [
    'position as a string',
    make(d => Object.assign(nodes(d)[0], { x: '10', y: 0 })),
    'nodes[0].x',
    'invalid-type',
  ],
  [
    'x without y',
    make(d => (nodes(d)[0].x = 10)),
    'nodes[0].y',
    'incomplete-position',
  ],
  [
    'y without x',
    make(d => (nodes(d)[1].y = 10)),
    'nodes[1].x',
    'incomplete-position',
  ],
  [
    'label too long',
    make(d => (nodes(d)[0].label = 'x'.repeat(10_001))),
    'nodes[0].label',
    'too-big',
  ],
  [
    'compartment row not text',
    make(d => (nodes(d)[0].compartments = [['ok', 5]])),
    'nodes[0].compartments[0][1]',
    'invalid-type',
  ],
  [
    'icon with a space',
    make(d => (nodes(d)[0].icon = 'load balancer')),
    'nodes[0].icon',
    'invalid-icon',
  ],
  [
    'javascript link',
    make(d => (nodes(d)[0].link = 'javascript:alert(1)')),
    'nodes[0].link',
    'invalid-link',
  ],
  [
    'link with a space before the scheme',
    make(d => (nodes(d)[0].link = ' javascript:x')),
    'nodes[0].link',
    'invalid-link',
  ],
  [
    'createAt not an integer',
    make(d => (nodes(d)[0].createAt = 1.5)),
    'nodes[0].createAt',
    'invalid-type',
  ],
  [
    'negative branch index',
    make(d => (nodes(d)[0].branches = [{ at: -1, label: 'else' }])),
    'nodes[0].branches[0].at',
    'too-small',
  ],
  [
    'range ends before it starts',
    make(d => (nodes(d)[0].messageRange = { from: 4, to: 2 })),
    'nodes[0].messageRange',
    'invalid-range',
  ],
  [
    'edge to missing',
    make(d => delete edges(d)[0].to),
    'edges[0].to',
    'required',
  ],
  [
    'routing bezier (v0 name)',
    make(d => (edges(d)[0].routing = 'bezier')),
    'edges[0].routing',
    'invalid-value',
  ],
  [
    'head not in the list',
    make(d => (edges(d)[0].toHead = 'arrow')),
    'edges[0].toHead',
    'invalid-value',
  ],
  [
    'port auto (v0 value)',
    make(d => (edges(d)[0].fromPort = 'auto')),
    'edges[0].fromPort',
    'invalid-port',
  ],
  [
    'port name with a space',
    make(d => (edges(d)[0].toPort = 'out 1')),
    'edges[0].toPort',
    'invalid-port',
  ],
  [
    'port name starting with a dash',
    make(d => (edges(d)[0].toPort = '-x')),
    'edges[0].toPort',
    'invalid-port',
  ],
  [
    'port name too long',
    make(d => (edges(d)[0].fromPort = 'p'.repeat(65))),
    'edges[0].fromPort',
    'too-big',
  ],
  [
    'port as a number',
    make(d => (edges(d)[0].fromPort = 2)),
    'edges[0].fromPort',
    'invalid-port',
  ],
  [
    'node locked as a string',
    make(d => (nodes(d)[0].locked = 'yes')),
    'nodes[0].locked',
    'invalid-type',
  ],
  [
    'edge locked as a number',
    make(d => (edges(d)[0].locked = 1)),
    'edges[0].locked',
    'invalid-type',
  ],
  [
    'group locked as null',
    make(d => (groups(d)[0].locked = null)),
    'groups[0].locked',
    'invalid-type',
  ],
  [
    'message type call',
    make(d => (edges(d)[0].messageType = 'call')),
    'edges[0].messageType',
    'invalid-value',
  ],
  [
    'waypoint without y',
    make(d => (edges(d)[0].waypoints = [{ x: 1 }])),
    'edges[0].waypoints[0].y',
    'required',
  ],
  [
    'edge stroke width 0',
    make(d => (edges(d)[0].style = { strokeWidth: 0 })),
    'edges[0].style.strokeWidth',
    'too-small',
  ],
  [
    'group frame as a string',
    make(d => (groups(d)[0].frame = 'yes')),
    'groups[0].frame',
    'invalid-type',
  ],
  [
    'duplicate node ids',
    make(d => (nodes(d)[2].id = 'a')),
    'nodes[2].id',
    'duplicate-id',
  ],
  [
    'edge id equals a node id',
    make(d => (edges(d)[0].id = 'b')),
    'edges[0].id',
    'duplicate-id',
  ],
  [
    'group id equals a node id',
    make(d => (groups(d)[0].id = 'a')),
    'groups[0].id',
    'duplicate-id',
  ],
  [
    'edge to a missing node',
    make(d => (edges(d)[0].to = 'zz')),
    'edges[0].to',
    'unknown-reference',
  ],
  [
    'edge to an edge',
    make(d => edges(d).push({ id: 'e2', from: 'a', to: 'e' })),
    'edges[1].to',
    'wrong-reference',
  ],
  [
    'node in a missing group',
    make(d => (nodes(d)[0].group = 'nope')),
    'nodes[0].group',
    'unknown-reference',
  ],
  [
    'node in a node',
    make(d => (nodes(d)[0].group = 'b')),
    'nodes[0].group',
    'wrong-reference',
  ],
  [
    'enclosing group missing',
    make(d => (groups(d)[0].group = 'nope')),
    'groups[0].group',
    'unknown-reference',
  ],
  [
    'group nested in a node',
    make(d => (groups(d)[0].group = 'a')),
    'groups[0].group',
    'wrong-reference',
  ],
  [
    'group nested in itself',
    make(d => (groups(d)[0].group = 'g')),
    'groups[0].group',
    'group-cycle',
  ],
  [
    'group naming its enclosing group with parent',
    make(d => Object.assign(groups(d)[0], { parent: 'g' })),
    'groups[0].parent',
    'unknown-key',
  ],
  [
    'three groups in a loop',
    make(d =>
      groups(d).push(
        { id: 'g1', group: 'g3' },
        { id: 'g2', group: 'g1' },
        { id: 'g3', group: 'g2' }
      )
    ),
    'groups[2].group',
    'group-cycle',
  ],
  [
    'group with only x and w',
    make(d => Object.assign(groups(d)[0], { x: 0, w: 10 })),
    'groups[0]',
    'incomplete-bounds',
  ],
  [
    'activation on a missing lifeline',
    make(d => (nodes(d)[0].lifeline = 'nope')),
    'nodes[0].lifeline',
    'unknown-reference',
  ],
  [
    'activation on a plain node',
    make(d => (nodes(d)[0].lifeline = 'b')),
    'nodes[0].lifeline',
    'wrong-reference',
  ],
  [
    'note stretched to a missing lifeline',
    make(d => (nodes(d)[0].lifelineTo = 'nope')),
    'nodes[0].lifelineTo',
    'unknown-reference',
  ],
  [
    'note stretched to a plain node',
    make(d => (nodes(d)[0].lifelineTo = 'b')),
    'nodes[0].lifelineTo',
    'wrong-reference',
  ],
  [
    'note stretched to a group',
    make(d => (nodes(d)[0].lifelineTo = 'g')),
    'nodes[0].lifelineTo',
    'wrong-reference',
  ],
  [
    'note on a side that is not left or right',
    make(d => (nodes(d)[0].noteSide = 'over')),
    'nodes[0].noteSide',
    'invalid-value',
  ],
  ['meta is an array', make(d => (d.meta = [1])), 'meta', 'invalid-type'],
  [
    'meta with a NaN',
    make(d => (nodes(d)[0].meta = { n: Number.NaN })),
    'nodes[0].meta.n',
    'invalid-meta',
  ],
  [
    'meta with a function',
    make(d => (edges(d)[0].meta = { f: () => 1 })),
    'edges[0].meta.f',
    'invalid-meta',
  ],
  [
    'meta with undefined in an array',
    make(d => (d.meta = { a: [1, undefined] })),
    'meta.a[1]',
    'invalid-meta',
  ],
  [
    'meta with a Date',
    make(d => (groups(d)[0].meta = { at: new Date(0) })),
    'groups[0].meta.at',
    'invalid-meta',
  ],
  [
    'meta too deep',
    make(d => (d.meta = nested(40) as Obj)),
    `meta${'.k'.repeat(32)}`,
    'too-deep',
  ],
  [
    'meta with an odd key',
    make(d => (d.meta = { 'odd key': Number.POSITIVE_INFINITY })),
    'meta["odd key"]',
    'invalid-meta',
  ],
  [
    '__proto__ in meta (from JSON)',
    JSON.parse(
      '{"version":1,"nodes":[],"edges":[],"meta":{"__proto__":{"x":1}}}'
    ),
    'meta.__proto__',
    'forbidden-key',
  ],
  [
    '__proto__ on a node (from JSON)',
    JSON.parse(
      '{"version":1,"nodes":[{"id":"a","__proto__":{"x":1}}],"edges":[]}'
    ),
    'nodes[0].__proto__',
    'forbidden-key',
  ],
];

describe('invalid documents', () => {
  it.each(CASES)('%s', (_, doc, path, code) => {
    const result = validateDoc(doc);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.issues.map(i => ({ path: i.path, code: i.code }))).toEqual([
      { path, code },
    ]);
    for (const issue of result.issues) expect(issue.message).not.toBe('');
  });

  it('the base document is valid', () => {
    expect(validateDoc(base()).ok).toBe(true);
  });

  it(`reports at most ${MAX_ISSUES} issues, then counts the rest`, () => {
    const doc = make(d => {
      nodes(d).push(
        ...Array.from({ length: 300 }, (_, i) => ({ id: `n${i}`, w: 0 }))
      );
    });
    const result = validateDoc(doc);
    if (result.ok) throw new Error('expected issues');
    expect(result.issues).toHaveLength(MAX_ISSUES + 1);
    expect(result.issues.at(-1)).toMatchObject({
      path: '',
      code: 'too-many-issues',
      message: '100 more issues not shown.',
    });
  });

  it('reads a throwing getter as invalid input instead of throwing', () => {
    const doc = make(d => {
      Object.defineProperty(nodes(d)[0], 'label', {
        enumerable: true,
        get() {
          throw new Error('boom');
        },
      });
    });
    const result = validateDoc(doc);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.issues[0]?.code).toBe('invalid-input');
  });
});
