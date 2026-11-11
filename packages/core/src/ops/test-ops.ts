/* Test support: seeded generators of op batches, valid and not, and of small
   sequence diagrams whose message indices matter. Nothing in the package
   entry imports this. */

import type { Rand } from '../coerce/test-docs';
import { pick } from '../coerce/test-docs';
import { BUILTIN_SHAPES, PALETTE_KEYS } from '../model/constants';
import type { DiagramDoc } from '../model/types';

type Obj = Record<string, unknown>;

/** A sequence diagram: lifelines, messages between them, and fragments,
 *  notes and activation bars whose indices point at the messages. */
export function sequenceDoc(rand: Rand): DiagramDoc {
  const nodes: Obj[] = [];
  const edges: Obj[] = [];
  const lifelines = 2 + Math.floor(rand() * 3);
  for (let i = 0; i < lifelines; i++) {
    const n: Obj = { id: `p${i}`, shape: 'lifeline', label: `P${i}` };
    if (rand() < 0.5) Object.assign(n, { x: i * 200, y: 0 });
    if (rand() < 0.3) n.createAt = Math.floor(rand() * 6);
    if (rand() < 0.3) n.destroyAt = Math.floor(rand() * 8);
    nodes.push(n);
  }
  // Lifelines may be pinned to each other, even in a loop.
  if (rand() < 0.15) {
    (nodes[0] as Obj).lifeline = 'p1';
    (nodes[1] as Obj).lifeline = rand() < 0.5 ? 'p0' : 'p1';
  }
  const messages = Math.floor(rand() * 8);
  for (let i = 0; i < messages; i++) {
    edges.push({
      id: `m${i}`,
      from: `p${Math.floor(rand() * lifelines)}`,
      to: `p${Math.floor(rand() * lifelines)}`,
      variant: 'message',
      label: `call ${i}`,
      ...(rand() < 0.3 ? { y: 100 + i * 40 } : {}),
    });
    if (rand() < 0.3) edges.push({ id: `f${i}`, from: 'p0', to: 'p1' });
  }
  const extras = Math.floor(rand() * 5);
  for (let i = 0; i < extras; i++) {
    const from = Math.floor(rand() * (messages + 2));
    const to = from + Math.floor(rand() * 3);
    const n: Obj = {
      id: `x${i}`,
      shape: pick(rand, ['fragment', 'note', 'rect']),
      messageRange: { from, to },
    };
    if (n.shape === 'fragment' && rand() < 0.6)
      n.branches = [{ at: from + 1, label: 'else' }];
    if (n.shape === 'rect') {
      n.lifeline = `p${Math.floor(rand() * lifelines)}`;
      if (rand() < 0.5) Object.assign(n, { x: 10, y: 20 });
    }
    nodes.push(n);
  }
  const doc: Obj = { version: 1, kind: 'sequence', nodes, edges };
  if (rand() < 0.3) {
    doc.groups = [{ id: 'box', label: 'Backend' }];
    (nodes[0] as Obj).group = 'box';
  }
  return doc as unknown as DiagramDoc;
}

interface Pools {
  nodes: string[];
  groups: string[];
  edges: string[];
  lifelines: string[];
  all: string[];
}

function pools(doc: DiagramDoc): Pools {
  const nodes = doc.nodes.map(n => n.id);
  const groups = (doc.groups ?? []).map(g => g.id);
  const edges = doc.edges.map(e => e.id);
  return {
    nodes,
    groups,
    edges,
    lifelines: doc.nodes.filter(n => n.shape === 'lifeline').map(n => n.id),
    all: [...nodes, ...groups, ...edges],
  };
}

/** Mostly an id that exists, sometimes one that does not. */
function anId(rand: Rand, ids: string[], miss = 0.05): string {
  if (ids.length === 0 || rand() < miss)
    return pick(rand, ['ghost', 'n1', 'e1', 'g1']);
  return pick(rand, ids);
}

function small(rand: Rand): number {
  return Math.round((rand() - 0.5) * 400);
}

