import {
  type DiagramDoc,
  type DiagramNode,
  type Direction,
  type Meta,
  type Rule,
  registriesOf,
  runRules,
  shapePorts,
} from '@drawsmith/core';
import type { CanConnectQuestion } from '@drawsmith/core/edit';
import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  defineSteps,
  findLoop,
  hasStart,
  runStepRules,
  type StepSettings,
  type StepTypes,
  WORKFLOW_LABELS,
} from './index';

/** A small flow's types: a start, a typed middle, a join and a final. */
const STEP_TYPES = {
  start: { outs: [{ name: 'next', maxEdges: 1, type: 'rows' }] },
  pass: {
    ins: [{ name: 'in', accepts: 'rows', maxEdges: 1 }],
    outs: [
      { name: 'ok', required: true },
      { name: 'other', type: 'table', at: 0.8 },
    ],
    settings: { min: 100, tags: ['a', 'b'] },
    data: { icon: 'play', fields: ['min'] },
  },
  join: {
    ins: [
      { name: 'one', required: true },
      { name: 'two', required: true },
    ],
    outs: [{ name: 'out' }],
  },
  end: { ins: [{ name: 'in' }] },
} as const;

const stepTypes = defineSteps(STEP_TYPES, {
  labels: {
    stepTypes: { start: 'Start', pass: 'Pass' },
    ports: { ok: 'okay' },
  },
});

function node(
  id: string,
  stepType: string,
  extra: Partial<DiagramNode> = {}
): DiagramNode {
  return {
    id,
    shape: `custom:${stepType}`,
    x: 0,
    y: 0,
    w: 100,
    h: 60,
    ...extra,
  };
}

function doc(
  nodes: DiagramNode[],
  edges: DiagramDoc['edges'] = []
): DiagramDoc {
  return { version: 1, kind: 'flowchart', nodes, edges };
}

/** The question the editor asks for a line dragged to `to`. */
function ask(
  d: DiagramDoc,
  from: [string, string?],
  to: [string, string?],
  extra: Partial<CanConnectQuestion> = {}
) {
  return stepTypes.canConnect({
    from: { id: from[0], port: from[1] },
    to: { id: to[0], port: to[1] },
    dragging: 'to',
    doc: d,
    ...extra,
  });
}

