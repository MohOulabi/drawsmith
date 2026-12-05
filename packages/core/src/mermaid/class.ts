/**
 * A parsed class diagram to a document.
 *
 * A class is a node with its members in `compartments` (fields, then
 * methods; an empty one is left out) and its first annotation as the
 * `stereotype`. Relations are flow edges, `from` the class written on the
 * left: each end takes the UML head written next to it, `..` is dashed, the
 * label goes in the middle and the quoted cardinalities at the ends.
 * Namespaces are groups and notes are `note` nodes, tied to their class by a
 * dashed edge. Relations are `link:<n>`, notes `note:<n>` and the edges
 * tying them `note-link:<n>`, all counted in source order.
 */
import type {
  ClassDiagram,
  ClassEnd,
  ClassNamespace,
  ClassRef,
  ClassRelation,
  ClassStatement,
  FlowClick,
  Label,
  Span,
} from '../mermaid-parser';
import { LIMITS } from '../model/constants';
import type {
  ArrowHead,
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  Direction,
} from '../model/types';
import { LINK_RE } from '../schema/patterns';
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
import { labelText } from './labels';
import type { Warnings } from './warnings';

const HEADS: Record<ClassEnd, ArrowHead> = {
  none: 'none',
  inheritance: 'triangle',
  composition: 'diamondFilled',
  aggregation: 'diamond',
  // UML draws navigability and dependency as an open arrowhead; Mermaid
  // draws both with a filled one.
  association: 'open',
  lollipop: 'lollipop',
};

interface ClassAcc {
  ref: ClassRef;
  label?: Label;
  annotations: Label[];
  members: Label[];
  group?: string;
  /** Named anywhere as a class, not only as the interface end of a
   *  lollipop relation. */
  box: boolean;
}

/**
 * Generic types as Mermaid draws them: `List~Address~` is `List<Address>`.
 * A `~` before a name character opens, any other closes; a leading `~` is
 * the package visibility mark. Unbalanced text is left as written.
 */
function generics(s: string): string {
  let depth = 0;
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i] as string;
    if (c !== '~' || i === 0) {
      out += c;
      continue;
    }
    if (/[\w[(]/.test(s[i + 1] ?? '') && /[\w\])]/.test(s[i - 1] as string)) {
      depth++;
      out += '<';
    } else {
      depth--;
      out += '>';
    }
    if (depth < 0) return s;
  }
  return depth === 0 ? out : s;
}