function nodeFields(rand: Rand, p: Pools): Obj {
  const o: Obj = {};
  if (rand() < 0.5) o.label = pick(rand, ['Queue', '', 'two\nlines', 'طابور']);
  if (rand() < 0.3)
    o.shape = pick(rand, [...BUILTIN_SHAPES.slice(0, 14), 'blob']);
  const r = rand();
  if (r < 0.4) Object.assign(o, { x: small(rand), y: small(rand) });
  else if (r < 0.45) o.x = small(rand);
  if (rand() < 0.2) o.w = pick(rand, [120, '80', -1]);
  if (rand() < 0.2 && p.groups.length) o.group = anId(rand, p.groups, 0.1);
  if (rand() < 0.1)
    o.lifeline = anId(rand, rand() < 0.8 ? p.lifelines : p.nodes);
  if (rand() < 0.1) o.createAt = Math.floor(rand() * 5);
  if (rand() < 0.1)
    o.messageRange = { from: 1, to: 1 + Math.floor(rand() * 3) };
  if (rand() < 0.2) o.color = pick(rand, [...PALETTE_KEYS, 'blurple']);
  if (rand() < 0.2) o.style = { fill: '#fff', fontWeight: 'bold' };
  if (rand() < 0.1) o.text = 'via alias';
  if (rand() < 0.1) o.shadow = true;
  if (rand() < 0.15)
    o.meta = { acme: { id: 7 }, $drawsmith: { shape: 'blob' } };
  if (rand() < 0.05) o.locked = true;
  return o;
}

function groupFields(rand: Rand, p: Pools): Obj {
  const o: Obj = {};
  if (rand() < 0.5) o.label = 'Backend';
  if (rand() < 0.3 && p.groups.length) o.parent = anId(rand, p.groups, 0.1);
  const r = rand();
  if (r < 0.2) Object.assign(o, { x: 0, y: 0, w: 300, h: 200 });
  else if (r < 0.25) o.w = 300;
  if (rand() < 0.2) o.style = { color: 'indigo' };
  return o;
}

function edgeFields(rand: Rand, p: Pools): Obj {
  const o: Obj = {};
  if (rand() < 0.4) o.label = pick(rand, ['jobs', '', 'yes']);
  if (rand() < 0.3) o.variant = pick(rand, ['message', 'flow']);
  if (rand() < 0.2) o.fromPort = pick(rand, ['right', 'out2', 'auto']);
  if (rand() < 0.2) o.toPort = pick(rand, ['left', 'in']);
  if (rand() < 0.15) o.waypoints = [{ x: small(rand), y: small(rand) }, [1, 2]];
  if (rand() < 0.1) o.y = small(rand);
  if (rand() < 0.1) o.routing = pick(rand, ['bezier', 'straight']);
  if (rand() < 0.1) o.source = anId(rand, p.nodes);
  if (rand() < 0.1) o.meta = { acme: 1 };
  return o;
}

function fieldsFor(rand: Rand, kind: string, p: Pools): Obj {
  if (kind === 'node') return nodeFields(rand, p);
  if (kind === 'group') return groupFields(rand, p);
  return edgeFields(rand, p);
}

function kindOf(doc: DiagramDoc, id: string): string | undefined {
  if (doc.nodes.some(n => n.id === id)) return 'node';
  if (doc.groups?.some(g => g.id === id)) return 'group';
  if (doc.edges.some(e => e.id === id)) return 'edge';
  return undefined;
}

function elementOf(doc: DiagramDoc, id: string): Obj | undefined {
  return (doc.nodes.find(n => n.id === id) ??
    doc.groups?.find(g => g.id === id) ??
    doc.edges.find(e => e.id === id)) as Obj | undefined;
}

/** One op for `doc`: usually one that applies, sometimes one that is
 *  refused, now and then one that is not an op at all. */