describe('defineSteps', () => {
  it('makes one shape per step type with the rectangle’s size by default', () => {
    expect(stepTypes.pack.shapes.map(s => s.name)).toEqual([
      'custom:start',
      'custom:pass',
      'custom:join',
      'custom:end',
    ]);
    expect(stepTypes.pack.shapes[0]?.size).toEqual({ w: 138, h: 56 });
    expect(stepTypes.pack.rules.map(r => r.name)).toEqual([
      'custom:workflow/reachable',
      'custom:workflow/required-ports',
    ]);
  });

  it('places ins and outs on the sides of each direction', () => {
    const at: Record<Direction, string[]> = {
      LR: [
        'in:0,0.5,left',
        'ok:1,0.3333333333333333,right',
        'other:1,0.8,right',
      ],
      RL: [
        'in:1,0.5,right',
        'ok:0,0.3333333333333333,left',
        'other:0,0.8,left',
      ],
      TB: [
        'in:0.5,0,top',
        'ok:0.3333333333333333,1,bottom',
        'other:0.8,1,bottom',
      ],
      BT: ['in:0.5,1,bottom', 'ok:0.3333333333333333,0,top', 'other:0.8,0,top'],
    };
    for (const direction of ['LR', 'RL', 'TB', 'BT'] as const) {
      const k = defineSteps(STEP_TYPES, { direction });
      const shape = k.pack.shapes[1];
      if (!shape) throw new Error('no shape');
      const ports = shapePorts(shape, node('p', 'pass'));
      expect(ports.map(p => `${p.name}:${p.x},${p.y},${p.dir}`)).toEqual(
        at[direction]
      );
      expect(k.direction).toBe(direction);
    }
  });

  it('works out per-node ports, dropping bad and repeated names', () => {
    const k = defineSteps({
      ask: {
        ins: [{ name: 'in' }],
        outs: (_node, s) => [
          ...(s.replies as string[]).map(name => ({ name })),
          { name: 'fallback' },
        ],
        settings: { replies: ['yes'] },
      },
    });
    const n = node('q', 'ask', {
      meta: {
        settings: { replies: ['yes', 'no', 'left', 'in', 'yes', 'x y'] },
      },
    });
    expect(k.portsOf(n).outs.map(p => [p.name, p.at])).toEqual([
      ['yes', 1 / 4],
      ['no', 2 / 4],
      ['fallback', 3 / 4],
    ]);
    // The defaults where the node sets nothing.
    expect(k.portsOf(node('q', 'ask')).outs.map(p => p.name)).toEqual([
      'yes',
      'fallback',
    ]);
    const shape = k.pack.shapes[0];
    expect(typeof shape?.ports).toBe('function');
  });

  it('reads step types, settings, labels and new steps', () => {
    const n = node('p', 'pass', { meta: { settings: { min: 5 } } });
    expect(stepTypes.typeOf(n)).toBe('pass');
    expect(stepTypes.typeOf(node('x', 'other'))).toBeUndefined();
    expect(stepTypes.typeOf({ id: 'r', shape: 'rect' })).toBeUndefined();
    expect(stepTypes.typeOf(undefined)).toBeUndefined();
    expect(stepTypes.settingsOf(n)).toEqual({ min: 5, tags: ['a', 'b'] });
    expect(stepTypes.settingsOf(node('x', 'other'))).toEqual({});
    expect(stepTypes.labelOf('pass')).toBe('Pass');
    expect(stepTypes.labelOf('join')).toBe('join');
    expect(stepTypes.labelOf('pass', 'ok')).toBe('okay');
    expect(stepTypes.labelOf('pass', 'other')).toBe('other');
    expect(stepTypes.newStep('pass')).toEqual({
      shape: 'custom:pass',
      w: 138,
      h: 56,
      label: 'Pass',
    });
    expect(stepTypes.newStep('end', { label: 'Big', x: 4 })).toEqual({
      shape: 'custom:end',
      w: 138,
      h: 56,
      label: 'Big',
      x: 4,
    });
  });

  it('keeps shapes and rules under a namespace', () => {
    const k = defineSteps(STEP_TYPES, { namespace: 'etl' });
    expect(k.pack.shapes[0]?.name).toBe('custom:etl/start');
    expect(k.pack.rules.map(r => r.name)).toEqual([
      'custom:workflow/etl/reachable',
      'custom:workflow/etl/required-ports',
    ]);
    expect(hasStart(k).name).toBe('custom:workflow/etl/has-start');
    expect(k.typeOf(node('s', 'etl/start'))).toBe('start');
    expect(k.typeOf(node('s', 'start'))).toBeUndefined();
  });

  it('throws one error naming every problem', () => {
    expect(() =>
      defineSteps({
        'bad name': {},
        a: {
          ins: [{ name: 'left' }, { name: 'in' }],
          outs: [{ name: 'IN' }, { name: '.x' }],
        },
      })
    ).toThrow(
      /bad name.*not a valid custom: name.*a\.ins\[0\].*reserved.*a\.outs\[0\]: port name IN is used twice.*a\.outs\[1\]/
    );
  });

  it('types the host’s data by step type', () => {
    expectTypeOf(stepTypes.byName.pass.data.icon).toEqualTypeOf<'play'>();
    expectTypeOf(stepTypes.newStep)
      .parameter(0)
      .toEqualTypeOf<'start' | 'pass' | 'join' | 'end'>();
    // Step types of any map are step types.
    expectTypeOf(stepTypes).toMatchTypeOf<StepTypes>();
    // Settings go into a node's meta as they are, with no cast.
    const settings: StepSettings = stepTypes.settingsOf(node('p', 'pass'));
    const written: DiagramNode = {
      id: 'q',
      shape: 'custom:pass',
      meta: { settings },
    };
    expectTypeOf<StepSettings>().toMatchTypeOf<Meta[string]>();
    expect(stepTypes.settingsOf(written)).toEqual({
      min: 100,
      tags: ['a', 'b'],
    });
    // @ts-expect-error: no such type
    expect(() => stepTypes.newStep('nothing')).toThrow(/no step type/);
  });
});

