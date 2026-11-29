/**
 * A document told in words: what kind of diagram it is, how many things it
 * has, and then its content in reading order, for someone who cannot see
 * the drawing. It reads the document alone, so it needs no layout and no
 * fonts, and gives the same words on a server and in a browser.
 */

import type {
  ArrowHead,
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  Id,
} from '../model/types';

/** Options for `describeDoc`. */
export interface DescribeOptions {
  /** The most content lines to write; the rest are counted in `more`.
   *  Default 150. */
  maxLines?: number;
}

/** One node a reader can visit, with what they hear there. */
export interface DescribedNode {
  id: Id;
  /** Its name: the label, or the id when it has none. */
  name: string;
  /** A sentence about it: its name, its rows, and where its connections
   *  lead, for a screen reader to announce when it gets focus. */
  text: string;
  /** Nodes its edges lead to, in document order. */
  next: Id[];
  /** Nodes whose edges lead to it, in document order. */
  previous: Id[];
}

/** A diagram described. Plain JSON. */
export interface DiagramDescription {
  /** The kind of diagram, as a name: `Flowchart`, `Sequence diagram`. */
  title: string;
  /** One sentence: the kind and how many things it has. */
  summary: string;
  /** The content in reading order, one sentence each. */
  lines: string[];
  /** How many lines were left out to keep the description short. */
  more: number;
  /** The summary and the lines as one text, ending with how many more
   *  there are when lines were left out. */
  text: string;
  /** Every node a reader can visit, in reading order. */
  nodes: DescribedNode[];
}

const TITLES: Record<string, string> = {
  flowchart: 'Flowchart',
  sequence: 'Sequence diagram',
  class: 'Class diagram',
  er: 'Entity relationship diagram',
  state: 'State diagram',
  mindmap: 'Mind map',
  org: 'Organisation chart',
  network: 'Network diagram',
  free: 'Diagram',
};

/** What the things in a diagram are called, one and many. */
const NOUNS: Record<string, [string, string, string, string]> = {
  flowchart: ['step', 'steps', 'connection', 'connections'],
  class: ['class', 'classes', 'relation', 'relations'],
  er: ['entity', 'entities', 'relationship', 'relationships'],
  state: ['state', 'states', 'transition', 'transitions'],
  mindmap: ['topic', 'topics', 'branch', 'branches'],
  org: ['person', 'people', 'reporting line', 'reporting lines'],
  network: ['device', 'devices', 'link', 'links'],
  free: ['shape', 'shapes', 'connection', 'connections'],
};

const DEFAULT_MAX_LINES = 150;

