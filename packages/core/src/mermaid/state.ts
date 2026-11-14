/**
 * A parsed state diagram to a document.
 *
 * States are rounded nodes; a composite state is a group, nested as written,
 * and an id that is composite anywhere is the group, never a node. A state
 * belongs to the composite it is first named in. `[*]` is one start and one
 * end per scope: the diagram, each composite state, and each concurrent
 * region after a `--`. They are `start:<scope>` and `end:<scope>`, where the
 * scope is empty for the diagram, the composite's id, or `<id>:<n>` for its
 * region n (counted from 1 after the first). Choices are small diamonds,
 * forks and joins bars, notes `note` nodes tied to their state by a dashed
 * edge. Transitions are `link:<n>`, notes `note:<n>` and the edges tying
 * them `note-link:<n>`, counted in source order. No Mermaid state id holds
 * a `:`, so none of these can collide with one.
 */
import type {
  Label,
  Span,
  StateDiagram,
  StateRef,
  StateStatement,
} from '../mermaid-parser';
import { LIMITS } from '../model/constants';
import type {
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  Direction,
} from '../model/types';
import {
  accNote,
  configNotes,
  idMaker,
  plain,
  sayer,
  styleSheet,
  withStyle,
} from './common';
import { linkId } from './ids';
import type { Warnings } from './warnings';

/** Sizes of the pseudo-states, near Mermaid's. */
const START = 20;
const END = 24;
const CHOICE = 28;
const BAR = { long: 72, short: 8 };

interface NodeAcc {
  kind: 'state' | 'start' | 'end' | 'note';
  span: Span;
  group?: string;
  descriptions: Label[];
  pseudo?: 'choice' | 'fork' | 'join';
}

interface Composite {
  id: string;
  parent?: string;
  span: Span;
  description?: Label;
  regions: number;
}

interface Frame {
  body: StateStatement[];
  i: number;
  /** The composite this body belongs to. */
  group?: Composite;
  /** The scope `[*]` names here. */
  scope: string;
}