describe('the connection rule', () => {
  const d = doc(
    [
      node('s', 'start', { label: 'Read' }),
      node('p', 'pass', { label: 'Check' }),
      node('j', 'join'),
      node('e', 'end', { label: 'Done' }),
      node('e2', 'end'),
      { id: 'note', shape: 'rect' as const },
    ],
    [
      { id: 'e1', from: 's', fromPort: 'next', to: 'p', toPort: 'in' },
      { id: 'e2', from: 'p', fromPort: 'ok', to: 'e', toPort: 'in' },
    ]
  );
  const refused = (reason: string) => ({ allowed: false, reason });

  it('answers each row in order, with its words', () => {
    // 1. A node that is not a step.
    expect(ask(d, ['p', 'ok'], ['note'])).toBe(true);
    // 2. Itself, before anything else.
    expect(ask(d, ['s', 'next'], ['s', 'next'])).toEqual(
      refused('A step cannot connect to itself.')
    );
    // 3. Into a start, even dropped on its body.
    expect(ask(d, ['p', 'ok'], ['s'])).toEqual(
      refused('Read starts the flow, so no line goes into it.')
    );
    // 4. Out of a final step.
    expect(ask(d, ['e', 'in'], ['j', 'one'])).toEqual(
      refused('Done is a final step, so no line leaves it.')
    );
    // 5. A body: no reason, so the editor finds a port.
    expect(ask(d, ['p', 'ok'], ['j'])).toBe(false);
    expect(ask(d, ['p', 'ok'], ['j', 'one'])).not.toBe(false);
    // 6. From an in, or into an out.
    expect(ask(d, ['p', 'in'], ['j', 'one'])).toEqual(
      refused('A line goes from an out port to an in port.')
    );
    expect(ask(d, ['p', 'ok'], ['j', 'out'])).toEqual(
      refused('A line goes from an out port to an in port.')
    );
    // 7. A type the in does not take.
    const d2 = doc([...d.nodes, node('p2', 'pass', { label: 'Second' })]);
    expect(ask(d2, ['p', 'other'], ['p2', 'in'])).toEqual(
      refused('in on Second does not take what other gives.')
    );
    // 8. A full out, then a full in.
    expect(ask(d, ['s', 'next'], ['j', 'one'])).toEqual(
      refused('next on Read takes no more lines.')
    );
    const d3 = doc(
      [...d.nodes, node('s2', 'start', { label: 'Other' })],
      d.edges
    );
    expect(ask(d3, ['s2', 'next'], ['p', 'in'])).toEqual(
      refused('in on Check takes no more lines.')
    );
    // The edge being moved is not counted.
    expect(
      ask(d3, ['s2', 'next'], ['p', 'in'], {
        edge: d.edges[0],
        dragging: 'from',
      })
    ).toBe(true);
    // Allowed.
    expect(ask(d, ['p', 'ok'], ['j', 'one'])).toBe(true);
  });

  it('reads a side by the way the flow runs', () => {
    const d2 = doc([...d.nodes, node('p2', 'pass')]);
    // The end not being dragged, with no port: its first out.
    expect(ask(d2, ['j'], ['e2', 'in'])).toBe(true);
    // Dropped on the ins' side or a side across the flow: a bare no, so
    // the editor takes the nearest in it allows and stores it by name.
    expect(ask(d2, ['j', 'out'], ['p2', 'left'])).toBe(false);
    expect(ask(d2, ['j', 'out'], ['p2', 'top'])).toBe(false);
    // Dropped on the outs' side: a bare no as well, so the reason the
    // editor shows is the one of the port it would take.
    expect(ask(d2, ['j', 'out'], ['p2', 'right'])).toBe(false);
    // From the ins' side (an in's point is there): refused the same way.
    expect(ask(d2, ['p2', 'left'], ['e2', 'in'])).toEqual(
      refused('A line goes from an out port to an in port.')
    );
    // From the outs' side: the first out with room. Check's ok is free.
    expect(ask(d2, ['p2', 'right'], ['e2', 'in'])).toBe(true);
    // The sides across the flow, at the end not being chosen, are the
    // first out and the first in.
    expect(ask(d2, ['j', 'top'], ['e2', 'in'])).toBe(true);
    expect(ask(d2, ['j', 'out'], ['e2', 'bottom'], { dragging: 'from' })).toBe(
      true
    );
    // A start's one out is full, so from its side it is refused as full.
    expect(ask(d, ['s', 'right'], ['j', 'one'])).toEqual(
      refused('next on Read takes no more lines.')
    );
    // Under TB, the ins sit on top.
    const tb = defineSteps(STEP_TYPES, { direction: 'TB' });
    const q = (port: string) =>
      tb.canConnect({
        from: { id: 'j', port: 'out' },
        to: { id: 'p2', port },
        dragging: 'to',
        doc: d2,
      });
    expect(q('top')).toBe(false);
    expect(q('in')).toBe(true);
    // The other end on the outs' side, top under TB, is refused.
    expect(
      tb.canConnect({
        from: { id: 'j', port: 'top' },
        to: { id: 'p2', port: 'in' },
        dragging: 'to',
        doc: d2,
      })
    ).toEqual(refused('A line goes from an out port to an in port.'));
  });

  it('takes the first port with room for a side on its own ports', () => {
    const k = defineSteps({
      two: {
        outs: [
          { name: 'a', maxEdges: 1 },
          { name: 'b', maxEdges: 1 },
        ],
      },
      end: { ins: [{ name: 'in' }] },
    });
    const two = doc(
      [node('t', 'two'), node('x', 'end'), node('y', 'end'), node('z', 'end')],
      [
        { id: 'l1', from: 't', fromPort: 'right', to: 'x', toPort: 'in' },
        { id: 'l2', from: 't', fromPort: 'a', to: 'y', toPort: 'in' },
      ]
    );
    // The named line holds a, so the side's line is at b.
    expect(k.freePorts(two, 't').outs).toEqual([]);
    expect(
      k.canConnect({
        from: { id: 't', port: 'right' },
        to: { id: 'z', port: 'in' },
        dragging: 'to',
        doc: two,
      })
    ).toEqual(refused('a on two takes no more lines.'));
  });

  it('leaves a line stored on a refused side out of the flow', () => {
    const k = defineSteps({
      start: { outs: [{ name: 'next', required: true }] },
      end: { ins: [{ name: 'in', required: true }] },
    });
    const back = doc(
      [node('s', 'start'), node('e', 'end')],
      [{ id: 'l', from: 's', fromPort: 'left', to: 'e', toPort: 'in' }]
    );
    expect(
      runStepRules(back, [...k.pack.rules]).map(r => [r.code, r.step])
    ).toEqual([
      ['unreachable', 'e'],
      ['port-unconnected', 's'],
      ['port-unconnected', 'e'],
    ]);
    expect(k.freePorts(back, 's').outs.map(p => p.name)).toEqual(['next']);
  });

  it('refuses a loop only under loops none', () => {
    const k = defineSteps(STEP_TYPES, { loops: 'none' });
    const loop = doc(
      [node('a', 'join'), node('b', 'join')],
      [{ id: 'ab', from: 'a', fromPort: 'out', to: 'b', toPort: 'one' }]
    );
    const q = {
      from: { id: 'b', port: 'out' },
      to: { id: 'a', port: 'one' },
      dragging: 'to' as const,
      doc: loop,
    };
    expect(k.canConnect(q)).toEqual(refused('That line would close a loop.'));
    expect(stepTypes.canConnect(q)).toBe(true);
  });

  it('uses the words it was given', () => {
    const k = defineSteps(STEP_TYPES, {
      labels: {
        refusals: { ...WORKFLOW_LABELS.refusals, itself: () => 'No.' },
      },
    });
    expect(
      k.canConnect({
        from: { id: 's', port: 'next' },
        to: { id: 's' },
        dragging: 'to',
        doc: d,
      })
    ).toEqual(refused('No.'));
  });
});

