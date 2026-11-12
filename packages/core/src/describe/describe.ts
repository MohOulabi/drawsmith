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
    if (ctx.doc.kind === 'state' && node.shape === 'circle')
      return `Start${scope}`;
    if (node.shape === 'final') return `End${scope}`;
    return id;
  }
  const group = ctx.groups.get(id);
  if (group)
    return `the ${clean(group.label) || clean(group.name) || id} ${ctx.doc.kind === 'state' ? 'state' : 'group'}`;
  return id;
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
    if (e.hidden) continue;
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
function describeGraph(ctx: Ctx, kind: string): Built {
  const { doc } = ctx;
  const [one, many, link, links] = NOUNS[kind] ?? NOUNS.free ?? [];
  const visible = doc.nodes.filter(n => !n.hidden);
  const notes = visible.filter(isNote);
  const things = visible.filter(n => !isNote(n));
  // Lines to a note say what the note is about; they are not relations.
  const noteIds = new Set(notes.map(n => n.id));
  const edges = doc.edges.filter(
    e => !e.hidden && !noteIds.has(e.from) && !noteIds.has(e.to)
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
  const parts = [
    count(things.length, one ?? 'shape', many ?? 'shapes'),
    ...(frames.length
      ? [
          count(
            frames.length,
            kind === 'state' ? 'composite state' : 'group',
            kind === 'state' ? 'composite states' : 'groups'
          ),
        ]
      : []),
    count(edges.length, link ?? 'connection', links ?? 'connections'),
    ...(notes.length ? [count(notes.length, 'note', 'notes')] : []),
  ];
  const summary = `${title}${direction ? `, ${direction},` : ''} with ${list(parts)}.`;

  // Reading order: document order, except that a group's members are read
  // together, where the first of them appears, inside a line naming the
  // group.
  const children = new Map<Id | undefined, DiagramGroup[]>();
  for (const g of doc.groups ?? []) {
    const parent = g.parent && ctx.groups.has(g.parent) ? g.parent : undefined;
    children.set(parent, [...(children.get(parent) ?? []), g]);
  }
  const members = new Map<Id, DiagramNode[]>();
  for (const n of visible)
    if (n.group && ctx.groups.has(n.group))
      members.set(n.group, [...(members.get(n.group) ?? []), n]);
  const top = (id: Id): Id => {
    let g = ctx.groups.get(id);
    const seen = new Set<Id>();
    while (g?.parent && ctx.groups.has(g.parent) && !seen.has(g.parent)) {
      seen.add(g.id);
      g = ctx.groups.get(g.parent);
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
        .filter(e => e.from === n.id && !e.hidden)
        .map(e => nameOf(ctx, e.to));
      return sentence(
        `Note${about.length ? ` on ${list(about)}` : ''}: ${name}`
      );
    }
    const rows = rowsOf(kind, n);
    const head = rows ? sentence(`${name}: ${rows}`) : '';
    const rel = said(n);
    if (rel.length === 0)
      return head || (named || incoming.has(n.id) ? '' : sentence(name));
    if (graphKind) return [head, ...rel.map(sentence)].join(' ').trim();
    return [head, sentence(`${name} ${list(rel)}`)].join(' ').trim();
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
      const noun = kind === 'state' ? 'Composite state' : 'Group';
      const label = clean(g.label) || clean(g.name) || g.id;
      lines.push(
        sentence(
          `${noun} ${label} contains ${contents.length ? list(contents) : 'nothing'}`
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
    const text = [
      sentence(name),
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

/**
 * Describes a document in plain sentences for a screen reader or a text
 * alternative: the kind of diagram and how many things it has, then its
 * content in reading order. Flowcharts and other box-and-line diagrams list
 * each node with where its edges lead, a group's members together; sequence
 * diagrams list the participants, then every message in order with the
 * fragments, sections and notes between them; class and ER diagrams list
 * each box with its rows and its relations; state diagrams list the states
 * and their transitions. Names are labels, and ids only where there is no
 * label. Long diagrams are cut at `maxLines`, saying how many lines more.
 *
 * Never throws for a valid document (what `coerceDoc` returns); the same
 * document always gives the same words.
 */
export function describeDoc(
  doc: DiagramDoc,
  options: DescribeOptions = {}
): DiagramDescription {
  const ctx: Ctx = {
    doc,
    nodes: new Map(doc.nodes.map(n => [n.id, n])),
    groups: new Map((doc.groups ?? []).map(g => [g.id, g])),
  };
  const kind = isSequence(doc) ? 'sequence' : (doc.kind ?? 'flowchart');
  const built =
    kind === 'sequence' ? describeSequence(ctx) : describeGraph(ctx, kind);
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