export function stateToDoc(d: StateDiagram, w: Warnings): DiagramDoc {
  const say = sayer(w);
  const docId = idMaker(say, false);
  const sheet = styleSheet(say);
  const nodes = new Map<string, NodeAcc>();
  const composites = new Map<string, Composite>();
  const transitions: { from: string; to: string; label?: Label; span: Span }[] =
    [];
  const noteLinks: { note: string; to: string; span: Span }[] = [];
  let notes = 0;
  let direction: Direction | undefined;
  let sides: Span | undefined;
  let scaled: Span | undefined;

  configNotes(say, d);

  const mention = (
    key: string,
    kind: NodeAcc['kind'],
    at: Span,
    group: Composite | undefined
  ): NodeAcc => {
    let acc = nodes.get(key);
    if (!acc) {
      acc = { kind, span: at, descriptions: [] };
      if (group) acc.group = group.id;
      nodes.set(key, acc);
    }
    return acc;
  };
  const end = (r: StateRef, f: Frame): string => {
    if (r.kind !== 'state') {
      const key = `${r.kind}:${f.scope}`;
      mention(key, r.kind, r.span, f.group);
      return key;
    }
    mention(r.id, 'state', r.span, f.group);
    for (const cls of r.classes) sheet.assign(r.id, cls, r.span);
    return r.id;
  };

  const frames: Frame[] = [{ body: d.body, i: 0, scope: '' }];
  for (;;) {
    const f = frames[frames.length - 1];
    if (!f) break;
    const st = f.body[f.i++];
    if (!st) {
      frames.pop();
      continue;
    }
    switch (st.kind) {
      case 'transition':
        transitions.push({
          from: end(st.from, f),
          to: end(st.to, f),
          ...(st.label ? { label: st.label } : {}),
          span: st.span,
        });
        break;
      case 'state': {
        for (const cls of st.classes) sheet.assign(st.id, cls, st.span);
        if (st.body) {
          let c = composites.get(st.id);
          if (!c) {
            c = { id: st.id, span: st.idSpan, regions: 0 };
            if (f.group) c.parent = f.group.id;
            composites.set(st.id, c);
          }
          if (st.description) c.description = st.description;
          frames.push({ body: st.body, i: 0, group: c, scope: st.id });
          break;
        }
        const acc = mention(st.id, 'state', st.idSpan, f.group);
        if (st.description) acc.descriptions.push(st.description);
        if (st.pseudo) acc.pseudo = st.pseudo;
        break;
      }
      case 'description': {
        const acc = mention(st.id, 'state', st.idSpan, f.group);
        if (st.text) acc.descriptions.push(st.text);
        for (const cls of st.classes) sheet.assign(st.id, cls, st.span);
        break;
      }
      case 'note': {
        const key = `note:${notes++}`;
        mention(st.id, 'state', st.idSpan, f.group);
        mention(key, 'note', st.span, f.group).descriptions.push(st.text);
        noteLinks.push({ note: key, to: st.id, span: st.idSpan });
        sides ??= st.span;
        break;
      }
      case 'divider':
        if (f.group) {
          const c = f.group;
          c.regions++;
          f.scope = `${c.id}:${c.regions}`;
          if (c.regions === 1)
            say(
              'unsupported-feature',
              'warning',
              `"${c.id}" has concurrent regions; they are drawn together in one frame, without the dashed lines between them.`,
              st.span
            );
        }
        break;
      case 'setting':
        if (/^scale/i.test(st.text)) scaled ??= st.span;
        break;
      case 'direction':
        if (f.group)
          say(
            'unsupported-feature',
            'info',
            `A composite state's own direction is not kept; "${f.group.id}" flows with the whole diagram.`,
            st.span
          );
        else direction = st.value === 'TD' ? 'TB' : st.value;
        break;
      case 'classDef':
        sheet.def(st);
        break;
      case 'class':
        for (const id of st.ids)
          for (const cls of st.classes) sheet.assign(id, cls, st.span);
        break;
      case 'style':
        sheet.style(st);
        break;
      case 'accTitle':
      case 'accDescr':
        accNote(say, st.kind, st.span);
        break;
      case 'comment':
        break;
    }
  }
  if (sides)
    say(
      'unsupported-feature',
      'info',
      'A note is drawn next to its state, but which side ("left of", "right of") is not kept: layout places it.',
      sides
    );
  if (scaled)
    say('unsupported-feature', 'info', '"scale" is not kept.', scaled);

  // Composite states, outer before inner as they were opened.
  const groups: DiagramGroup[] = [];
  for (const c of composites.values()) {
    const g: DiagramGroup = {
      id: docId(c.id, c.span),
      label: c.description
        ? plain(say, c.description)
        : c.id.slice(0, LIMITS.textLength),
    };
    if (c.parent !== undefined) g.group = docId(c.parent, c.span);
    groups.push(withStyle(g, sheet.of(c.id, 'group')));
  }

  const across = direction === 'LR' || direction === 'RL';
  const out: DiagramNode[] = [];
  for (const [key, acc] of nodes) {
    if (composites.has(key)) continue;
    const node: DiagramNode = { id: docId(key, acc.span) };
    if (acc.kind === 'start')
      Object.assign(node, {
        shape: 'circle',
        w: START,
        h: START,
        // Mermaid's start is a filled dot; the catalogue's circle filled
        // with its own outline colour draws one.
        style: { color: 'slate', fill: 'slate' },
      });
    else if (acc.kind === 'end')
      Object.assign(node, { shape: 'final', w: END, h: END });
    else if (acc.kind === 'note') {
      node.label = plain(say, acc.descriptions[0] as Label);
      node.shape = 'note';
    } else if (acc.pseudo === 'choice')
      Object.assign(node, { shape: 'diamond', w: CHOICE, h: CHOICE });
    else if (acc.pseudo)
      Object.assign(node, {
        shape: 'bar',
        w: across ? BAR.short : BAR.long,
        h: across ? BAR.long : BAR.short,
      });
    else {
      const [first, ...rest] = acc.descriptions;
      node.label = first ? plain(say, first) : key.slice(0, LIMITS.textLength);
      node.shape = 'round';
      // More than one description: Mermaid draws the first as the title
      // and the rest under a rule.
      if (rest.length) node.compartments = [rest.map(l => plain(say, l))];
    }
    if (acc.group !== undefined) node.group = docId(acc.group, acc.span);
    const host = sheet.shape(key);
    if (host !== undefined) node.shape = host;
    if (acc.kind === 'state')
      withStyle(node, { ...node.style, ...sheet.of(key, 'node') });
    out.push(node);
  }
  sheet.check(id => nodes.has(id) || composites.has(id));

  const edges: DiagramEdge[] = transitions.map((t, i) => {
    const edge: DiagramEdge = {
      id: linkId(i),
      from: docId(t.from, t.span),
      to: docId(t.to, t.span),
    };
    if (t.label) edge.label = plain(say, t.label);
    return edge;
  });
  for (const l of noteLinks)
    edges.push({
      id: `note-link:${l.note.slice(5)}`,
      from: l.note,
      to: docId(l.to, l.span),
      toHead: 'none',
      dash: true,
    });

  return {
    version: 1,
    kind: 'state',
    ...(direction ? { direction } : {}),
    nodes: out,
    edges,
    ...(groups.length ? { groups } : {}),
  };
}