describe('the flow', () => {
  it('names both ports of a line however it is stored, one way', () => {
    // A line stored by port names, one by sides and one with no ports, as
    // an older file has them, and one into a node that is not a step.
    const d = doc(
      [
        node('s', 'start'),
        node('p', 'pass'),
        node('j', 'join'),
        { id: 'x', shape: 'rect' },
      ],
      [
        { id: 'named', from: 's', fromPort: 'next', to: 'p', toPort: 'in' },
        { id: 'sides', from: 'p', fromPort: 'right', to: 'j', toPort: 'left' },
        { id: 'bare', from: 'p', to: 'j' },
        { id: 'away', from: 'j', to: 'x' },
        { id: 'wrong', from: 'p', fromPort: 'nowhere', to: 'j' },
      ]
    );
    expect(stepTypes.lineOf(d, 'named')).toEqual({
      id: 'named',
      from: 's',
      fromPort: 'next',
      to: 'p',
      toPort: 'in',
    });
    expect(stepTypes.lineOf(d, 'sides')).toMatchObject({
      fromPort: 'ok',
      toPort: 'one',
    });
    expect(stepTypes.lineOf(d, 'bare')).toMatchObject({
      fromPort: 'ok',
      toPort: 'one',
    });
    expect(stepTypes.lineOf(d, 'away')).toBeNull();
    expect(stepTypes.lineOf(d, 'wrong')).toBeNull();
    expect(stepTypes.lineOf(d, 'none')).toBeNull();
    // Read once per document: the same answer, the same object.
    expect(stepTypes.lineOf(d, 'sides')).toBe(stepTypes.lineOf(d, 'sides'));
  });

  it('reads an edge with no port, or a side, at the first out and in', () => {
    const d = doc(
      [
        node('s', 'start'),
        node('j', 'join'),
        node('j2', 'join'),
        node('n', 'start'),
      ],
      [
        { id: 'a', from: 's', to: 'j' },
        { id: 'b', from: 's', fromPort: 'right', to: 'j2', toPort: 'one' },
        // A start has no in, so this edge is not in the flow.
        { id: 'c', from: 'j', to: 'n' },
      ]
    );
    expect(stepTypes.freePorts(d, 's').outs).toEqual([]);
    expect(stepTypes.freePorts(d, 's', 'a').outs).toEqual([]);
    expect(stepTypes.freePorts(d, 's', 'a').ins).toEqual([]);
    const fresh = doc([node('s', 'start')]);
    expect(stepTypes.freePorts(fresh, 's').outs.map(p => p.name)).toEqual([
      'next',
    ]);
    // Both edges hold `next`; leave out one and it is still full.
    const free = stepTypes.freePorts(
      doc(d.nodes, [d.edges[0] as DiagramDoc['edges'][number]]),
      's',
      'a'
    );
    expect(free.outs.map(p => p.name)).toEqual(['next']);
    const required = runStepRules(d, stepTypes.pack.rules).filter(
      r => r.code === 'port-unconnected'
    );
    // j's one is held by edge a, j2's one by edge b.
    expect(required.map(r => `${r.step}.${r.port}`)).toEqual([
      'j.two',
      'j2.two',
    ]);
  });
});