function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** "a", "a and b", "a, b and c". */
function list(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

/** One line of text: line breaks and runs of spaces become one space. */
function clean(s: string | undefined): string {
  return (s ?? '').replace(/\s+/g, ' ').trim();
}

/** A sentence ends with one full stop, whatever the text ends with. */
function sentence(s: string): string {
  let t = s.trim();
  // Names are kept as written, but the words this module adds start a
  // sentence with a capital.
  if (t.startsWith('the ')) t = `T${t.slice(1)}`;
  return /[.!?…:]$/.test(t) ? t : `${t}.`;
}

function capital(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** A label quoted inside a sentence. */
function quoted(s: string): string {
  return `“${s}”`;
}

/** Whether a group is a stack: its `layout` is the `stack` rule. */
function isStack(g: DiagramGroup | undefined): boolean {
  return g?.layout?.name === 'stack';
}

function isSequence(doc: DiagramDoc): boolean {
  return (
    doc.kind === 'sequence' ||
    doc.edges.some(e => e.variant === 'message') ||
    doc.nodes.some(n => n.shape === 'lifeline')
  );
}

interface Ctx {
  doc: DiagramDoc;
  nodes: Map<Id, DiagramNode>;
  groups: Map<Id, DiagramGroup>;
}

/** What a node or group is called. Start and end markers of a state
 *  diagram have no label; they are named for what they are. */
function nameOf(ctx: Ctx, id: Id): string {
  const node = ctx.nodes.get(id);
  if (node) {
    const label = clean(node.label);
    if (label) return label;
    const named = clean(node.name);
    if (named) return named;
    // A state diagram's start and end are unlabelled markers, told apart
    // by their shape (ids carry no meaning); inside a composite state they
    // are that state's.
    const g = node.group ? ctx.groups.get(node.group) : undefined;
    const scope = g ? ` of ${clean(g.label) || g.id}` : '';
    if (
      node.shape === 'initial' ||
      (ctx.doc.kind === 'state' && node.shape === 'circle')
    )
      return `Start${scope}`;
    if (node.shape === 'final') return `End${scope}`;
    return id;
  }
  const group = ctx.groups.get(id);
  if (group)
    return `the ${clean(group.label) || clean(group.name) || id} ${groupNoun(ctx, group)}`;
  return id;
}

/** What a group is called: a stack by the way it runs, a column down or
 *  a row across. */
function groupNoun(ctx: Ctx, g: DiagramGroup): string {
  if (isStack(g)) return g.layout?.axis === 'across' ? 'row' : 'column';
  return ctx.doc.kind === 'state' ? 'state' : 'group';
}

function isNote(n: DiagramNode): boolean {
  return n.shape === 'note';
}

/** Rows of a class or entity box, as a phrase. */
function rowsOf(kind: string, n: DiagramNode): string {
  const parts = n.compartments ?? [];
  if (parts.length === 0) return '';
  const rows = (r: string[]) => r.map(clean).filter(Boolean).join('; ');
  if (kind === 'er')
    return parts
      .map(r => (r.length ? `attributes ${rows(r)}` : ''))
      .filter(Boolean)
      .join(', ');
  // A class box lists fields, then methods, but a box with only methods
  // has them in its first compartment: a row is a method when it has
  // parentheses.
  const all = parts.flat().map(clean).filter(Boolean);
  if (/enum/i.test(n.stereotype ?? '')) return `values ${all.join('; ')}`;
  const methods = all.filter(r => r.includes('('));
  const fields = all.filter(r => !r.includes('('));
  return [
    fields.length ? `fields ${fields.join('; ')}` : '',
    methods.length ? `methods ${methods.join('; ')}` : '',
  ]
    .filter(Boolean)
    .join(', ');
}

/** ER crow's foot ends in words. */
const CARDINALITY: Partial<Record<ArrowHead, string>> = {
  one: 'exactly one',
  zeroOrOne: 'zero or one',
  oneOrMany: 'one or many',
  zeroOrMany: 'zero or many',
};

/** How an edge from `a` to `b` reads, from `a`'s side, by kind. */
function relation(ctx: Ctx, kind: string, e: DiagramEdge): string {
  const a = nameOf(ctx, e.from);
  const b = nameOf(ctx, e.to);
  const label = clean(e.label);
  const self = e.from === e.to;
  if (kind === 'er') {
    const from = e.fromHead ? CARDINALITY[e.fromHead] : undefined;
    const to = e.toHead ? CARDINALITY[e.toHead] : undefined;
    const ends = from && to ? `, ${from} to ${to}` : '';
    return `${a} ${label || 'relates to'} ${self ? 'itself' : b}${ends}`;
  }
  if (kind === 'class') {
    const ends =
      e.fromLabel || e.toLabel
        ? `, ${clean(e.fromLabel) || 'unspecified'} to ${clean(e.toLabel) || 'unspecified'}`
        : '';
    const named = label ? ` (${quoted(label)})` : '';
    // The marker sits at the end that is the parent, the whole or the
    // interface; the sentence starts from the other end.
    if (e.fromHead === 'triangle')
      return `${b} ${e.dash ? 'implements' : 'inherits from'} ${a}${named}`;
    if (e.toHead === 'triangle')
      return `${a} ${e.dash ? 'implements' : 'inherits from'} ${b}${named}`;
    if (e.fromHead === 'diamondFilled' || e.fromHead === 'diamond')
      return `${a} ${e.fromHead === 'diamond' ? 'aggregates' : 'is composed of'} ${b}${named}${ends}`;
    if (e.toHead === 'diamondFilled' || e.toHead === 'diamond')
      return `${b} ${e.toHead === 'diamond' ? 'aggregates' : 'is composed of'} ${a}${named}${ends}`;
    if (e.fromHead === 'lollipop') return `${b} provides interface ${a}`;
    if (e.toHead === 'lollipop') return `${a} provides interface ${b}`;
    const verb = label || (e.dash ? 'depends on' : 'is associated with');
    return `${a} ${verb} ${self ? 'itself' : b}${ends}`;
  }
  const { verb, target } = flowParts(ctx, kind, e);
  return `${a} ${verb} ${target}`;
}

/** An edge of a flowchart or state diagram as a verb and the phrase for
 *  where it goes, so that several edges from one node share the verb. */
function flowParts(
  ctx: Ctx,
  kind: string,
  e: DiagramEdge
): { verb: string; target: string } {
  const verb =
    kind === 'state'
      ? 'goes to'
      : (e.toHead ?? 'solid') === 'none' && (e.fromHead ?? 'none') === 'none'
        ? 'is connected to'
        : (e.fromHead ?? 'none') !== 'none'
          ? 'is connected both ways to'
          : 'leads to';
  const to = e.from === e.to ? 'itself' : nameOf(ctx, e.to);
  const label = clean(e.label);
  if (!label) return { verb, target: to };
  return {
    verb,
    target:
      kind === 'state'
        ? `${to} on ${quoted(label)}`
        : `${to} (labelled ${quoted(label)})`,
  };
}

/** A node's flow edges as phrases without the subject: "leads to A and B
 *  (labelled “x”)", one phrase per verb. */
function flowPhrases(ctx: Ctx, kind: string, edges: DiagramEdge[]): string[] {
  const byVerb = new Map<string, string[]>();
  for (const e of edges) {
    const { verb, target } = flowParts(ctx, kind, e);
    byVerb.set(verb, [...(byVerb.get(verb) ?? []), target]);
  }
  return [...byVerb].map(([verb, targets]) => `${verb} ${list(targets)}`);
}

interface Built {
  title: string;
  summary: string;
  lines: string[];
  nodes: DescribedNode[];
}

/** Whether a line is drawn: not hidden, and with no end on a hidden
 *  node, as the picture draws it (`visibility`). */
function drawnLine(doc: DiagramDoc, e: DiagramEdge): boolean {
  if (e.hidden) return false;
  let hidden = HIDDEN.get(doc);
  if (!hidden) {
    hidden = new Set(doc.nodes.filter(n => n.hidden).map(n => n.id));
    HIDDEN.set(doc, hidden);
  }
  return !hidden.has(e.from) && !hidden.has(e.to);
}

const HIDDEN = new WeakMap<DiagramDoc, ReadonlySet<Id>>();

function adjacency(
  ctx: Ctx,
  skip: ReadonlySet<Id>
): {
  next: Map<Id, Id[]>;
  previous: Map<Id, Id[]>;
} {
  const next = new Map<Id, Id[]>();
  const previous = new Map<Id, Id[]>();
  for (const e of ctx.doc.edges) {
    if (!drawnLine(ctx.doc, e)) continue;
    if (!ctx.nodes.has(e.from) || !ctx.nodes.has(e.to)) continue;
    if (skip.has(e.from) || skip.has(e.to)) continue;
    if (e.from !== e.to) {
      const n = next.get(e.from) ?? [];
      if (!n.includes(e.to)) n.push(e.to);
      next.set(e.from, n);
      const p = previous.get(e.to) ?? [];
      if (!p.includes(e.from)) p.push(e.from);
      previous.set(e.to, p);
    }
  }
  return { next, previous };
}

/** Flowcharts, class, ER and state diagrams, and anything else drawn as
 *  boxes and lines. */
/** How far a node is drawn turned, in words ("turned 30 degrees"), or
 *  empty where it is drawn upright: no angle, a fork or join bar, a member
 *  of a stack, or a mind map, which place their nodes upright. */
function turnOf(ctx: Ctx, kind: string, n: DiagramNode): string {
  const a = n.angle;
  if (a === undefined || !(a > 0 && a < 360)) return '';
  if (kind === 'mindmap' || ctx.doc.layout === 'radial') return '';
  if (n.shape === 'bar') return '';
  if (n.group !== undefined && isStack(ctx.groups.get(n.group))) return '';
  return `turned ${a} degree${a === 1 ? '' : 's'}`;
}

function describeGraph(
  ctx: Ctx,
  kind: string,
  regions: readonly string[] = []
): Built {
  const { doc } = ctx;
  const [one, many, link, links] = NOUNS[kind] ?? NOUNS.free ?? [];
  const visible = doc.nodes.filter(n => !n.hidden);
  const notes = visible.filter(isNote);
  const things = visible.filter(n => !isNote(n));
  // Lines to a note say what the note is about; they are not relations.
  const noteIds = new Set(notes.map(n => n.id));
  const edges = doc.edges.filter(
    e => drawnLine(doc, e) && !noteIds.has(e.from) && !noteIds.has(e.to)
  );
  const frames = (doc.groups ?? []).filter(g => !g.hidden && g.frame !== false);

  const direction =
    kind === 'flowchart' && doc.direction
      ? {
          TB: 'top to bottom',
          TD: 'top to bottom',
          BT: 'bottom to top',
          LR: 'left to right',
          RL: 'right to left',
        }[doc.direction as string]
      : undefined;
  const title = TITLES[kind] ?? 'Diagram';
  // Beside regions, a canvas names only what it has.
  const some = (n: number) => regions.length === 0 || n > 0;
  const parts = [
    ...(some(things.length)
      ? [count(things.length, one ?? 'shape', many ?? 'shapes')]
      : []),
    ...(frames.length
      ? [
          count(
            frames.length,
            kind === 'state' ? 'composite state' : 'group',
            kind === 'state' ? 'composite states' : 'groups'
          ),
        ]
      : []),
    ...(some(edges.length)
      ? [count(edges.length, link ?? 'connection', links ?? 'connections')]
      : []),
    ...(notes.length ? [count(notes.length, 'note', 'notes')] : []),
    ...regions,
  ];
  const summary = `${title}${direction ? `, ${direction},` : ''} with ${list(parts)}.`;

  // Reading order: document order, except that a group's members are read
  // together, where the first of them appears, inside a line naming the
  // group.
  const children = new Map<Id | undefined, DiagramGroup[]>();
  for (const g of doc.groups ?? []) {
    const parent = g.group && ctx.groups.has(g.group) ? g.group : undefined;
    children.set(parent, [...(children.get(parent) ?? []), g]);
  }
  const members = new Map<Id, DiagramNode[]>();
  for (const n of visible)
    if (n.group && ctx.groups.has(n.group))
      members.set(n.group, [...(members.get(n.group) ?? []), n]);
  const top = (id: Id): Id => {
    let g = ctx.groups.get(id);
    const seen = new Set<Id>();
    while (g?.group && ctx.groups.has(g.group) && !seen.has(g.group)) {
      seen.add(g.id);
      g = ctx.groups.get(g.group);
    }
    return g?.id ?? id;
  };

  const order: DiagramNode[] = [];
  const lines: string[] = [];
  const out = new Map<Id, DiagramEdge[]>();
  for (const e of edges) out.set(e.from, [...(out.get(e.from) ?? []), e]);
  const groupOut = (g: Id) => out.get(g) ?? [];

  const graphKind = kind === 'class' || kind === 'er';
  const incoming = new Set(edges.map(e => e.to));

  /** What a node's edges say, without its name for flow kinds. */
  const said = (n: DiagramNode): string[] => {
    const own = out.get(n.id) ?? [];
    return graphKind
      ? own.map(e => relation(ctx, kind, e))
      : flowPhrases(ctx, kind, own);
  };

  /** A node's line in the description. Empty for a node with nothing to
   *  add that a line before or after already names. */
  const nodeLine = (n: DiagramNode, named: boolean): string => {
    const name = nameOf(ctx, n.id);
    if (isNote(n)) {
      const about = doc.edges
        .filter(e => e.from === n.id && drawnLine(doc, e))
        .map(e => nameOf(ctx, e.to));
      return sentence(
        `Note${about.length ? ` on ${list(about)}` : ''}: ${name}`
      );
    }
    const turn = turnOf(ctx, kind, n);
    const line = (text: string) =>
      turn ? [text, sentence(`${name} is ${turn}`)].join(' ').trim() : text;
    const rows = rowsOf(kind, n);
    const head = rows ? sentence(`${name}: ${rows}`) : '';
    const rel = said(n);
    if (rel.length === 0)
      return line(
        head || (named || incoming.has(n.id) || turn ? '' : sentence(name))
      );
    if (graphKind) return line([head, ...rel.map(sentence)].join(' ').trim());
    return line([head, sentence(`${name} ${list(rel)}`)].join(' ').trim());
  };

  const emitted = new Set<Id>();
  const emitGroup = (g: DiagramGroup): void => {
    if (emitted.has(g.id)) return;
    emitted.add(g.id);
    const inner = members.get(g.id) ?? [];
    const sub = (children.get(g.id) ?? []).filter(c => !c.hidden);
    const contents = [
      ...inner.map(n => nameOf(ctx, n.id)),
      ...sub.map(c => nameOf(ctx, c.id)),
    ];
    if (!g.hidden) {
      const noun = isStack(g)
        ? capital(groupNoun(ctx, g))
        : kind === 'state'
          ? 'Composite state'
          : 'Group';
      const label = clean(g.label) || clean(g.name) || g.id;
      // A stack's members are said in the order it places them.
      const verb = isStack(g)
        ? contents.length > 1
          ? 'holds, in order,'
          : 'holds'
        : 'contains';
      lines.push(
        sentence(
          `${noun} ${label} ${verb} ${contents.length ? list(contents) : 'nothing'}`
        )
      );
      const from = groupOut(g.id);
      if (from.length)
        lines.push(
          graphKind
            ? from.map(e => sentence(relation(ctx, kind, e))).join(' ')
            : sentence(
                `${nameOf(ctx, g.id)} ${list(flowPhrases(ctx, kind, from))}`
              )
        );
    }
    for (const n of inner) {
      order.push(n);
      const line = nodeLine(n, true);
      if (line) lines.push(line);
    }
    for (const c of sub) emitGroup(c);
  };

  for (const n of visible) {
    if (n.group && ctx.groups.has(n.group)) {
      const t = ctx.groups.get(top(n.group));
      if (t) emitGroup(t);
      continue;
    }
    order.push(n);
    const line = nodeLine(n, false);
    if (line) lines.push(line);
  }
  // Groups with no nodes in them anywhere.
  for (const g of children.get(undefined) ?? []) emitGroup(g);
  // A model may write places on a stack's members: they are not used.
  const placed = (n: DiagramNode): boolean =>
    (n.x !== undefined || n.y !== undefined) &&
    n.backdrop !== true &&
    n.group !== undefined &&
    isStack(ctx.groups.get(n.group));
  if (visible.some(placed))
    lines.push(
      'Places given to the members of a column or row are ignored: the column or row places them in order.'
    );

  const { next, previous } = adjacency(ctx, noteIds);
  const nodes = order.map(n => {
    const name = nameOf(ctx, n.id);
    if (isNote(n))
      return {
        id: n.id,
        name,
        text: nodeLine(n, true),
        next: [],
        previous: [],
      };
    const rows = rowsOf(kind, n);
    const from = (previous.get(n.id) ?? []).map(id => nameOf(ctx, id));
    const turn = turnOf(ctx, kind, n);
    const text = [
      sentence(name),
      turn ? sentence(capital(turn)) : '',
      rows ? sentence(capital(rows)) : '',
      ...said(n).map(r => sentence(graphKind ? r : capital(r))),
      from.length ? sentence(`From ${list(from)}`) : '',
    ]
      .filter(Boolean)
      .join(' ');
    return {
      id: n.id,
      name,
      text,
      next: next.get(n.id) ?? [],
      previous: previous.get(n.id) ?? [],
    };
  });
  return { title, summary, lines, nodes };
}

const OPERATORS: Record<string, string> = {
  alt: 'alternatives',
  opt: 'optional part',
  loop: 'loop',
  par: 'parallel part',
  critical: 'critical region',
  break: 'break',
  rect: 'highlighted section',
};

function describeSequence(ctx: Ctx): Built {
  const { doc } = ctx;
  const lifelines = doc.nodes.filter(n => n.shape === 'lifeline' && !n.hidden);
  const messages = doc.edges.filter(e => e.variant === 'message');
  const fragments = doc.nodes.filter(
    n => n.shape === 'fragment' && !n.hidden && n.messageRange
  );
  const notes = doc.nodes.filter(isNote).filter(n => !n.hidden);
  const title = TITLES.sequence ?? 'Sequence diagram';
  const summary = `${title} with ${list([
    count(lifelines.length, 'participant', 'participants'),
    count(messages.length, 'message', 'messages'),
    ...(fragments.length
      ? [count(fragments.length, 'fragment', 'fragments')]
      : []),
    ...(notes.length ? [count(notes.length, 'note', 'notes')] : []),
  ])}.`;

  const lines: string[] = [];
  const named = (n: DiagramNode) =>
    `${nameOf(ctx, n.id)}${n.icon === 'user' ? ' (a person)' : ''}`;
  if (lifelines.length)
    lines.push(sentence(`Participants: ${list(lifelines.map(named))}`));

  // Everything that happens before message i, in the order it is read:
  // fragments ending, participants appearing, fragments and sections
  // starting, notes in their own row.
  const before = new Map<number, string[]>();
  const after = new Map<number, string[]>();
  const at = (m: Map<number, string[]>, i: number, s: string) =>
    m.set(i, [...(m.get(i) ?? []), s]);
  for (const f of fragments) {
    const r = f.messageRange;
    if (!r) continue;
    const op = clean(f.label);
    const what = OPERATORS[op] ?? (op ? op : (OPERATORS.rect ?? ''));
    const guard = clean(f.guard);
    at(
      before,
      r.from,
      sentence(`Start of ${what}${guard ? `: ${guard}` : ''}`)
    );
    // A section's label carries its keyword: "else card declined".
    for (const b of f.branches ?? [])
      at(before, b.at, sentence(capital(clean(b.label)) || 'Otherwise'));
    at(after, r.to, sentence(`End of ${what}`));
  }
  for (const n of lifelines) {
    if (n.createAt !== undefined)
      at(before, n.createAt, sentence(`${nameOf(ctx, n.id)} is created`));
    if (n.destroyAt !== undefined)
      at(after, n.destroyAt, sentence(`${nameOf(ctx, n.id)} is destroyed`));
  }
  for (const n of notes) {
    const where = n.lifeline
      ? n.lifelineTo
        ? ` over ${nameOf(ctx, n.lifeline)} and ${nameOf(ctx, n.lifelineTo)}`
        : n.noteSide
          ? ` ${n.noteSide} of ${nameOf(ctx, n.lifeline)}`
          : ` over ${nameOf(ctx, n.lifeline)}`
      : '';
    const text = sentence(`Note${where}: ${clean(n.label)}`);
    const r = n.messageRange;
    // A note on a lifeline has a row of its own before message `to`; one
    // without sits beside the messages it spans, so it is read after the
    // first of them.
    if (!r) at(after, messages.length, text);
    else if (n.lifeline) at(before, r.to, text);
    else at(after, r.from, text);
  }

  messages.forEach((m, i) => {
    lines.push(...(before.get(i) ?? []));
    const a = nameOf(ctx, m.from);
    const b = m.from === m.to ? 'itself' : nameOf(ctx, m.to);
    const label = clean(m.label);
    const how =
      m.messageType === 'return'
        ? 'replies to'
        : m.messageType === 'async'
          ? 'sends without waiting to'
          : 'to';
    const verb = how === 'to' ? `${a} to ${b}` : `${a} ${how} ${b}`;
    lines.push(sentence(`${i + 1}. ${verb}${label ? `: ${label}` : ''}`));
    lines.push(...(after.get(i) ?? []));
  });
  lines.push(...(before.get(messages.length) ?? []));
  lines.push(...(after.get(messages.length) ?? []));

  // Participants are what a reader visits; each says what it sends and
  // receives.
  const nodes = lifelines.map(n => {
    const sent = messages.filter(m => m.from === n.id).length;
    const got = messages.filter(m => m.to === n.id && m.from !== n.id).length;
    const to = [
      ...new Set(
        messages.filter(m => m.from === n.id && m.to !== n.id).map(m => m.to)
      ),
    ];
    const from = [
      ...new Set(
        messages.filter(m => m.to === n.id && m.from !== n.id).map(m => m.from)
      ),
    ];
    return {
      id: n.id,
      name: nameOf(ctx, n.id),
      text: sentence(
        `${named(n)}. Participant, sends ${count(sent, 'message', 'messages')} and receives ${got}`
      ),
      next: to.filter(id => ctx.nodes.has(id)),
      previous: from.filter(id => ctx.nodes.has(id)),
    };
  });
  for (const n of notes)
    nodes.push({
      id: n.id,
      name: clean(n.label) || n.id,
      text: sentence(`Note: ${clean(n.label)}`),
      next: [],
      previous: [],
    });
  return { title, summary, lines, nodes };
}

/** A document, or the part of one a region holds, told as one diagram;
 *  `whole` names the elements outside it. */
function describePart(
  part: DiagramDoc,
  whole: DiagramDoc,
  regions: readonly string[] = []
): Built {
  const ctx: Ctx = {
    doc: part,
    nodes: new Map(whole.nodes.map(n => [n.id, n])),
    groups: new Map((whole.groups ?? []).map(g => [g.id, g])),
  };
  for (const n of part.nodes) ctx.nodes.set(n.id, n);
  const kind = isSequence(part) ? 'sequence' : (part.kind ?? 'flowchart');
  return kind === 'sequence'
    ? describeSequence(ctx)
    : describeGraph(ctx, kind, regions);
}

/** What a region is called among others: "a mind map", "2 sequence
 *  diagrams". */
const REGION_NOUNS: Record<string, [string, string]> = {
  mindmap: ['a mind map', 'mind maps'],
  sequence: ['a sequence diagram', 'sequence diagrams'],
  free: ['a region', 'regions'],
};

/** The kind of diagram a region draws, for a group whose rule places
 *  every member (a mind map, a sequence diagram, a layout of the host's);
 *  undefined for any other group. */
function regionKind(g: DiagramGroup): string | undefined {
  const rule = g.layout?.name;
  if (rule === 'radial') return 'mindmap';
  if (rule === 'sequence') return 'sequence';
  return rule?.startsWith('custom:') ? 'free' : undefined;
}

/* The words read the document's regions themselves, as they read
   everything else, so the main entry shares no file with the layout and
   the diagram index that read them for drawing. */

/** `nodes` with every message index (`createAt`, `destroyAt`,
 *  `messageRange`, a branch's `at`) counted among the messages of `edges`
 *  instead of every message of `doc`. */
function renumbered(
  doc: DiagramDoc,
  nodes: DiagramNode[],
  edges: readonly DiagramEdge[]
): DiagramNode[] {
  const all = doc.edges.filter(e => e.variant === 'message');
  const kept = new Set(edges.map(e => e.id));
  const mine: number[] = [];
  all.forEach((e, i) => {
    if (kept.has(e.id)) mine.push(i);
  });
  if (mine.length === all.length) return nodes;
  // How many of this part's messages come before message `p` of the whole.
  const at = (p: number): number => {
    let n = 0;
    while (n < mine.length && (mine[n] as number) < p) n++;
    return n + Math.max(0, p - all.length);
  };
  return nodes.map(n => {
    if (
      n.createAt === undefined &&
      n.destroyAt === undefined &&
      n.messageRange === undefined &&
      n.branches === undefined
    )
      return n;
    const out: DiagramNode = { ...n };
    if (n.createAt !== undefined) out.createAt = at(n.createAt);
    if (n.destroyAt !== undefined) out.destroyAt = at(n.destroyAt);
    if (n.messageRange) {
      const from = at(n.messageRange.from);
      const to = at(n.messageRange.to);
      const t = n.messageRange.to;
      const last = mine[to] === t || t >= all.length ? to : to - 1;
      out.messageRange = {
        from,
        to:
          n.shape === 'note' && n.lifeline !== undefined
            ? Math.max(from, to)
            : Math.max(from, last),
      };
    }
    if (n.branches)
      out.branches = n.branches.map(b => ({ ...b, at: at(b.at) }));
    return out;
  });
}

/** `doc` told as one diagram; with regions whose rule places their members
 *  (a mind map, a sequence diagram on a canvas), the canvas's own elements
 *  first, then each region as the diagram it is, under a line naming it.
 *  A canvas that holds nothing but one region is told as that region. */
function describeRegions(doc: DiagramDoc): Built {
  // A hidden region hides all it holds, so it is not told.
  const seating = (doc.groups ?? []).filter(
    g => regionKind(g) !== undefined && !g.hidden
  );
  if (seating.length === 0) return describePart(doc, doc);
  const groups = new Map((doc.groups ?? []).map(g => [g.id, g]));
  const nodes = new Map(doc.nodes.map(n => [n.id, n]));
  /* The innermost region at or round the group `start`. */
  const around = (start: Id | undefined): DiagramGroup | undefined => {
    const seen = new Set<Id>();
    for (let id = start; id !== undefined && !seen.has(id); ) {
      seen.add(id);
      const g = groups.get(id);
      if (!g) return undefined;
      if (regionKind(g)) return g;
      id = g.group;
    }
    return undefined;
  };
  /* The region a node is told in: a backdrop only in a sequence diagram,
     which ignores `backdrop`. */
  const nodeIn = (n: DiagramNode): DiagramGroup | undefined => {
    const r = around(n.group);
    return n.backdrop === true && r?.layout?.name !== 'sequence'
      ? undefined
      : r;
  };
  /* The region an end lies in: a node's, a plain group's, and for a
     region's own group the region round it. */
  const endIn = (id: Id): DiagramGroup | undefined => {
    const n = nodes.get(id);
    if (n) return nodeIn(n);
    const g = groups.get(id);
    return g ? around(regionKind(g) ? g.group : g.id) : undefined;
  };
  const lineIn = (e: DiagramEdge): DiagramGroup | undefined => {
    const a = endIn(e.from);
    return a !== undefined && a === endIn(e.to) ? a : undefined;
  };
  const loose = <T extends { group?: Id }>(el: T, r: DiagramGroup): T => {
    if (el.group !== r.id) return el;
    const { group: _g, ...rest } = el;
    return rest as T;
  };
  /* The part of the document a region's rule draws, without the regions
     inside it, which are told on their own. */
  const partOf = (r: DiagramGroup): DiagramDoc => {
    const edges = doc.edges.filter(e => lineIn(e) === r);
    const inner = (doc.groups ?? []).filter(
      g => !regionKind(g) && around(g.group) === r
    );
    const part: DiagramDoc = {
      version: 1,
      kind: regionKind(r) as DiagramDoc['kind'],
      nodes: renumbered(
        doc,
        doc.nodes.filter(n => nodeIn(n) === r).map(n => loose(n, r)),
        edges
      ),
      edges,
    };
    if (inner.length > 0) part.groups = inner.map(g => loose(g, r));
    const direction = r.layout?.direction ?? doc.direction;
    if (direction) part.direction = direction;
    return part;
  };
  const parts = seating.map(g => ({ g, built: describePart(partOf(g), doc) }));
  const canvas: DiagramDoc = {
    ...doc,
    nodes: doc.nodes.filter(n => nodeIn(n) === undefined),
    edges: doc.edges.filter(e => lineIn(e) === undefined),
    groups: (doc.groups ?? []).filter(
      g => !regionKind(g) && around(g.group) === undefined
    ),
  };
  const only = parts.length === 1 ? parts[0] : undefined;
  if (
    only &&
    around(only.g.group) === undefined &&
    canvas.nodes.length === 0 &&
    canvas.edges.length === 0 &&
    (canvas.groups ?? []).length === 0
  )
    return only.built;
  const kinds = new Map<string, number>();
  for (const g of seating) {
    const k = regionKind(g) as string;
    kinds.set(k, (kinds.get(k) ?? 0) + 1);
  }
  const words = [...kinds].map(([k, n]) => {
    const [one, many] = REGION_NOUNS[k] ?? REGION_NOUNS.free ?? ['', ''];
    return n === 1 ? one : `${n} ${many}`;
  });
  const out = describePart(canvas, doc, words);
  for (const { g, built } of parts) {
    const name = clean(g.label) || clean(g.name);
    out.lines.push(
      name
        ? `${built.title} ${quoted(name)}${built.summary.slice(built.title.length)}`
        : built.summary,
      ...built.lines
    );
    out.nodes.push(...built.nodes);
  }
  return out;
}

/**
 * Describes a document in plain sentences for a screen reader or a text
 * alternative: the kind of diagram and how many things it has, then its
 * content in reading order. Flowcharts and other box-and-line diagrams list
 * each node with where its edges lead, a group's members together; sequence
 * diagrams list the participants, then every message in order with the
 * fragments, sections and notes between them; class and ER diagrams list
 * each box with its rows and its relations; state diagrams list the states
 * and their transitions. A group with `stack` is said as a column or a row
 * holding its members in the order it places them, as a kanban board's
 * columns and cards are, and a line says that places written on such
 * members are ignored, since the stack places them. A turned node's line
 * says how far it is turned ("turned 30 degrees"), where it is drawn
 * turned. A mind map or a sequence diagram on a canvas (a region, as an
 * editor makes of one) is told as that diagram: the canvas's own elements
 * first, the regions counted in the summary, then each region's summary
 * and lines in turn; a canvas holding nothing but one region is told as
 * that diagram alone. Names are labels, and ids only where there is no
 * label. Long diagrams are cut at `maxLines`, saying how many lines more.
 *
 * Never throws for a valid document (what `coerceDoc` returns); the same
 * document always gives the same words.
 */
export function describeDoc(
  doc: DiagramDoc,
  options: DescribeOptions = {}
): DiagramDescription {
  const built = describeRegions(doc);
  const max = Math.max(0, Math.floor(options.maxLines ?? DEFAULT_MAX_LINES));
  const lines = built.lines.slice(0, max);
  const more = built.lines.length - lines.length;
  const text = [
    built.summary,
    ...lines,
    ...(more ? [`And ${count(more, 'more line', 'more lines')}.`] : []),
  ].join('\n');
  return {
    title: built.title,
    summary: built.summary,
    lines,
    more,
    text,
    nodes: built.nodes,
  };
}
