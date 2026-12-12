import { describe, expect, it } from 'vitest';

import type { DiagramDoc } from '../../model/types';
import type { ShapeDefinition } from '../../shapes/types';
import { fromMermaid } from '../from-mermaid';
import { hostShapeOf } from '../host-class';
import { expectValidDoc } from '../test-helpers';
import { classOfHostShape } from './host-shapes';
import { toMermaid } from './to-mermaid';

const NAME = 'custom:acme/step.v2' as const;

const STEP: ShapeDefinition = {
  name: NAME,
  size: { w: 120, h: 60 },
  outline: (w, h) => `M0 0H${w}V${h}H0Z`,
  ports: [{ name: 'out', x: 1, y: 0.5 }],
  standIn: 'round',
};

function flow(): DiagramDoc {
  return {
    version: 1,
    kind: 'flowchart',
    nodes: [
      { id: 'a', label: 'Charge', shape: NAME, meta: { acme: { n: 1 } } },
      { id: 'b', label: 'Ship', shape: NAME },
      { id: 'c', label: 'Unknown', shape: 'custom:not-given' },
      { id: 'd', label: 'Plain' },
    ],
    edges: [
      { id: 'link:0', from: 'a', to: 'b', fromPort: 'out', toPort: 'left' },
      { id: 'link:1', from: 'b', to: 'c' },
      { id: 'link:2', from: 'c', to: 'd' },
    ],
  };
}

describe('the class that carries a host shape', () => {
  it.each([
    ['custom:step', 'drawsmith-custom-step'],
    ['custom:acme/step.v2', 'drawsmith-custom-acme_sstep_dv2'],
    ['custom:a_b:c-d', 'drawsmith-custom-a__b_cc-d'],
  ])('%s travels as %s and comes back', (name, cls) => {
    expect(classOfHostShape(name)).toBe(cls);
    expect(hostShapeOf(cls)).toBe(name);
  });

  it('is only letters, digits, - and _, and reads back to one name', () => {
    const cls = classOfHostShape('custom:x.y/z:w_v-u') as string;
    expect(cls).toMatch(/^[\w-]+$/);
    expect(hostShapeOf(cls)).toBe('custom:x.y/z:w_v-u');
  });

  it('is never another class', () => {
    for (const cls of [
      'drawsmith-custom-',
      'drawsmith-custom-_x',
      'drawsmith-custom-a_',
      'custom-step',
      'step',
      'drawsmith-shape',
    ])
      expect(hostShapeOf(cls)).toBeUndefined();
  });
});