export function randomOp(rand: Rand, doc: DiagramDoc): unknown {
  const p = pools(doc);
  const r = rand();
  if (r < 0.01)
    return pick(rand, [
      null,
      'remove',
      { op: 'delete', id: 'a' },
      { op: 'add' },
    ]);
  const op = pick(rand, [
    'add',
    'add',
    'connect',
    'connect',
    'update',
    'update',
    'update',
    'replace',
    'remove',
    'remove',
    'move',
    'group',
    'ungroup',
    'reorder',
    'reorder',
    'document',
  ]);
  switch (op) {
    case 'add': {
      const kind = pick(rand, ['node', 'node', 'group', 'edge']);
      const content = fieldsFor(rand, kind, p);
      if (kind === 'edge') {
        content.from = anId(rand, [...p.nodes, ...p.groups]);
        content.to = anId(rand, [...p.nodes, ...p.groups]);
      }
      if (rand() < 0.3)
        content.id =
          rand() < 0.15
            ? anId(rand, p.all, 0)
            : `new${Math.floor(rand() * 1e6)}`;
      const o: Obj = { op, [kind]: content };
      if (rand() < 0.3) {
        const length =
          kind === 'node'
            ? p.nodes.length
            : kind === 'group'
              ? p.groups.length
              : p.edges.length;
        o.at = Math.floor(rand() * (length + 2));
      }
      return o;
    }
    case 'connect': {
      const o: Obj = {
        op,
        from: anId(rand, [
          ...p.nodes,
          ...p.groups,
          ...(rand() < 0.05 ? p.edges : []),
        ]),
        to: anId(rand, [...p.nodes, ...p.groups]),
      };
      if (rand() < 0.6) o.edge = edgeFields(rand, p);
      if (rand() < 0.3) o.at = Math.floor(rand() * (p.edges.length + 1));
      return o;
    }
    case 'update': {
      const id = anId(rand, p.all);
      const kind = kindOf(doc, id) ?? 'node';
      const set = fieldsFor(rand, kind, p);
      if (kind === 'edge' && rand() < 0.3)
        set[pick(rand, ['from', 'to'])] = anId(rand, [...p.nodes, ...p.groups]);
      if (kind === 'node' && rand() < 0.1) set.shape = 'rect';
      if (rand() < 0.1) set.label = null;
      if (rand() < 0.05) set.id = 'renamed';
      const o: Obj = { op, id, set };
      if (rand() < 0.3)
        o.unset = [
          pick(rand, [
            'label',
            'style.color',
            'style',
            'meta.acme',
            'x',
            'w',
            'group',
            'variant',
            'waypoints',
            'fromPort',
            'to',
          ]),
        ];
      if (rand() < 0.2) {
        o.unset = ['x', 'y'];
        if (kind === 'group') o.unset = ['x', 'y', 'w', 'h'];
      }
      return o;
    }
    case 'replace': {
      const id = anId(rand, p.all);
      const kind = kindOf(doc, id) ?? 'node';
      const el = elementOf(doc, id) ?? { id };
      const content: Obj = { ...el, ...fieldsFor(rand, kind, p) };
      if (rand() < 0.3) delete content.label;
      return { op, [rand() < 0.05 ? 'group' : kind]: content };
    }
    case 'remove':
      return { op, id: anId(rand, p.all) };
    case 'move': {
      const ids = Array.from({ length: 1 + Math.floor(rand() * 3) }, () =>
        anId(rand, [...p.nodes, ...p.groups, ...(rand() < 0.05 ? p.edges : [])])
      );
      const by =
        rand() < 0.03 ? { x: 2e7, y: 0 } : { x: small(rand), y: small(rand) };
      return { op, ids, by };
    }
    case 'group': {
      const ids = Array.from({ length: 1 + Math.floor(rand() * 3) }, () =>
        anId(rand, [...p.nodes, ...p.groups, ...(rand() < 0.05 ? p.edges : [])])
      );
      const o: Obj = { op, ids };
      if (rand() < 0.5) o.group = groupFields(rand, p);
      return o;
    }
    case 'ungroup':
      return { op, id: anId(rand, rand() < 0.9 ? p.groups : p.nodes) };
    case 'reorder': {
      const id = anId(rand, rand() < 0.6 ? p.edges : p.all);
      const kind = kindOf(doc, id);
      const length =
        kind === 'node'
          ? p.nodes.length
          : kind === 'group'
            ? p.groups.length
            : p.edges.length;
      return { op, id, to: Math.floor(rand() * (length + 1)) };
    }
    default: {
      const o: Obj = { op };
      const set: Obj = {};
      if (rand() < 0.5) set.direction = pick(rand, ['LR', 'TD', 'XX']);
      if (rand() < 0.3) set.kind = 'sequence';
      if (rand() < 0.3) set.meta = { editor: { grid: 'lines' } };
      if (rand() < 0.2) set.background = null;
      if (rand() < 0.1) set.grid = 'dots';
      if (rand() < 0.05) set.groups = [];
      o.set = set;
      if (rand() < 0.3)
        o.unset = [
          pick(rand, [
            'kind',
            'meta',
            'meta.editor',
            'layout',
            'groups',
            'nodes',
          ]),
        ];
      return o;
    }
  }
}

/** A batch of one to `max` ops, each written for the document as the ops
 *  before it would leave it if they applied. */
export function randomBatch(
  rand: Rand,
  doc: DiagramDoc,
  apply: (doc: DiagramDoc, ops: unknown[]) => DiagramDoc | undefined,
  max = 5
): unknown[] {
  const ops: unknown[] = [];
  let cur = doc;
  const n = 1 + Math.floor(rand() * max);
  for (let i = 0; i < n; i++) {
    const op = randomOp(rand, cur);
    ops.push(op);
    cur = apply(cur, [op]) ?? cur;
  }
  return ops;
}