describe('the rules', () => {
  const flow = doc(
    [
      node('s', 'start', { label: 'Read' }),
      node('p', 'pass'),
      node('lost', 'end', { label: 'Lost' }),
      { id: 'note', shape: 'rect' as const },
    ],
    [
      { id: 'e1', from: 's', fromPort: 'next', to: 'p', toPort: 'in' },
      { id: 'e2', from: 'p', fromPort: 'ok', to: 'note' },
    ]
  );

  it('find steps no start reaches and required ports with no line', () => {
    expect(runStepRules(flow, stepTypes.pack.rules)).toEqual([
      {
        rule: 'custom:workflow/reachable',
        path: 'nodes[2]',
        code: 'unreachable',
        message: 'Nothing reaches Lost.',
        step: 'lost',
      },
      {
        rule: 'custom:workflow/required-ports',
        path: 'nodes[1]',
        code: 'port-unconnected',
        message: 'Pass has no line at okay.',
        step: 'p',
        port: 'ok',
      },
    ]);
  });

  it('say nothing is reached only when there is a start, which hasStart asks', () => {
    const none = doc([node('p', 'pass'), node('e', 'end')]);
    const rules = [...stepTypes.pack.rules, hasStart(stepTypes)];
    expect(runStepRules(none, rules).map(r => [r.code, r.path])).toEqual([
      ['port-unconnected', 'nodes[0]'],
      ['no-start', ''],
    ]);
    expect(
      runStepRules(doc([{ id: 'n', shape: 'rect' as const }]), rules)
    ).toEqual([]);
  });

  it('runStepRules reports as runRules does, a throwing rule included', () => {
    const throws: Rule = {
      name: 'custom:throws',
      check: () => {
        throw new Error('boom');
      },
    };
    const odd: Rule = {
      name: 'custom:odd',
      check: () => 'no' as never,
    };
    const rules = [throws, ...stepTypes.pack.rules, odd];
    const plain = runRules(flow, rules);
    const kept = runStepRules(flow, rules);
    expect(kept.map(({ step: _s, port: _p, ...r }) => r)).toEqual(plain);
    expect(kept[0]).toEqual(plain[0]);
    expect(kept.at(-1)).toEqual(plain.at(-1));
  });

  it('runStepRules throws for a bad list as runRules does', () => {
    const bad = [stepTypes.pack.rules[0], stepTypes.pack.rules[0]] as Rule[];
    expect(() => runRules(flow, bad)).toThrow();
    const message = (() => {
      try {
        runRules(flow, bad);
      } catch (e) {
        return String(e);
      }
    })();
    expect(() => runStepRules(flow, bad)).toThrow(
      message?.replace(/^Error: /, '')
    );
    const notRules = [{ name: 'custom:x' }] as unknown as Rule[];
    expect(() => runStepRules(flow, notRules)).toThrow();
  });
});

