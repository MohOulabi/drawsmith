/* Test support: seeded generators of valid documents and of model-style
   garbage. Nothing in the package entry imports this. */

import {
  ALIGNS,
  ARROW_HEADS,
  BUILTIN_KINDS,
  BUILTIN_LAYOUTS,
  BUILTIN_SHAPES,
  DASH_STYLES,
  DIRECTIONS,
  EDGE_JUMPS,
  EDGE_VARIANTS,
  FONT_KEYS,
  FONT_WEIGHTS,
  GRADIENT_DIRECTIONS,
  GROUP_LAYOUTS,
  ICON_PLACES,
  LIMITS,
  LOOP_SIDES,
  MESSAGE_TYPES,
  NOTE_SIDES,
  PALETTE_KEYS,
  RAIL_STYLES,
  ROUTINGS,
  SIDES,
  STACK_AXES,
  VALIGNS,
} from '../model/constants';
import type { DiagramDoc, JsonValue } from '../model/types';

export type Rand = () => number;
type Obj = Record<string, unknown>;

/** A small seeded generator, so a failure reproduces. */
export function mulberry32(seed: number): Rand {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pick<T>(rand: Rand, xs: readonly T[]): T {
  return xs[Math.floor(rand() * xs.length)] as T;
}

/** An object with its keys in random order, so key order is tested too. */
function shuffled(rand: Rand, o: Obj): Obj {
  const keys = Object.keys(o);
  for (let i = keys.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [keys[i], keys[j]] = [keys[j] as string, keys[i] as string];
  }
  const out: Obj = {};
  for (const k of keys) out[k] = o[k];
  return out;
}

/** Fills `o` with each field of `fields` that the coin allows. */
function some(rand: Rand, p: number, fields: Record<string, () => unknown>) {
  const o: Obj = {};
  for (const [k, make] of Object.entries(fields)) if (rand() < p) o[k] = make();
  return o;
}

const STEMS = [
  'a',
  'n1',
  'e_0',
  'api',
  'constructor',
  'toString',
  '__proto__x',
  'طلب',
  'a b/c',
  '😀',
  '0',
  '-',
];

function texts(rand: Rand): string {
  return pick(rand, [
    '',
    'Label',
    'two\nlines',
    'مراجعة الطلب',
    '«x»',
    ' ',
    'x'.repeat(LIMITS.textLength),
    '😀'.repeat(10),
  ]);
}

function number(rand: Rand, min: number, max: number, int = false): number {
  const r = rand();
  if (r < 0.1) return min;
  if (r < 0.2) return max;
  const x = min + rand() * (max - min);
  return int ? Math.floor(x) : x;
}

const coordinate = (rand: Rand) =>
  number(rand, -LIMITS.coordinate, LIMITS.coordinate);
const size = (rand: Rand) =>
  rand() < 0.1 ? Number.MIN_VALUE : number(rand, 1, LIMITS.size);
const inset = (rand: Rand) => number(rand, 0, LIMITS.inset);
const index = (rand: Rand) => number(rand, 0, LIMITS.messageIndex, true);

function color(rand: Rand): string {
  return pick(rand, [...PALETTE_KEYS, '#fff', '#0EA5E9', '#0ea5e980']);
}

function font(rand: Rand): string {
  return pick(rand, [...FONT_KEYS, '"IBM Plex Sans", sans-serif', 'Inter']);
}

function json(rand: Rand, depth: number): JsonValue {
  const r = rand();
  if (depth > 3 || r < 0.5)
    return pick(rand, [null, true, false, 0, -1.5, 1e300, '', 's', '😀']);
  if (r < 0.75)
    return Array.from({ length: Math.floor(rand() * 4) }, () =>
      json(rand, depth + 1)
    );
  const o: { [k: string]: JsonValue } = {};
  const n = Math.floor(rand() * 4);
  for (let i = 0; i < n; i++)
    o[pick(rand, ['k', 'constructor', 'odd key', '', '$drawsmith', '0'])] =
      json(rand, depth + 1);
  return o;
}

function meta(rand: Rand): Obj {
  const o = json(rand, 1);
  const m: Obj = typeof o === 'object' && o && !Array.isArray(o) ? o : {};
  // A document coerced before keeps what it could not read here.
  if (rand() < 0.2) m.$drawsmith = { shape: 'blob', style: { bevel: true } };
  if (rand() < 0.1) {
    let deep: JsonValue = 1;
    for (let i = 0; i < LIMITS.metaDepth - 1; i++) deep = [deep];
    m.deep = deep;
  }
  return m;
}

/** An opacity: either end of its range as often as a value between. */
function opacity(rand: Rand): number {
  return pick(rand, [0, 1, 0.5, Math.round(rand() * 100) / 100]);
}

/** A shadow's name: the default theme's two, and one it does not have. */
function shadow(rand: Rand): string {
  return pick(rand, ['low', 'high', 'glow-2']);
}

/** An inset on every side, or on some sides. */
function padding(rand: Rand): unknown {
  return rand() < 0.5
    ? inset(rand)
    : some(rand, 0.5, {
        t: () => inset(rand),
        r: () => inset(rand),
        b: () => inset(rand),
        l: () => inset(rand),
      });
}

function nodeStyle(
  rand: Rand,
  fade: boolean,
  cast: boolean,
  outlines: boolean,
  gradients: boolean
): Obj {
  return shuffled(
    rand,
    some(rand, 0.3, {
      color: () => color(rand),
      fill: () => color(rand),
      textColor: () => color(rand),
      strokeWidth: () => number(rand, 0, LIMITS.strokeWidth),
      radius: () => inset(rand),
      padding: () => padding(rand),
      align: () => pick(rand, ALIGNS),
      valign: () => pick(rand, VALIGNS),
      font: () => font(rand),
      fontSize: () => number(rand, 1, LIMITS.fontSize),
      fontWeight: () => pick(rand, FONT_WEIGHTS),
      iconColor: () => color(rand),
      iconSize: () => number(rand, 1, LIMITS.inset),
      iconGap: () => inset(rand),
      ...(fade ? { opacity: () => opacity(rand) } : {}),
      ...(cast ? { shadow: () => shadow(rand) } : {}),
      ...(outlines
        ? {
            dash: () => rand() < 0.5,
            dashStyle: () => pick(rand, DASH_STYLES),
          }
        : {}),
      ...(gradients
        ? {
            gradient: () => color(rand),
            gradientDirection: () => pick(rand, GRADIENT_DIRECTIONS),
          }
        : {}),
    })
  );
}

function edgeStyle(rand: Rand, fade: boolean): Obj {
  return some(rand, 0.4, {
    color: () => color(rand),
    strokeWidth: () => number(rand, 0.5, LIMITS.strokeWidth),
    textColor: () => color(rand),
    labelFill: () => color(rand),
    font: () => font(rand),
    fontSize: () => number(rand, 1, LIMITS.fontSize),
    fontWeight: () => pick(rand, FONT_WEIGHTS),
    ...(fade ? { opacity: () => opacity(rand) } : {}),
    jumps: () => pick(rand, EDGE_JUMPS),
  });
}

function groupStyle(
  rand: Rand,
  fade: boolean,
  cast: boolean,
  outlines: boolean,
  gradients: boolean
): Obj {
  return some(rand, 0.4, {
    color: () => color(rand),
    fill: () => color(rand),
    textColor: () => color(rand),
    strokeWidth: () => number(rand, 0, LIMITS.strokeWidth),
    radius: () => inset(rand),
    font: () => font(rand),
    fontSize: () => number(rand, 1, LIMITS.fontSize),
    fontWeight: () => pick(rand, FONT_WEIGHTS),
    ...(fade ? { opacity: () => opacity(rand) } : {}),
    ...(cast ? { shadow: () => shadow(rand) } : {}),
    ...(outlines
      ? {
          dash: () => rand() < 0.5,
          dashStyle: () => pick(rand, DASH_STYLES),
          padding: () => padding(rand),
        }
      : {}),
    ...(gradients
      ? {
          gradient: () => color(rand),
          gradientDirection: () => pick(rand, GRADIENT_DIRECTIONS),
        }
      : {}),
  });
}

/** A stack, using each of its fields now and then. */
function groupStack(rand: Rand): Obj {
  return {
    name: 'stack',
    ...some(rand, 0.6, {
      axis: () => pick(rand, STACK_AXES),
      gap: () => number(rand, 0, LIMITS.inset),
    }),
  };
}

/** A group's rule, using each field now and then. */
function groupLayout(rand: Rand): Obj {
  return shuffled(rand, {
    name: pick(rand, [...GROUP_LAYOUTS, 'custom:lanes']),
    ...some(rand, 0.4, {
      direction: () => pick(rand, DIRECTIONS),
      oneSided: () => rand() < 0.5,
      axis: () => pick(rand, STACK_AXES),
      gap: () => number(rand, 0, LIMITS.inset),
    }),
  });
}

/** What `validDoc` may also write. */
export interface GenerateOptions {
  /** Backdrops. Runs whose results are held to stored hashes leave them
   *  out, so their random sequence stays the one the hashes were taken
   *  from. */
  backdrops?: boolean;
  /** Folded nodes and one-sided mind maps, left out for the same
   *  reason. */
  folds?: boolean;
  /** Icons the document carries, left out for the same reason. */
  icons?: boolean;
  /** Where the document was read from, left out for the same reason. */
  notation?: boolean;
  /** An opacity in styles, left out for the same reason. */
  opacity?: boolean;
  /** A shadow in the styles of nodes and groups, left out for the same
   *  reason. */
  shadows?: boolean;
  /** A dashed outline in the styles of nodes and groups, and a group's
   *  padding, left out for the same reason. */
  outlines?: boolean;
  /** A gradient in the styles of nodes and groups, left out for the same
   *  reason. */
  gradients?: boolean;
  /** Groups that stack their members, left out for the same reason. */
  stacks?: boolean;
  /** Groups with a rule of their own, left out for the same reason. */
  regions?: boolean;
  /** Turned nodes, left out for the same reason. */
  angles?: boolean;
  /** The room and drops of a sequence diagram spaced by hand, left out
   *  for the same reason. */
  spacing?: boolean;
  /** Labels cut into runs, and slant and lines in styles, from a stream of
   *  their own, so the rest of each document stays as it was. */
  runs?: boolean;
  /** A frame drawn as its header and a line along a stack, in groups'
   *  styles, from a stream of their own for the same reason. */
  rails?: boolean;
}

/** The looks a run may take, each field at least once between them. */
const RUN_LOOKS: Obj[] = [
  { fontWeight: 700 },
  { italic: true },
  { underline: true, textColor: 'rose' },
  { strikethrough: true },
  { textColor: '#b45309' },
  { fontScale: 1.5 },
  { font: 'mono' },
  { link: 'https://example.com/runbook' },
  { italic: false, fontWeight: 500 },
];

/** `text` cut into two or three runs of different looks, in their one
 *  form, or undefined when it is too short to cut. */
function runsFor(rand: Rand, text: string): Obj[] | undefined {
  const points = Array.from(text);
  if (points.some(c => /\p{M}|\u200d/u.test(c))) return undefined;
  if (points.length < 2) return text ? [{ text, fontScale: 0.5 }] : undefined;
  const cut = 1 + Math.floor(rand() * (points.length - 1));
  const a = points.slice(0, cut).join('');
  const b = points.slice(cut).join('');
  const look = pick(rand, RUN_LOOKS);
  return rand() < 0.5
    ? [{ text: a, ...look }, { text: b }]
    : [{ text: a }, { text: b, ...look }];
}

/** Adds runs and the three style fields to some of `doc`'s elements. */
function addRuns(doc: Obj, seed: number): void {
  const rand = mulberry32(seed);
  const els = [
    ...(doc.nodes as Obj[]),
    ...((doc.groups as Obj[] | undefined) ?? []),
    ...(doc.edges as Obj[]),
  ];
  for (const el of els) {
    for (const [field, runsField] of [
      ['label', 'labelRuns'],
      ['fromLabel', 'fromLabelRuns'],
      ['toLabel', 'toLabelRuns'],
    ] as const) {
      const text = el[field];
      if (typeof text !== 'string' || rand() < 0.5) continue;
      const runs = runsFor(rand, text);
      if (runs) el[runsField] = runs;
    }
    if (rand() < 0.3)
      el.style = {
        ...((el.style as Obj | undefined) ?? {}),
        ...some(rand, 0.5, {
          italic: () => rand() < 0.5,
          underline: () => rand() < 0.5,
          strikethrough: () => true,
        }),
      };
  }
}

/** A few icons a document carries, between them using every field. */
function docIcons(rand: Rand): Obj[] {
  const out: Obj[] = [];
  const count = 1 + Math.floor(rand() * 3);
  for (let i = 0; i < count; i++)
    out.push(
      shuffled(rand, {
        id: `${pick(rand, ['logo', 'a.b_c-d', '0'])}${i}`,
        viewBox: [0, -2.5, 24, pick(rand, [24, 0.5, LIMITS.size])],
        paths: [
          shuffled(rand, {
            d: 'M2 2h20v20H2z',
            paint: 'fill',
            ...some(rand, 0.5, {
              fillRule: () => 'evenodd',
              color: () => pick(rand, ['#fff', '#0EA5E9']),
            }),
          }),
          ...(rand() < 0.5
            ? [
                shuffled(rand, {
                  d: ' m4,4 l16 16M20 4 4 20a2 2 0 1 0 4 0 1e1-.5Z',
                  paint: 'stroke',
                  ...some(rand, 0.5, { strokeWidth: () => size(rand) }),
                }),
              ]
            : []),
        ],
        ...some(rand, 0.5, { colors: () => 'keep' }),
      })
    );
  return out;
}

/**
 * A random valid version 1 document. Every field of the format appears with
 * some probability (`backdrop` only when asked for), values include the
 * limits and explicit defaults, ids are awkward strings, and keys come in
 * random order.
 */
export function validDoc(
  rand: Rand,
  scale = 12,
  options: GenerateOptions = {}
): DiagramDoc {
  let serial = 0;
  const newId = () => {
    const stem = pick(rand, STEMS);
    if (rand() < 0.02)
      return `${serial++}`.padEnd(LIMITS.idLength, stem === '😀' ? 'x' : stem);
    return `${stem}${serial++}`;
  };
  const nNodes = Math.floor(rand() * scale);
  const nGroups = Math.floor(rand() * (scale / 3));
  const nEdges = Math.floor(rand() * scale);

  const groups: Obj[] = [];
  for (let i = 0; i < nGroups; i++) {
    const g: Obj = {
      id: newId(),
      ...some(rand, 0.3, {
        label: () => texts(rand),
        frame: () => rand() < 0.5,
        collapsed: () => rand() < 0.5,
        hidden: () => rand() < 0.5,
        locked: () => rand() < 0.5,
        style: () =>
          groupStyle(
            rand,
            options.opacity === true,
            options.shadows === true,
            options.outlines === true,
            options.gradients === true
          ),
        name: () => texts(rand),
        meta: () => meta(rand),
        ...(options.regions
          ? { layout: () => groupLayout(rand) }
          : options.stacks
            ? { layout: () => groupStack(rand) }
            : {}),
      }),
    };
    // Parents come earlier, so nesting never loops.
    if (i > 0 && rand() < 0.4)
      g.group = (groups[Math.floor(rand() * i)] as Obj).id;
    if (rand() < 0.3)
      Object.assign(g, {
        x: coordinate(rand),
        y: coordinate(rand),
        w: size(rand),
        h: size(rand),
      });
    groups.push(shuffled(rand, g));
  }

  const nodes: Obj[] = [];
  const lifelines: unknown[] = [];
  for (let i = 0; i < nNodes; i++) {
    const n: Obj = {
      id: newId(),
      ...some(rand, 0.25, {
        label: () => texts(rand),
        shape: () =>
          rand() < 0.1 ? 'custom:my-shape' : pick(rand, BUILTIN_SHAPES),
        w: () => size(rand),
        h: () => size(rand),
        style: () =>
          nodeStyle(
            rand,
            options.opacity === true,
            options.shadows === true,
            options.outlines === true,
            options.gradients === true
          ),
        icon: () => pick(rand, ['server', 'aws:lambda', 'a.b/c-d']),
        compartments: () => [['+id: int', '+name: string'], [], ['+save()']],
        stereotype: () => texts(rand),
        name: () => texts(rand),
        link: () =>
          pick(rand, [
            'https://example.com/a?b=1#c',
            'mailto:a@b.c',
            '/docs',
            '#top',
          ]),
        hidden: () => rand() < 0.5,
        locked: () => rand() < 0.5,
        ...(options.backdrops ? { backdrop: () => rand() < 0.5 } : {}),
        ...(options.folds ? { collapsed: () => rand() < 0.5 } : {}),
        ...(options.angles
          ? {
              angle: () =>
                pick(rand, [0, 90, 359.99, Math.floor(rand() * 36_000) / 100]),
              flipX: () => rand() < 0.5,
              flipY: () => rand() < 0.5,
            }
          : {}),
        stem: () => size(rand),
        ...(options.spacing
          ? {
              room: () => coordinate(rand),
              drop: () => coordinate(rand),
            }
          : {}),
        createAt: () => index(rand),
        destroyAt: () => index(rand),
        guard: () => texts(rand),
        branches: () => [
          { label: 'else', at: index(rand) },
          { at: 0, label: '' },
        ],
        meta: () => meta(rand),
      }),
    };
    if (rand() < 0.4)
      Object.assign(n, { x: coordinate(rand), y: coordinate(rand) });
    if (groups.length && rand() < 0.4) n.group = pick(rand, groups).id;
    if (lifelines.length && rand() < 0.2) n.lifeline = pick(rand, lifelines);
    if (lifelines.length && rand() < 0.1) n.lifelineTo = pick(rand, lifelines);
    if (rand() < 0.1) n.noteSide = pick(rand, NOTE_SIDES);
    if (rand() < 0.2) {
      const from = index(rand);
      n.messageRange = { to: Math.min(LIMITS.messageIndex, from + 3), from };
    }
    if (n.shape === 'lifeline') lifelines.push(n.id);
    nodes.push(shuffled(rand, n));
  }

  const ends = [...nodes, ...groups].map(e => e.id);
  const edges: Obj[] = [];
  for (let i = 0; i < nEdges && ends.length > 0; i++) {
    const e: Obj = {
      id: newId(),
      from: pick(rand, ends),
      to: pick(rand, ends),
      ...some(rand, 0.25, {
        variant: () => pick(rand, EDGE_VARIANTS),
        label: () => texts(rand),
        fromLabel: () => '1',
        toLabel: () => '0..*',
        fromPort: () =>
          pick(rand, [...SIDES, 'false', 'out2', 'p'.repeat(64), '_x.y-z']),
        toPort: () => pick(rand, [...SIDES, 'in']),
        routing: () => pick(rand, ROUTINGS),
        fromHead: () => pick(rand, ARROW_HEADS),
        toHead: () => pick(rand, ARROW_HEADS),
        dash: () => rand() < 0.5,
        dashStyle: () => pick(rand, DASH_STYLES),
        waypoints: () => [
          { x: coordinate(rand), y: coordinate(rand) },
          { y: 0, x: -0.5 },
        ],
        style: () => edgeStyle(rand, options.opacity === true),
        name: () => texts(rand),
        hidden: () => rand() < 0.5,
        locked: () => rand() < 0.5,
        messageType: () => pick(rand, MESSAGE_TYPES),
        y: () => coordinate(rand),
        ...(options.spacing ? { room: () => coordinate(rand) } : {}),
        loopSide: () => pick(rand, LOOP_SIDES),
        meta: () => meta(rand),
      }),
    };
    // The places along a side and the label's place come from a stream
    // of their own, after the shuffle, so the documents made before they
    // existed stay the same.
    const out = shuffled(rand, e);
    const more = mulberry32(i * 7919 + nEdges);
    if (more() < 0.5) out.fromAt = pick(more, [0, 0.25, 0.5, 1, more()]);
    if (more() < 0.3) out.toAt = more();
    if (more() < 0.2) out.labelAt = more();
    if (more() < 0.2) out.labelOffset = pick(more, [-12, 0, 8.5]);
    edges.push(out);
  }

  const doc: Obj = {
    version: 1,
    nodes,
    edges,
    ...some(rand, 0.4, {
      $schema: () => 'https://example.com/document.schema.json',
      kind: () => pick(rand, BUILTIN_KINDS),
      direction: () => pick(rand, DIRECTIONS),
      layout: () => pick(rand, [...BUILTIN_LAYOUTS, 'custom:force']),
      background: () => color(rand),
      ...(options.folds ? { oneSided: () => rand() < 0.5 } : {}),
      groups: () => groups,
      meta: () => meta(rand),
    }),
  };
  if (groups.length && !doc.groups) doc.groups = groups;
  if (!doc.groups) for (const n of nodes) delete n.group;
  if (options.icons && rand() < 0.5) {
    const icons = docIcons(rand);
    doc.icons = icons;
    // Some nodes draw one of them.
    for (const n of nodes)
      if (rand() < 0.3) {
        n.icon = `doc:${(pick(rand, icons) as Obj).id}`;
        n.style = { ...(n.style as Obj), iconPlace: pick(rand, ICON_PLACES) };
      }
  }
  if (options.notation && rand() < 0.5)
    doc.notation = {
      name: pick(rand, ['mermaid', 'drawio', 'other.reader']),
      ...some(rand, 0.5, {
        type: () => pick(rand, ['flowchart', 'timeline', 'c4', 'later-type']),
        variant: () => pick(rand, ['C4Container', 'v2']),
      }),
    };
  const out = shuffled(rand, doc);
  if (options.runs) addRuns(out, nNodes * 131 + nEdges);
  if (options.rails) addRails(out, nNodes * 137 + nEdges);
  return out as unknown as DiagramDoc;
}

/** Gives some of `doc`'s groups a header or a rail. */
function addRails(doc: Obj, seed: number): void {
  const rand = mulberry32(seed);
  for (const g of (doc.groups ?? []) as Obj[]) {
    if (rand() >= 0.3) continue;
    const style: Obj = { ...(g.style as Obj | undefined) };
    if (rand() < 0.6) style.header = rand() < 0.7;
    if (rand() < 0.6) style.rail = pick(rand, RAIL_STYLES);
    g.style = style;
  }
}

/* Model-style garbage, after the schema's fuzz test: wrong types, nulls,
   deep nesting, huge strings, prototype keys, cycles, class instances. */

const KEYS = [
  'id',
  'label',
  'text',
  'title',
  'shape',
  'x',
  'y',
  'w',
  'h',
  'group',
  'parent',
  'lifeline',
  'lifelineTo',
  'noteSide',
  'style',
  'padding',
  'color',
  'meta',
  'from',
  'to',
  'source',
  'target',
  'nodes',
  'edges',
  'links',
  'groups',
  'version',
  'messageRange',
  'branches',
  'compartments',
  'waypoints',
  'fromPort',
  'fromAt',
  'toHead',
  'routing',
  '$drawsmith',
  '__proto__',
  'constructor',
  'prototype',
  'toString',
  'hasOwnProperty',
  '',
  '😀',
];

function deep(depth: number, array: boolean): unknown {
  let v: unknown = 'bottom';
  for (let i = 0; i < depth; i++) v = array ? [v] : { k: v };
  return v;
}

const LEAVES: readonly unknown[] = [
  null,
  undefined,
  0,
  -0,
  1,
  -1,
  1.5,
  1e308,
  Number.NaN,
  Number.POSITIVE_INFINITY,
  true,
  false,
  '',
  'a',
  'n1',
  'n1',
  'a -> b',
  'auto',
  'TD',
  '12',
  'true',
  '#fff',
  'teal',
  'rect',
  'lifeline',
  'blob',
  'custom:x',
  'x'.repeat(20_000),
  '-'.repeat(1_000),
  '\u0000‮',
  '\ud800',
  10n,
  Symbol('s'),
  () => 1,
  new Date(0),
  /re/,
  new Map(),
  ['a', 'b'],
  [1, 2],
];

export function garbage(rand: Rand, depth = 0): unknown {
  const r = rand();
  if (depth > 4 || r < 0.35) return pick(rand, LEAVES);
  if (r < 0.42) return deep(Math.floor(rand() * 5_000), rand() < 0.5);
  if (r < 0.65) {
    const n = Math.floor(rand() * 6);
    return Array.from({ length: n }, () => garbage(rand, depth + 1));
  }
  if (r < 0.7) {
    const cyclic: Obj = { id: 'c' };
    cyclic.self = cyclic;
    cyclic.meta = { loop: cyclic, list: [cyclic] };
    return cyclic;
  }
  const o: Obj = Object.create(rand() < 0.1 ? null : Object.prototype);
  const n = Math.floor(rand() * 7);
  for (let i = 0; i < n; i++)
    Object.defineProperty(o, pick(rand, KEYS), {
      value: garbage(rand, depth + 1),
      enumerable: true,
      writable: true,
      configurable: true,
    });
  return o;
}

/** Replaces a few values somewhere in `doc` with garbage. */
export function mutate(rand: Rand, doc: unknown): unknown {
  const copy = JSON.parse(JSON.stringify(doc)) as Obj;
  for (let round = 0; round < 3; round++) {
    let at: unknown = copy;
    for (let i = 0; i < 5; i++) {
      if (typeof at !== 'object' || at === null) break;
      const keys = Object.keys(at);
      if (keys.length === 0) break;
      const key = rand() < 0.15 ? pick(rand, KEYS) : pick(rand, keys);
      if (rand() < 0.35 || i === 4) {
        (at as Obj)[key] = garbage(rand);
        break;
      }
      at = (at as Obj)[key];
    }
  }
  return copy;
}

/** The fields of the format that hold a list of items, by name. */
export const LIST_FIELDS = [
  'branches',
  'compartments',
  'fromLabelRuns',
  'icons',
  'labelRuns',
  'paths',
  'toLabelRuns',
  'waypoints',
] as const;

/** Unknown values that only a JavaScript caller can pass, beside ones that
 *  are JSON. */
function oddValue(rand: Rand): unknown {
  return pick(rand, [
    () => undefined,
    () => new Map([[1, 2]]),
    () => () => 1,
    () => ({}),
    () => 'a later value',
    () => garbage(rand),
  ])();
}

/** Spoils one item of `list` in place: a new item of garbage, an unknown
 *  field, a known field with an unknown or wrong value, or an item that is
 *  not one at all. */
function spoil(rand: Rand, list: unknown[]): void {
  const at = Math.floor(rand() * (list.length + 1));
  const item = list[at];
  const r = rand();
  if (at === list.length || r < 0.2) list.splice(at, 0, garbage(rand));
  else if (typeof item !== 'object' || item === null || Array.isArray(item))
    list[at] = garbage(rand);
  else if (r < 0.6)
    (item as Obj)[pick(rand, ['odd', 'later', 'x'])] = oddValue(rand);
  else {
    const keys = Object.keys(item);
    if (keys.length) (item as Obj)[pick(rand, keys)] = oddValue(rand);
  }
}

/**
 * A copy of `doc` with bad items in its lists: each list held by one of
 * `LIST_FIELDS`, and each row of a compartment list, is spoiled now and
 * then, some more than once.
 */
export function withBadItems(rand: Rand, doc: unknown): unknown {
  const copy = JSON.parse(JSON.stringify(doc)) as unknown;
  const names: readonly string[] = LIST_FIELDS;
  const walk = (value: unknown, listed: boolean): void => {
    if (Array.isArray(value)) {
      for (const v of value) walk(v, listed && value.every(Array.isArray));
      if (listed) while (rand() < 0.4) spoil(rand, value);
    } else if (typeof value === 'object' && value !== null)
      for (const [k, v] of Object.entries(value)) walk(v, names.includes(k));
  };
  walk(copy, false);
  return copy;
}
