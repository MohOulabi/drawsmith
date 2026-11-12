/**
 * A sequence document as a Mermaid sequence diagram.
 *
 * The document says where things are by message index; Mermaid says it by
 * the order of statements. The writer rebuilds that order: fragments become
 * a tree of sections by their message ranges, each message goes into the
 * deepest section around it, a note goes into the section of its message
 * `from` just before message `to`, an activation bar is an `activate` after
 * its first message and a `deactivate` after its last, and `create` and
 * `destroy` come just before the message they name. Read back, every index
 * comes out as it went in.
 */
import type {
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
} from '../../model/types';
import {
  docFields,
  edgeFields,
  escapeText,
  hasControl,
  Ids,
  Lines,
  type Notes,
  nodeFields,
  rgb,
} from './common';

/** The longest note text written; see `noteLine`. */
const MAX_NOTE = 1_000;

const OPS = new Set(['alt', 'opt', 'loop', 'par', 'critical', 'break']);
/** The section keyword each operator takes. */
const SECTION: Record<string, string> = {
  alt: 'else',
  par: 'and',
  critical: 'option',
};

/** Whether `id` can be a participant id as written in a message. */
function isActorId(id: string): boolean {
  return (
    id.length > 0 &&
    !/[\s:,;<>#"]|-[->x)]|^[-+]/.test(id) &&
    !hasControl(id) &&
    !/^(end|else|and|option|note|participant|actor|box|rect|loop|alt|opt|par|critical|break|autonumber|activate|deactivate|create|destroy|title|link|links)$/i.test(
      id
    )
  );
}

/** Text after a `:` or `as`: escaped, with `;` written as a code since
 *  Mermaid splits statements there. */
function text(s: string): string {
  return escapeText(s, ';');
}

interface Fragment {
  node: DiagramNode;
  from: number;
  to: number;
  /** Where each section starts: `from`, then each branch's `at`. */
  starts: number[];
  /** The sections' contents. */
  sections: Item[][];
}

type Item =
  | { kind: 'message'; key: number; i: number }
  | { kind: 'fragment'; key: number; f: Fragment }
  | { kind: 'note'; key: number; n: DiagramNode };

export function writeSequence(doc: DiagramDoc, notes: Notes): string {
  docFields(doc, notes);
  if (doc.direction !== undefined && doc.direction !== 'LR')
    notes.dropped('A direction other than left to right');
  const out = new Lines();
  const ids = new Ids(notes, isActorId);
  const lifelines = doc.nodes.filter(n => n.shape === 'lifeline');
  const isLifeline = new Set(lifelines.map(n => n.id));
  for (const n of lifelines) if (isActorId(n.id)) ids.reserve(n.id);
  const name = (id: string): string => ids.get(id);

  const messages: DiagramEdge[] = [];
  for (const e of doc.edges) {
    if (e.variant !== 'message')
      notes.add(
        'skipped',
        `"${e.id}" is not a message; a sequence diagram has only messages, so it was left out.`,
        e.id
      );
    else if (!isLifeline.has(e.from) || !isLifeline.has(e.to))
      notes.add(
        'skipped',
        `Message "${e.id}" does not run between two lifelines; it was left out.`,
        e.id
      );
    else messages.push(e);
  }
  const total = messages.length;
  messages.forEach((e, i) => {
    if (e.id !== `message:${i}`)
      notes.renumbered('messages', e.id, `message:${i}`);
  });

  // Fragments as a tree: outer before inner, an earlier one enclosing a
  // later one with the same range, as the document says.
  const order = new Map(doc.nodes.map((n, i) => [n, i]));
  const inRange = (n: DiagramNode): boolean =>
    n.messageRange !== undefined &&
    n.messageRange.from >= 0 &&
    n.messageRange.to < total &&
    n.messageRange.from <= n.messageRange.to;
  const fragments: Fragment[] = [];
  const root: Item[] = [];
  const candidates = doc.nodes
    .filter(n => n.shape === 'fragment')
    .filter(n => {
      if (inRange(n)) return true;
      notes.add(
        'skipped',
        `Fragment "${n.id}" covers no message of the diagram; Mermaid has nowhere to put it, so it was left out.`,
        n.id
      );
      return false;
    })
    .sort((a, b) => {
      const x = a.messageRange as { from: number; to: number };
      const y = b.messageRange as { from: number; to: number };
      return (
        x.from - y.from ||
        y.to - x.to ||
        (order.get(a) as number) - (order.get(b) as number)
      );
    });
  /** The section of `f` that message `i` is in. */
  const sectionOf = (f: Fragment, i: number): number => {
    let s = 0;
    while (s + 1 < f.starts.length && (f.starts[s + 1] as number) <= i) s++;
    return s;
  };
  const stack: Fragment[] = [];
  for (const n of candidates) {
    const { from, to } = n.messageRange as { from: number; to: number };
    while (stack.length && (stack[stack.length - 1] as Fragment).to < from)
      stack.pop();
    const parent = stack[stack.length - 1];
    if (
      parent &&
      (to > parent.to || sectionOf(parent, from) !== sectionOf(parent, to))
    ) {
      notes.add(
        'skipped',
        `Fragment "${n.id}" crosses the edge of "${parent.node.id}" or of one of its sections; Mermaid fragments nest, so it was left out.`,
        n.id
      );
      continue;
    }
    const ats = (n.branches ?? []).map(b =>
      Math.min(to + 1, Math.max(from, b.at))
    );
    for (let k = 1; k < ats.length; k++)
      ats[k] = Math.max(ats[k] as number, ats[k - 1] as number);
    const f: Fragment = {
      node: n,
      from,
      to,
      starts: [from, ...ats],
      sections: [[], ...ats.map(() => [])],
    };
    if (parent)
      (parent.sections[sectionOf(parent, from)] as Item[]).push({
        kind: 'fragment',
        key: from,
        f,
      });
    else root.push({ kind: 'fragment', key: from, f });
    fragments.push(f);
    stack.push(f);
  }
  fragments.forEach((f, i) => {
    if (f.node.id !== `fragment:${i}`)
      notes.renumbered('fragments', f.node.id, `fragment:${i}`);
  });

  /** The deepest section around message `i`. */
  const container = (i: number): Item[] => {
    let list = root;
    let level: Fragment[] = fragments.filter(f => !parentOf.has(f));
    for (;;) {
      const f = level.find(x => x.from <= i && i <= x.to);
      if (!f) return list;
      const s = sectionOf(f, i);
      list = f.sections[s] as Item[];
      level = children.get(f)?.[s] ?? [];
    }
  };
  const parentOf = new Map<Fragment, Fragment>();
  const children = new Map<Fragment, Fragment[][]>();
  for (const f of fragments) {
    children.set(
      f,
      f.sections.map(sec =>
        sec.flatMap(it => (it.kind === 'fragment' ? [it.f] : []))
      )
    );
    for (const sec of f.sections)
      for (const it of sec) if (it.kind === 'fragment') parentOf.set(it.f, f);
  }
  for (let i = 0; i < total; i++)
    container(i).push({ kind: 'message', key: i, i });

  // Notes: in the section of message `from`, just before message `to`.
  for (const note of doc.nodes) {
    if (note.shape !== 'note') continue;
    let n = note;
    const r = n.messageRange;
    if (n.lifeline === undefined || !isLifeline.has(n.lifeline)) {
      // A note beside the messages it spans: written over the two ends of
      // the first of them, before it.
      const m =
        r && r.from >= 0 && r.from < total ? messages[r.from] : undefined;
      if (!m) {
        notes.add(
          'skipped',
          `Note "${n.id}" is not on a lifeline and spans no message; a Mermaid note names its participants, so it was left out.`,
          n.id
        );
        continue;
      }
      notes.approx(
        'A Mermaid note names its participants; a note beside messages is written over the ends of the first one',
        n.id
      );
      n = {
        ...n,
        lifeline: m.from,
        lifelineTo: m.to,
        messageRange: { from: r?.from ?? 0, to: r?.from ?? 0 },
      };
    }
    if (n.lifelineTo !== undefined && !isLifeline.has(n.lifelineTo)) {
      notes.add(
        'skipped',
        `Note "${n.id}" stretches to "${n.lifelineTo}", which is not a lifeline; it covers its own lifeline only.`,
        n.id
      );
      const { lifelineTo: _, ...rest } = n;
      n = rest;
    }
    const nr = n.messageRange;
    const to = nr ? Math.min(Math.max(nr.to, 0), total) : total;
    const from = nr ? Math.min(Math.max(nr.from, 0), to) : to;
    (from < total ? container(from) : root).push({
      kind: 'note',
      key: to - 0.5,
      n,
    });
  }
  const noteIds: string[] = [];

  // Activation bars, by lifeline, nested as Mermaid's stack of them is.
  const starts = new Map<number, DiagramNode[]>();
  const ends = new Map<number, DiagramNode[]>();
  const bars = doc.nodes
    .filter(
      n =>
        n.shape !== 'note' && n.shape !== 'fragment' && n.shape !== 'lifeline'
    )
    .filter(n => {
      if (n.lifeline !== undefined && isLifeline.has(n.lifeline) && inRange(n))
        return true;
      notes.add(
        'skipped',
        `"${n.id}" is neither a participant, a fragment, a note nor an activation bar on a lifeline; a sequence diagram has nowhere to put it.`,
        n.id
      );
      return false;
    })
    .sort((a, b) => {
      const x = a.messageRange as { from: number; to: number };
      const y = b.messageRange as { from: number; to: number };
      return x.from - y.from || y.to - x.to;
    });
  const open = new Map<string, DiagramNode[]>();
  let barIndex = 0;
  for (const b of bars) {
    const { from, to } = b.messageRange as { from: number; to: number };
    const line = b.lifeline as string;
    const st = (open.get(line) ?? []).filter(
      x => (x.messageRange as { to: number }).to >= from
    );
    const top = st[st.length - 1];
    if (top && (top.messageRange as { to: number }).to < to) {
      notes.add(
        'skipped',
        `Activation "${b.id}" overlaps another on "${line}" without nesting in it; Mermaid's bars nest, so it was left out.`,
        b.id
      );
      continue;
    }
    st.push(b);
    open.set(line, st);
    if (b.id !== `activation:${barIndex}`)
      notes.renumbered('activation bars', b.id, `activation:${barIndex}`);
    barIndex++;
    nodeFields(b, notes, ['lifeline', 'messageRange', 'label', 'shape']);
    starts.set(from, [...(starts.get(from) ?? []), b]);
    ends.set(to, [...(ends.get(to) ?? []), b]);
  }

  // Participants, with boxes around runs of the same group. A created
  // participant is declared where it is created; the ones after it in the
  // document follow it there, so the order of lifelines stays.
  const header = (n: DiagramNode, create: boolean): string => {
    nodeFields(n, notes, [
      'label',
      'shape',
      'icon',
      'group',
      'createAt',
      'destroyAt',
      'link',
    ]);
    if (n.stem !== undefined) notes.dropped('A lifeline length', n.id);
    if (n.style !== undefined) notes.dropped('A participant style', n.id);
    if (n.icon !== undefined && n.icon !== 'user')
      notes.add(
        'dropped',
        `Participant "${n.id}" has the icon "${n.icon}"; Mermaid draws only actors, so it was left out.`,
        n.id
      );
    const id = name(n.id);
    const label = n.label ?? '';
    return `${create ? 'create ' : ''}${n.icon === 'user' ? 'actor' : 'participant'} ${id}${label !== id ? ` as ${text(label)}` : ''}`;
  };
  const boxes = new Map((doc.groups ?? []).map(g => [g.id, g]));
  const usedBoxes = new Set<string>();
  let box: string | undefined;
  let boxCount = 0;
  const openBox = (group: string | undefined): void => {
    if (group === box) return;
    if (box !== undefined) out.close('end');
    box = undefined;
    const g = group !== undefined ? boxes.get(group) : undefined;
    if (!g) return;
    if (usedBoxes.has(g.id))
      notes.add(
        'not-reimported',
        `The participants of box "${g.id}" are not next to each other; it is written as two boxes.`,
        g.id
      );
    else if (g.id !== `box:${boxCount}`)
      notes.renumbered('boxes', g.id, `box:${boxCount}`);
    usedBoxes.add(g.id);
    boxCount++;
    out.open(boxLine(g, notes));
    box = g.id;
  };
  const created = new Map<number, DiagramNode[]>();
  const following = new Map<DiagramNode, DiagramNode[]>();
  let last: DiagramNode | undefined;
  const top: DiagramNode[] = [];
  for (const n of lifelines) {
    if (n.createAt !== undefined) {
      const at = Math.min(Math.max(n.createAt, 0), total);
      created.set(at, [...(created.get(at) ?? []), n]);
      following.set(n, []);
      last = n;
      if (n.group !== undefined)
        notes.add(
          'not-reimported',
          `"${n.id}" is created mid-diagram, where it cannot be inside a box.`,
          n.id
        );
    } else if (last) (following.get(last) as DiagramNode[]).push(n);
    else top.push(n);
  }
  const destroyed = new Map<number, DiagramNode[]>();
  for (const n of lifelines)
    if (n.destroyAt !== undefined) {
      const at = Math.min(Math.max(n.destroyAt, 0), total);
      destroyed.set(at, [...(destroyed.get(at) ?? []), n]);
    }

  out.line('sequenceDiagram');
  out.indent(1);
  for (const n of top) {
    openBox(n.group);
    out.line(header(n, false));
  }
  openBox(undefined);
  for (const n of lifelines)
    if (n.link !== undefined) out.line(`link ${name(n.id)}: Link @ ${n.link}`);

  const beforeMessage = (i: number): void => {
    for (const n of created.get(i) ?? []) {
      out.line(header(n, true));
      for (const m of following.get(n) ?? []) out.line(header(m, false));
    }
    for (const n of destroyed.get(i) ?? []) out.line(`destroy ${name(n.id)}`);
  };
  const afterMessage = (i: number): void => {
    const ending = (ends.get(i) ?? []).filter(
      b => (b.messageRange as { from: number }).from < i
    );
    for (const b of [...ending].reverse())
      out.line(`deactivate ${name(b.lifeline as string)}`);
    const opening = starts.get(i) ?? [];
    for (const b of opening) out.line(`activate ${name(b.lifeline as string)}`);
    for (const b of [...opening].reverse())
      if ((b.messageRange as { to: number }).to === i)
        out.line(`deactivate ${name(b.lifeline as string)}`);
  };

  const writeItems = (items: Item[]): void => {
    const sorted = items
      .map((it, k) => [it, k] as const)
      .sort((a, b) => a[0].key - b[0].key || a[1] - b[1])
      .map(x => x[0]);
    for (const it of sorted) {
      if (it.kind === 'message') {
        beforeMessage(it.i);
        out.line(message(messages[it.i] as DiagramEdge, name, notes));
        afterMessage(it.i);
      } else if (it.kind === 'note') {
        noteIds.push(it.n.id);
        out.line(noteLine(it.n, name, notes));
      } else writeFragment(it.f);
    }
  };
  const writeFragment = (f: Fragment): void => {
    const n = f.node;
    nodeFields(n, notes, [
      'label',
      'shape',
      'messageRange',
      'style',
      'guard',
      'branches',
    ]);
    const label = n.label ?? '';
    let op = label;
    let head: string;
    if (label === '') {
      const fill = n.style?.fill;
      const colour = fill?.startsWith('#') ? rgb(fill) : undefined;
      if (fill !== undefined && !colour)
        notes.dropped('A palette colour (it follows the theme)', n.id);
      if (n.guard !== undefined)
        notes.add(
          'dropped',
          `The guard of the band "${n.id}" is not drawn by Mermaid; it was left out.`,
          n.id
        );
      head = colour ? `rect ${colour}` : 'rect';
      op = 'rect';
    } else {
      if (!OPS.has(label)) {
        notes.approx(
          `Mermaid has no "${label}" fragment; it is written as "opt"`,
          n.id
        );
        op = 'opt';
      }
      if (n.style !== undefined) notes.dropped('A fragment style', n.id);
      head = n.guard !== undefined ? `${op} ${text(n.guard)}` : op;
    }
    out.open(head);
    f.sections.forEach((sec, s) => {
      if (s > 0) {
        const b = (n.branches ?? [])[s - 1] as { label: string };
        const word = b.label.split(/\s/, 1)[0] as string;
        const keyword = SECTION[op] ?? 'else';
        out.close();
        out.open(
          ['else', 'and', 'option'].includes(word)
            ? text(b.label)
            : `${keyword}${b.label ? ` ${text(b.label)}` : ''}`
        );
      }
      writeItems(sec);
    });
    out.close('end');
  };
  writeItems(root);
  beforeMessage(total);
  noteIds.forEach((id, i) => {
    if (id !== `note:${i}`) notes.renumbered('notes', id, `note:${i}`);
  });
  for (const g of doc.groups ?? [])
    if (!usedBoxes.has(g.id))
      notes.add(
        'skipped',
        `Group "${g.id}" holds no participant declared at the top; Mermaid boxes hold participants, so it was left out.`,
        g.id
      );
  return out.text();
}

function boxLine(g: DiagramGroup, notes: Notes): string {
  const fill = g.style?.fill;
  const colour = fill?.startsWith('#') ? rgb(fill) : undefined;
  if (fill !== undefined && !colour)
    notes.dropped('A palette colour (it follows the theme)', g.id);
  const title = g.label !== undefined ? text(g.label) : '';
  return ['box', colour, title].filter(Boolean).join(' ');
}

/** A message as an arrow. */
function message(
  e: DiagramEdge,
  name: (id: string) => string,
  notes: Notes
): string {
  edgeFields(e, notes);
  if (e.style !== undefined) notes.dropped('A message style', e.id);
  for (const k of ['fromLabel', 'toLabel', 'routing'] as const)
    if (e[k] !== undefined) notes.dropped(`A message's "${k}"`, e.id);
  const type = e.messageType ?? 'sync';
  const dotted = e.dash ?? type === 'return';
  let head = e.toHead ?? (type === 'sync' ? 'solid' : 'open');
  if (!['solid', 'open', 'cross', 'none'].includes(head)) {
    notes.approx(
      `Mermaid messages have no "${head}" arrowhead; it is written as an arrow`,
      e.id
    );
    head = 'solid';
  }
  const both = e.fromHead !== undefined && e.fromHead !== 'none';
  if (both && (head !== 'solid' || e.fromHead !== 'solid'))
    notes.add(
      'approximate',
      `Mermaid draws arrowheads at both ends only as two filled arrows; "${e.id}" is written that way.`,
      e.id
    );
  const end =
    both || head === 'solid'
      ? '>>'
      : head === 'open'
        ? ')'
        : head === 'cross'
          ? 'x'
          : '>';
  const arrow = `${both ? '<<' : ''}${dotted ? '--' : '-'}${end}`;
  const readType = dotted ? 'return' : end === ')' ? 'async' : 'sync';
  if (readType !== type)
    notes.add(
      'not-reimported',
      `Message "${e.id}" is read back as a${readType === 'async' ? 'n' : ''} ${readType} message: Mermaid's line and arrowhead decide the type.`,
      e.id
    );
  return `${name(e.from)}${arrow}${name(e.to)}: ${text(e.label ?? '')}`;
}

function noteLine(
  n: DiagramNode,
  name: (id: string) => string,
  notes: Notes
): string {
  nodeFields(n, notes, [
    'label',
    'shape',
    'lifeline',
    'lifelineTo',
    'noteSide',
    'messageRange',
  ]);
  if (n.style !== undefined) notes.dropped('A note style', n.id);
  const a = name(n.lifeline as string);
  const where =
    n.lifelineTo !== undefined && n.lifelineTo !== n.lifeline
      ? `over ${a},${name(n.lifelineTo)}`
      : n.noteSide !== undefined
        ? `${n.noteSide} of ${a}`
        : `over ${a}`;
  // The reader skips a note longer than 4,000 characters, so its text is
  // cut well short of that.
  const label = n.label ?? '';
  if (label.length > MAX_NOTE)
    notes.add(
      'dropped',
      `The text of note "${n.id}" was cut to ${MAX_NOTE} characters: a note line has a length limit.`,
      n.id
    );
  return `Note ${where}: ${text(label.slice(0, MAX_NOTE))}`;
}