describe('findLoop', () => {
  const d = doc(
    [
      node('a', 'join'),
      node('b', 'join'),
      node('w', 'join'),
      node('c', 'join'),
    ],
    [
      { id: 'ab', from: 'a', to: 'b' },
      { id: 'bw', from: 'b', to: 'w' },
      { id: 'wc', from: 'w', to: 'c' },
      { id: 'bc', from: 'b', to: 'c' },
    ]
  );

  it('gives the nodes from `to` round to `from`, the shortest way', () => {
    expect(findLoop(d, 'c', 'a')).toEqual(['a', 'b', 'c']);
    expect(findLoop(d, 'a', 'c')).toBeUndefined();
    expect(findLoop(d, 'a', 'a')).toEqual(['a']);
  });

  it('leaves out the edge `without`', () => {
    expect(findLoop(d, 'c', 'a', { without: 'bc' })).toEqual([
      'a',
      'b',
      'w',
      'c',
    ]);
    expect(findLoop(d, 'c', 'b', { without: 'ab' })).toEqual(['b', 'c']);
  });

  it('asks passes about every node on the way, both ends included', () => {
    const asked: string[] = [];
    const passes = (n: DiagramNode) => {
      asked.push(n.id);
      return n.id !== 'w';
    };
    expect(findLoop(d, 'c', 'a', { without: 'bc', passes })).toBeUndefined();
    expect(asked).toContain('c');
    expect(asked).toContain('a');
    expect(
      findLoop(d, 'w', 'a', { passes: n => n.id !== 'w' })
    ).toBeUndefined();
    expect(findLoop(d, 'c', 'a', { passes: n => n.id !== 'w' })).toEqual([
      'a',
      'b',
      'c',
    ]);
  });
});