describe('a host shape written as Mermaid', () => {
  it('is written as its stand-in, or a rectangle without one, with its class', () => {
    const out = toMermaid(flow(), { shapes: [STEP] });
    expect(out.text).toBe(
      [
        'flowchart',
        '  a(Charge)',
        '  b(Ship)',
        '  c[Unknown]',
        '  d[Plain]',
        '  a --> b',
        '  b --> c',
        '  c --> d',
        '  class a,b drawsmith-custom-acme_sstep_dv2',
        '  class c drawsmith-custom-not-given',
        '',
      ].join('\n')
    );
  });

  it('says once per shape what is not carried', () => {
    const out = toMermaid(flow(), { shapes: [STEP] });
    const standIns = out.warnings.filter(w => w.code === 'stand-in');
    expect(standIns.map(w => w.hostShape)).toEqual([
      {
        shape: NAME,
        standIn: 'round',
        nodes: ['a', 'b'],
        settings: ['a'],
        ports: ['a'],
        named: true,
      },
      {
        shape: 'custom:not-given',
        standIn: 'rect',
        nodes: ['c'],
        settings: [],
        ports: [],
        named: true,
      },
    ]);
    expect(standIns[0]?.id).toBe('a');
    expect(standIns[0]?.message).toContain('settings (meta) on 1 node ("a")');
    expect(standIns[0]?.message).toContain('connection points');
    // Settings and named ports are said by the shape's warning alone; a
    // side is still a port Mermaid cannot write.
    expect(out.warnings.map(w => w.message).join('\n')).not.toContain(
      'Host data (meta)'
    );
    expect(
      out.warnings.filter(w => w.message.startsWith('A port')).map(w => w.id)
    ).toEqual(['link:0']);
  });

  it('is read back as the shape, without its settings or named ports', () => {
    const doc = flow();
    const out = toMermaid(doc, { shapes: [STEP] });
    const read = fromMermaid(out.text);
    const again = expectValidDoc(read);
    expect(read.warnings).toEqual([]);
    expect(again.nodes).toEqual([
      { id: 'a', label: 'Charge', shape: NAME },
      { id: 'b', label: 'Ship', shape: NAME },
      { id: 'c', label: 'Unknown', shape: 'custom:not-given' },
      { id: 'd', label: 'Plain' },
    ]);
    expect(again.edges[0]).toEqual({ id: 'link:0', from: 'a', to: 'b' });
  });

  it('writes a document without host shapes exactly as before', () => {
    const doc: DiagramDoc = {
      version: 1,
      nodes: [{ id: 'a', label: 'A', meta: { x: 1 } }],
      edges: [],
    };
    expect(toMermaid(doc, { shapes: [STEP] })).toEqual(toMermaid(doc));
  });

  it('takes no stand-in that is not a built-in', () => {
    const odd = { ...STEP, standIn: 'blob' } as unknown as ShapeDefinition;
    const out = toMermaid(flow(), { shapes: [odd] });
    expect(out.text).toContain('  a[Charge]');
  });

  it.each([
    ['class', 'class a["Charge"]:::drawsmith-custom-acme_sstep_dv2'],
    ['er', 'a["Charge"]:::drawsmith-custom-acme_sstep_dv2'],
    ['state', 'class a,b drawsmith-custom-acme_sstep_dv2'],
    ['mindmap', ':::drawsmith-custom-acme_sstep_dv2'],
  ] as const)(
    'carries the shape in a %s diagram, and reads it back',
    (type, line) => {
      const doc: DiagramDoc = {
        version: 1,
        kind: type,
        nodes: [
          { id: 'a', label: 'Charge', shape: NAME },
          { id: 'b', label: 'Ship', shape: NAME },
        ],
        edges: [{ id: 'link:0', from: 'a', to: 'b' }],
      };
      const out = toMermaid(doc, {
        shapes: [{ ...STEP, standIn: type === 'state' ? 'round' : 'rect' }],
      });
      expect(out.text).toContain(line);
      const read = fromMermaid(out.text);
      expect(read.warnings.map(w => w.code)).not.toContain('unknown-class');
      expect(expectValidDoc(read).nodes.map(n => n.shape)).toEqual([
        NAME,
        NAME,
      ]);
    }
  );

  it.each(['sequence', 'architecture'] as const)(
    'in a %s diagram, which has no classes, keeps the stand-in and says the name is lost',
    type => {
      const doc: DiagramDoc = {
        version: 1,
        kind: type === 'architecture' ? 'network' : 'sequence',
        nodes: [
          {
            id: 'a',
            label: 'A',
            shape: NAME,
          },
          { id: 'b', label: 'B', shape: 'lifeline' },
        ],
        edges: [],
      };
      const out = toMermaid(doc, {
        type,
        shapes: [
          { ...STEP, standIn: type === 'sequence' ? 'lifeline' : 'rect' },
        ],
      });
      expect(out.text).not.toContain('drawsmith-custom');
      const [warning] = out.warnings.filter(w => w.code === 'stand-in');
      expect(warning?.hostShape?.named).toBe(false);
      expect(warning?.message).toContain('has no classes');
      const again = expectValidDoc(fromMermaid(out.text));
      expect(again.nodes.some(n => n.shape?.startsWith('custom:'))).toBe(false);
    }
  );
});

describe('a class read from Mermaid', () => {
  it('that a classDef defines is a style, never a shape', () => {
    const read = fromMermaid(
      'flowchart\n  a[A]\n  classDef drawsmith-custom-step fill:#ff0000\n  class a drawsmith-custom-step\n'
    );
    const [node] = expectValidDoc(read).nodes;
    expect(node?.shape).toBeUndefined();
    expect(node?.style).toEqual({ fill: '#ff0000' });
  });

  it('that names a host shape gives the node that shape in every way it can be written', () => {
    for (const text of [
      'flowchart\n  a[A]:::drawsmith-custom-step\n',
      'flowchart\n  a[A]\n  class a drawsmith-custom-step\n',
      'stateDiagram-v2\n  a:::drawsmith-custom-step\n',
      'classDiagram\n  class a\n  cssClass "a" drawsmith-custom-step\n',
    ]) {
      const read = fromMermaid(text);
      expect(read.warnings, text).toEqual([]);
      expect(expectValidDoc(read).nodes[0]?.shape, text).toBe('custom:step');
    }
  });

  it('that is not a host shape is still warned of', () => {
    const read = fromMermaid('flowchart\n  a[A]:::drawsmith-custom-\n');
    expect(read.warnings.map(w => w.code)).toContain('unknown-class');
  });
});