export function classToDoc(d: ClassDiagram, w: Warnings): DiagramDoc {
  const say = sayer(w);
  const docId = idMaker(say);
  const sheet = styleSheet(say);
  const classes = new Map<string, ClassAcc>();
  const spaces: ClassNamespace[] = [];
  const spaceParent = new Map<ClassNamespace, string>();
  const relations: ClassRelation[] = [];
  const notes: { for?: ClassRef; text: Label; span: Span }[] = [];
  const clicks: FlowClick[] = [];
  let direction: Direction | undefined;

  configNotes(say, d);

  const mention = (ref: ClassRef, box: boolean): ClassAcc => {
    let acc = classes.get(ref.id);
    if (!acc) {
      acc = { ref, annotations: [], members: [], box };
      classes.set(ref.id, acc);
    }
    if (box) acc.box = true;
    return acc;
  };

  // Statements, namespaces included, walked with a stack rather than by
  // recursion, so deep nesting cannot exhaust the call stack.
  const frames: { body: ClassStatement[]; i: number; ns?: ClassNamespace }[] = [
    { body: d.body, i: 0 },
  ];
  for (;;) {
    const frame = frames[frames.length - 1];
    if (!frame) break;
    const st = frame.body[frame.i++];
    if (!st) {
      frames.pop();
      continue;
    }
    switch (st.kind) {
      case 'class': {
        const acc = mention(st.ref, true);
        if (frame.ns) acc.group ??= frame.ns.id;
        if (st.label) acc.label = st.label;
        acc.annotations.push(...st.annotations);
        acc.members.push(...st.members);
        for (const cls of st.classes) sheet.assign(st.ref.id, cls, st.span);
        break;
      }
      case 'member':
        mention(st.ref, true).members.push(st.member);
        break;
      case 'annotation':
        mention(st.ref, true).annotations.push(st.name);
        break;
      case 'relation':
        mention(st.from, st.fromEnd !== 'lollipop');
        mention(st.to, st.toEnd !== 'lollipop');
        relations.push(st);
        break;
      case 'namespace':
        spaces.push(st);
        if (frame.ns) spaceParent.set(st, frame.ns.id);
        frames.push({ body: st.body, i: 0, ns: st });
        break;
      case 'note':
        notes.push(st);
        break;
      case 'direction':
        direction = st.value === 'TD' ? 'TB' : st.value;
        break;
      case 'classDef':
        sheet.def(st);
        break;
      case 'cssClass':
        for (const id of st.ids)
          for (const cls of st.classes) sheet.assign(id, cls, st.span);
        break;
      case 'style':
        sheet.style(st);
        break;
      case 'click':
        clicks.push(st);
        break;
      case 'accTitle':
      case 'accDescr':
        accNote(say, st.kind, st.span);
        break;
      case 'comment':
        break;
    }
  }

  // Namespaces: an id already used by a class cannot also be a group.
  const groups: DiagramGroup[] = [];
  const groupIds = new Set<string>();
  for (const ns of spaces) {
    if (groupIds.has(ns.id)) continue;
    if (classes.has(ns.id)) {
      say(
        'duplicate-id',
        'warning',
        `Namespace "${ns.id}" has the id of a class; its classes are drawn outside any group.`,
        ns.headerSpan
      );
      continue;
    }
    groupIds.add(ns.id);
    const parent = spaceParent.get(ns);
    const g: DiagramGroup = {
      id: docId(ns.id, ns.headerSpan),
      label: ns.id.slice(0, LIMITS.textLength),
    };
    if (parent !== undefined && groupIds.has(parent))
      g.group = docId(parent, ns.headerSpan);
    groups.push(withStyle(g, sheet.of(ns.id, 'group')));
  }

  // Clicks become links.
  const links = new Map<string, string>();
  for (const c of clicks) {
    if (!classes.has(c.id)) {
      say(
        'unknown-target',
        'warning',
        `"${c.id}" is not a class in the diagram.`,
        c.span
      );
      continue;
    }
    if (c.callback !== undefined)
      say(
        'unsupported-feature',
        'warning',
        `The callback "${c.callback}" is not kept: the document only holds links.`,
        c.span
      );
    if (c.url !== undefined) {
      if (c.url.length <= LIMITS.linkLength && LINK_RE.test(c.url))
        links.set(c.id, c.url);
      else
        say(
          'unsafe-link',
          'warning',
          `The link "${c.url.slice(0, 60)}" is not an http, https, mailto or relative link; it was left out.`,
          c.span
        );
    }
    if (c.tooltip !== undefined || (c.target && c.target !== '_self'))
      say(
        'unsupported-feature',
        'info',
        "The link's tooltip and target are not kept.",
        c.span
      );
  }

  // Classes.
  let marked: Span | undefined;
  const nodes: DiagramNode[] = [];
  for (const acc of classes.values()) {
    const id = acc.ref.id;
    const node: DiagramNode = { id: docId(id, acc.ref.span) };
    if (!acc.box) {
      // Only ever the interface end of a lollipop: Mermaid draws it as the
      // lollipop itself, named.
      node.label = id.slice(0, LIMITS.textLength);
      node.shape = 'lollipop';
      nodes.push(node);
      continue;
    }
    node.label = acc.label
      ? plain(say, acc.label)
      : `${id}${acc.ref.generic !== undefined ? `<${acc.ref.generic}>` : ''}`.slice(
          0,
          LIMITS.textLength
        );
    const [first, ...more] = acc.annotations;
    if (first) node.stereotype = plain(say, first);
    if (more[0])
      say(
        'unsupported-feature',
        'warning',
        `"${id}" has more than one annotation; only the first, "${first?.text}", is kept.`,
        more[0].span
      );
    const fields: string[] = [];
    const methods: string[] = [];
    for (const m of acc.members) {
      // Mermaid draws a member's runs of blanks as one space, and two
      // spaces or a tab in a row would part it into cells.
      const text = generics(labelText(m).text)
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, LIMITS.textLength);
      if (/\)\s*[$*]|[$*]$/.test(text)) marked ??= m.span;
      (text.includes('(') ? methods : fields).push(text);
    }
    const compartments = [fields, methods].filter(c => c.length);
    if (compartments.length) node.compartments = compartments;
    if (acc.group !== undefined && groupIds.has(acc.group))
      node.group = docId(acc.group, acc.ref.span);
    const link = links.get(id);
    if (link !== undefined) node.link = link;
    const host = sheet.shape(id);
    if (host !== undefined) node.shape = host;
    nodes.push(withStyle(node, sheet.of(id, 'node')));
  }
  if (marked)
    say(
      'unsupported-feature',
      'info',
      'Mermaid underlines static members ($) and sets abstract ones (*) in italics; rows have no formatting, so the marks are kept as written.',
      marked
    );
  sheet.check(id => classes.has(id) || groupIds.has(id));

  // Relations.
  const edges: DiagramEdge[] = [];
  relations.forEach((r, i) => {
    const head = (end: ClassEnd, ref: ClassRef): ArrowHead =>
      end === 'lollipop' && !(classes.get(ref.id) as ClassAcc).box
        ? 'none'
        : HEADS[end];
    const edge: DiagramEdge = {
      id: linkId(i),
      from: docId(r.from.id, r.from.span),
      to: docId(r.to.id, r.to.span),
    };
    if (r.label) edge.label = plain(say, r.label);
    if (r.fromCard) edge.fromLabel = plain(say, r.fromCard);
    if (r.toCard) edge.toLabel = plain(say, r.toCard);
    const from = head(r.fromEnd, r.from);
    if (from !== 'none') edge.fromHead = from;
    edge.toHead = head(r.toEnd, r.to);
    if (r.dotted) edge.dash = true;
    edges.push(edge);
  });

  // Notes, after the classes so they paint above them.
  notes.forEach((n, i) => {
    const id = `note:${i}`;
    nodes.push({
      id,
      label: plain(say, { ...n.text, text: n.text.text.replace(/\\n/g, '\n') }),
      shape: 'note',
    });
    if (!n.for) return;
    if (!classes.has(n.for.id)) {
      say(
        'unknown-target',
        'warning',
        `The note is for "${n.for.id}", which is not a class in the diagram; it stands alone.`,
        n.for.span
      );
      return;
    }
    edges.push({
      id: `note-link:${i}`,
      from: id,
      to: docId(n.for.id, n.for.span),
      toHead: 'none',
      dash: true,
    });
  });

  return {
    version: 1,
    kind: 'class',
    ...(direction ? { direction } : {}),
    nodes,
    edges,
    ...(groups.length ? { groups } : {}),
  };
}