describe('the kind defineSteps makes', () => {
  it('offers each step type as a node, named by its words', () => {
    const steps = defineSteps(STEP_TYPES, {
      labels: { stepTypes: { start: 'Begin' } },
    });
    const kind = steps.kind;
    expect(kind.name).toBe('custom:workflow');
    expect(kind.label).toBe('Workflow');
    expect(kind.grouped).toBe('never');
    expect(Object.keys(kind.nodes ?? {})).toEqual(Object.keys(STEP_TYPES));
    expect(kind.nodes?.start).toEqual({
      shape: 'custom:start',
      label: 'Begin',
      w: steps.pack.shapes[0]?.size.w,
      h: steps.pack.shapes[0]?.size.h,
    });
    expect(kind.words?.start).toBe('Begin');
    expect(kind.words?.pass).toBe('pass');
    expect(kind.canConnect).toBe(steps.canConnect);
    expect(Object.keys(kind.rules ?? {})).toEqual([
      'reachable',
      'required-ports',
    ]);
    expect(Object.isFrozen(kind)).toBe(true);
  });

  it('gives a type’s icon and look to its new steps and to its node', () => {
    const steps = defineSteps({
      ask: { outs: [{ name: 'out' }], icon: 'user' },
      wait: {
        ins: [{ name: 'in' }],
        icon: 'clock',
        style: { color: 'amber', iconPlace: 'above' },
      },
      end: { ins: [{ name: 'in' }], style: { color: 'teal' } },
    });
    expect(steps.newStep('ask')).toMatchObject({
      icon: 'user',
      style: { iconPlace: 'before' },
    });
    expect(steps.newStep('wait').style).toEqual({
      color: 'amber',
      iconPlace: 'above',
    });
    // The style given is laid over the type's, and the rest over all.
    expect(
      steps.newStep('ask', { style: { fill: 'sky' }, icon: 'bell' })
    ).toMatchObject({
      icon: 'bell',
      style: { iconPlace: 'before', fill: 'sky' },
    });
    expect(steps.newStep('end')).not.toHaveProperty('icon');
    expect(steps.newStep('end').style).toEqual({ color: 'teal' });
    expect(steps.kind.nodes?.ask).toMatchObject({
      icon: 'user',
      style: { iconPlace: 'before' },
    });
    expect(steps.kind.nodes?.end).not.toHaveProperty('icon');
    expect(defineSteps(STEP_TYPES).newStep('start')).not.toHaveProperty(
      'style'
    );
  });

  it('is named by the words given, in any language', () => {
    const steps = defineSteps(STEP_TYPES, {
      labels: { kind: 'الموافقات' },
    });
    expect(steps.kind.label).toBe('الموافقات');
    expect(steps.labels.kind).toBe('الموافقات');
    expect(defineSteps(STEP_TYPES).labels.kind).toBe('Workflow');
  });

  it('brings the shapes its steps are drawn with, which a host may still give', () => {
    const steps = defineSteps(STEP_TYPES);
    expect(steps.kind.shapes).toBe(steps.pack.shapes);
    const alone = registriesOf({ kinds: [steps.kind] }).shapes;
    expect(alone.has('custom:start')).toBe(true);
    const both = registriesOf({
      shapes: steps.pack.shapes,
      kinds: [steps.kind],
    }).shapes;
    expect(both.names().filter(n => n.startsWith('custom:'))).toEqual(
      steps.pack.shapes.map(s => s.name)
    );
  });

  it('is named by the namespace, as the rules are', () => {
    const steps = defineSteps(STEP_TYPES, { namespace: 'etl' });
    expect(steps.kind.name).toBe('custom:workflow/etl');
    expect(steps.kind.nodes?.start?.shape).toBe('custom:etl/start');
    expect(steps.pack.rules.map(r => r.name)).toEqual([
      'custom:workflow/etl/reachable',
      'custom:workflow/etl/required-ports',
    ]);
  });
});
