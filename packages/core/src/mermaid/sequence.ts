/**
 * A parsed sequence diagram to a document, in the form the model describes:
 * participants are `lifeline` nodes in the order they first appear; messages
 * are `message` edges in time order; fragments, activation bars and notes
 * are nodes placed by `messageRange`; a `box` is a group.
 *
 * Ids: participants keep their Mermaid ids. Everything else gets
 * `message:<n>`, `fragment:<n>`, `activation:<n>`, `note:<n>` or `box:<n>`,
 * counted from 0 in source order (an activation counts where it starts).
 * Mermaid ids cannot contain `:`, so these never collide with a
 * participant, and text appended later never renumbers what came before.
 *
 * Nodes come in this order, which is also paint order: participants, then
 * fragments (an enclosing fragment before those inside it), then activation
 * bars (in the order they start, so a nested bar comes after the bar it
 * nests in), then notes.
 */

import type {
  Label,
  SeqFragment,
  SeqMessage,
  SeqNote,
  SeqStatement,
  SequenceDiagram,
  Span,
} from '../mermaid-parser';
import { LIMITS } from '../model/constants';
import type {
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  FragmentBranch,
  MessageType,
} from '../model/types';
import { LINK_RE } from '../schema/patterns';
import { cssColor } from './colors';
import { fitId } from './ids';
import { labelText } from './labels';
import type { Warnings } from './warnings';
import { addWarning } from './warnings';

/** A fragment section, or the top level: what a message or note is in.
 *  Compared by identity. */
interface Section {
  parent?: Section;
}

interface Participant {
  id: string;
  label?: Label;
  actor: boolean;
  declared: boolean;
  firstSpan: Span;
  group?: string;
  createAt?: number;
  destroyAt?: number;
  link?: string;
  /** Mermaid 11 participant type, other than `participant` and `actor`. */
  type?: string;
}

interface MessageAcc {
  stmt: SeqMessage;
  section: Section;
}

interface FragmentAcc {
  id: string;
  stmt: SeqFragment;
  /** Message count when it opened and when it closed. */
  start: number;
  end?: number;
  /** Message count when each section after the first opened. */
  ats: number[];
}

interface ActivationAcc {
  id: string;
  lifeline: string;
  start: number;
  end?: number;
  span: Span;
}

interface NoteAcc {
  id: string;
  stmt: SeqNote;
  section: Section;
  /** Message count when the note was read: it sits before that message. */
  at: number;
  /** The last message read so far directly in the note's section. */
  prev?: number;
  /** The last message read so far directly in the nearest section around
   *  the note's that has one. */
  outer?: number;
}

/** A body being walked; a fragment frame steps through its sections. */
interface Frame {
  body: SeqStatement[];
  i: number;
  section: Section;
  fragment?: FragmentAcc;
  /** Index of the section being walked, in a fragment frame. */
  s?: number;
  box?: string;
}

/** Message type and the ends that differ from its defaults. */
function messageEnds(
  m: SeqMessage
): Pick<DiagramEdge, 'messageType' | 'toHead' | 'fromHead'> {
  // Solid lines are calls, dotted lines replies; `-)` is Mermaid's async.
  const messageType: MessageType =
    m.line === 'dotted' ? 'return' : m.head === 'open' ? 'async' : 'sync';
  // The head each type draws when `toHead` is absent.
  const implied = messageType === 'sync' ? 'solid' : 'open';
  const head =
    m.head === 'arrow'
      ? 'solid'
      : m.head === 'open'
        ? 'open'
        : m.head === 'cross'
          ? 'cross'
          : 'none';
  return {
    messageType,
    ...(head !== implied ? { toHead: head } : {}),
    ...(m.both ? { fromHead: 'solid' as const } : {}),
  };
}

/**
 * `streaming`: the text may continue, so what is still open at its end (a
 * fragment, a bar, a `create` waiting for its message) is not reported.
 */
export function sequenceToDoc(
  d: SequenceDiagram,
  w: Warnings,
  streaming: boolean
): DiagramDoc {
  const people = new Map<string, Participant>();
  const messages: MessageAcc[] = [];
  const fragments: FragmentAcc[] = [];
  const activations: ActivationAcc[] = [];
  const open = new Map<string, ActivationAcc[]>();
  const notes: NoteAcc[] = [];
  const boxes: DiagramGroup[] = [];
  let activationCount = 0;
  /** The last message directly in each section. */
  const lastIn = new Map<Section, number>();
  /** The last message in the nearest section around `section` that has
   *  one, walking outwards. */
  const outerMessage = (section: Section): { outer?: number } => {
    for (let s = section.parent; s; s = s.parent) {
      const m = lastIn.get(s);
      if (m !== undefined) return { outer: m };
    }
    return {};
  };
  let explicit = false;
  let numbered: Span | undefined;
  const pendingCreate: string[] = [];
  const pendingDestroy: string[] = [];

  const note = (
    code: Parameters<typeof addWarning>[1],
    severity: 'warning' | 'info',
    message: string,
    at: Span
  ): void => addWarning(w, code, severity, message, at);

  /** The participant `id`, created where it is first named. */
  const person = (id: string, at: Span): Participant => {
    let p = people.get(id);
    if (!p) {
      p = { id, actor: false, declared: false, firstSpan: at };
      people.set(id, p);
    }
    return p;
  };

  const text = (label: Label): string => {
    const t = labelText(label);
    if (t.formatting)
      note(
        'formatting-dropped',
        'info',
        'Formatting was taken out of the text; it is plain text.',
        label.span
      );
    if (t.unknownEntity)
      note(
        'unknown-entity',
        'info',
        `The entity code "${t.unknownEntity}" is not known; it was kept as text.`,
        label.span
      );
    if (t.truncated)
      note(
        'truncated',
        'warning',
        `The text was cut to ${LIMITS.textLength} characters.`,
        label.span
      );
    return t.text;
  };

  const startActivation = (id: string, start: number, at: Span): void => {
    const a: ActivationAcc = {
      id: `activation:${activationCount++}`,
      lifeline: id,
      start,
      span: at,
    };
    activations.push(a);
    const stack = open.get(id) ?? [];
    stack.push(a);
    open.set(id, stack);
  };
  const endActivation = (id: string, end: number, at: Span): void => {
    const a = open.get(id)?.pop();
    if (!a) {
      note(
        'unmatched-activation',
        'warning',
        `"${id}" has no activation open to end; skipped.`,
        at
      );
      return;
    }
    a.end = end;
  };

  const frames: Frame[] = [{ body: d.body, i: 0, section: {} }];
  for (;;) {
    const f = frames[frames.length - 1];
    if (!f) break;
    const st = f.body[f.i++];
    if (!st) {
      const frag = f.fragment;
      const next = (f.s ?? 0) + 1;
      if (frag && next < frag.stmt.sections.length) {
        frag.ats.push(messages.length);
        f.s = next;
        f.body = (frag.stmt.sections[next] as { body: SeqStatement[] }).body;
        f.i = 0;
        f.section = { parent: f.section.parent as Section };
        continue;
      }
      if (frag) frag.end = messages.length;
      frames.pop();
      continue;
    }
    switch (st.kind) {
      case 'participant': {
        explicit = true;
        const known = people.get(st.id);
        const p = person(st.id, st.idSpan);
        if (known?.declared)
          note(
            'duplicate-id',
            'info',
            `"${st.id}" is declared again; the later declaration updates it.`,
            st.span
          );
        p.declared = true;
        if (st.alias) p.label = st.alias;
        if (st.actor) p.actor = true;
        const type = st.props?.find(x => x.key === 'type')?.value;
        if (type === 'actor') p.actor = true;
        else if (type && type !== 'participant') p.type = type;
        const other = (st.props ?? []).filter(x => x.key !== 'type');
        if (other.length)
          note(
            'unsupported-feature',
            'info',
            `Not kept: ${other.map(x => x.key).join(', ')}.`,
            st.span
          );
        if (f.box !== undefined && p.group === undefined) p.group = f.box;
        if (st.create) {
          if (known && !known.declared)
            note(
              'unsupported-feature',
              'info',
              `"${st.id}" is used before it is created; it appears at its creation.`,
              st.span
            );
          pendingCreate.push(st.id);
        }
        break;
      }
      case 'message': {
        const from = person(st.from, st.fromSpan);
        const to = person(st.to, st.toSpan);
        const index = messages.length;
        messages.push({ stmt: st, section: f.section });
        lastIn.set(f.section, index);
        for (const id of pendingCreate.splice(0)) {
          const p = people.get(id) as Participant;
          p.createAt = index;
          if (id !== st.to && id !== st.from)
            note(
              'unsupported-feature',
              'info',
              `"${id}" is created here, but this message does not involve it.`,
              st.span
            );
        }
        for (const id of pendingDestroy.splice(0)) {
          const p = people.get(id) as Participant;
          p.destroyAt = index;
          // A bar still open on a destroyed lifeline ends with it.
          for (const a of open.get(id)?.splice(0) ?? []) a.end = index;
        }
        if (st.activation === '+') startActivation(to.id, index, st.span);
        else if (st.activation === '-') endActivation(from.id, index, st.span);
        break;
      }
      case 'activate':
        person(st.id, st.idSpan);
        // `A->>+B: m` is `A->>B: m` then `activate B`, and Mermaid draws
        // both alike: the bar starts at the message before the `activate`,
        // whose arrow lands on its top; at the first message when there is
        // none yet.
        startActivation(st.id, Math.max(0, messages.length - 1), st.span);
        break;
      case 'deactivate':
        person(st.id, st.idSpan);
        endActivation(st.id, messages.length - 1, st.span);
        break;
      case 'destroy': {
        person(st.id, st.idSpan);
        // Mermaid ends the lifeline at the next message, which destroys it;
        // any bar still open on it ends there too.
        pendingDestroy.push(st.id);
        break;
      }
      case 'note':
        for (const id of st.ids) person(id, st.span);
        notes.push({
          id: `note:${notes.length}`,
          stmt: st,
          section: f.section,
          at: messages.length,
          ...(lastIn.has(f.section)
            ? { prev: lastIn.get(f.section) as number }
            : {}),
          ...outerMessage(f.section),
        });
        break;
      case 'fragment': {
        const frag: FragmentAcc = {
          id: `fragment:${fragments.length}`,
          stmt: st,
          start: messages.length,
          ats: [],
        };
        fragments.push(frag);
        frames.push({
          body: (st.sections[0] as { body: SeqStatement[] }).body,
          i: 0,
          section: { parent: f.section },
          fragment: frag,
          s: 0,
          ...(f.box !== undefined ? { box: f.box } : {}),
        });
        break;
      }
      case 'box': {
        const id = `box:${boxes.length}`;
        const group: DiagramGroup = { id };
        let color = st.color ? cssColor(st.color) : null;
        let title = st.title ? text(st.title) : '';
        if (!st.color && title) {
          // `box Aqua Backend`: Mermaid reads a leading colour name.
          const first = title.split(/\s+/, 1)[0] as string;
          const named = /^[a-z]+$/i.test(first) ? cssColor(first) : null;
          if (named) {
            color = named;
            title = title.slice(first.length).trim();
          }
        } else if (st.color && !color)
          note(
            'invalid-value',
            'warning',
            `"${st.color}" is not a colour this reader knows.`,
            st.span
          );
        if (title) group.label = title;
        if (color) group.style = { fill: color };
        boxes.push(group);
        frames.push({ body: st.body, i: 0, section: f.section, box: id });
        break;
      }
      case 'autonumber':
        numbered ??= st.span;
        break;
      case 'title':
        note(
          'unsupported-feature',
          'info',
          `The title "${st.text.text.slice(0, 60)}" is not drawn.`,
          st.span
        );
        break;
      case 'link': {
        const p = person(st.id, st.span);
        if (!LINK_RE.test(st.url) || st.url.length > LIMITS.linkLength)
          note(
            'unsafe-link',
            'warning',
            `The link "${st.url.slice(0, 60)}" is not an http, https, mailto or relative link; it was left out.`,
            st.span
          );
        else if (p.link !== undefined)
          note(
            'unsupported-feature',
            'warning',
            `"${st.id}" already has a link; a participant keeps one, so "${st.label}" was left out.`,
            st.span
          );
        else {
          p.link = st.url;
          note(
            'unsupported-feature',
            'info',
            `The link's name "${st.label}" is not kept; the participant opens the link when clicked.`,
            st.span
          );
        }
        break;
      }
      case 'links': {
        const p = person(st.id, st.span);
        let entries: [string, unknown][] = [];
        try {
          const parsed: unknown = JSON.parse(st.raw);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed))
            entries = Object.entries(parsed);
        } catch {
          entries = [];
        }
        const first = entries.find(
          ([, v]) =>
            typeof v === 'string' &&
            LINK_RE.test(v) &&
            v.length <= LIMITS.linkLength
        );
        if (first && p.link === undefined) p.link = first[1] as string;
        note(
          entries.length ? 'unsupported-feature' : 'invalid-value',
          entries.length ? 'info' : 'warning',
          entries.length
            ? `A participant keeps one link; ${first ? `"${first[0]}" was kept, ` : ''}the menu is not.`
            : 'The links could not be read as JSON.',
          st.span
        );
        break;
      }
      case 'properties':
      case 'details':
        person(st.id, st.span);
        note(
          'unsupported-feature',
          'info',
          `"${st.kind}" is not kept.`,
          st.span
        );
        break;
      case 'accTitle':
      case 'accDescr':
        note(
          'unsupported-feature',
          'info',
          `"${st.kind}" text is not kept: the document has no place for it.`,
          st.span
        );
        break;
      case 'comment':
        break;
    }
  }

  const total = messages.length;

  // Blocks left open close at the end; the parser has already said so.
  for (const frag of fragments) frag.end ??= total;
  for (const a of activations) {
    if (a.end !== undefined) continue;
    a.end = total - 1;
    if (!streaming && a.end >= a.start)
      note(
        'unclosed-block',
        'info',
        `The activation of "${a.lifeline}" is never ended; it runs to the last message.`,
        a.span
      );
  }
  for (const id of pendingCreate)
    (people.get(id) as Participant).createAt = total;
  for (const id of pendingDestroy)
    (people.get(id) as Participant).destroyAt = total;
  if (numbered)
    note(
      'unsupported-feature',
      'info',
      'Message numbers ("autonumber") are not kept.',
      numbered
    );

  // Participants.
  const nodes: DiagramNode[] = [];
  for (const p of people.values()) {
    if (!p.declared && explicit)
      note(
        'undeclared-participant',
        'info',
        `"${p.id}" is not declared; it was created where it is first named.`,
        p.firstSpan
      );
    const n: DiagramNode = {
      id: fitId(p.id),
      label: p.label ? text(p.label) : p.id.slice(0, LIMITS.textLength),
      shape: 'lifeline',
    };
    // An actor is a lifeline with the `user` icon, which is drawn as a
    // stick figure above its name.
    if (p.actor) n.icon = 'user';
    if (p.type)
      note(
        'approximate-shape',
        'info',
        `The "${p.type}" participant type is drawn as a participant box.`,
        p.firstSpan
      );
    if (p.group !== undefined) n.group = p.group;
    if (p.createAt !== undefined) n.createAt = p.createAt;
    if (p.destroyAt !== undefined) n.destroyAt = p.destroyAt;
    if (p.link !== undefined) n.link = p.link;
    nodes.push(n);
  }

  // Fragments.
  for (const frag of fragments) {
    const st = frag.stmt;
    const node: DiagramNode = {
      id: frag.id,
      label: st.op === 'rect' ? '' : st.op,
      shape: 'fragment',
    };
    const end = frag.end as number;
    if (end > frag.start) node.messageRange = { from: frag.start, to: end - 1 };
    else if (!(streaming && !st.closed))
      note(
        'empty-block',
        'warning',
        `This "${st.op}" has no messages, so layout has nowhere to place it.`,
        (st.sections[0] as { span: Span }).span
      );
    const first = st.sections[0];
    if (first?.label && st.op !== 'rect') node.guard = text(first.label);
    const branches: FragmentBranch[] = st.sections.slice(1).map((sec, k) => ({
      at: frag.ats[k] as number,
      label: sec.label ? `${sec.keyword} ${text(sec.label)}` : sec.keyword,
    }));
    if (branches.length) node.branches = branches;
    if (st.op === 'rect') {
      const c = st.color ? cssColor(st.color) : null;
      if (c) node.style = { fill: c, strokeWidth: 0 };
      else if (st.color)
        note(
          'invalid-value',
          'warning',
          `"${st.color}" is not a colour this reader knows.`,
          first?.span ?? st.span
        );
      if (first?.label)
        note(
          'unsupported-feature',
          'info',
          `Text after the colour of a "rect" is not drawn.`,
          first.label.span
        );
    }
    nodes.push(node);
  }

  // Activation bars.
  for (const a of activations) {
    const end = a.end as number;
    if (end < a.start) {
      // In a stream, a bar opened just now gets its messages later.
      if (!(streaming && a.start === total))
        note(
          'empty-block',
          'warning',
          `The activation of "${a.lifeline}" covers no message; it was left out.`,
          a.span
        );
      continue;
    }
    nodes.push({
      id: a.id,
      label: '',
      shape: 'rect',
      lifeline: fitId(a.lifeline),
      messageRange: { from: a.start, to: end },
    });
  }

  // Notes: a row of their own before message `at`, sharing the fragments
  // of a message in their own section (`from`), the nearest one there is.
  for (const n of notes) {
    const st = n.stmt;
    const next = messages[n.at];
    let range: { from: number; to: number };
    if (n.prev === n.at - 1 && n.prev !== undefined)
      range = { from: n.prev, to: n.at };
    else if (next ? next.section === n.section : !n.section.parent)
      range = { from: n.at, to: n.at };
    else if (n.prev !== undefined) range = { from: n.prev, to: n.at };
    else {
      // No message in the note's own section comes before it, and the next
      // message is in another: it is alone in a section, or first in one
      // that opens with a fragment. It joins the nearest section around it
      // that has a message before it, so that it is never put inside a
      // fragment it was not in; failing that, the next message's.
      range =
        n.outer !== undefined
          ? { from: n.outer, to: n.at }
          : { from: n.at, to: n.at };
      if (!(streaming && !next))
        note(
          'approximate-position',
          'info',
          'This note has no message of its own fragment section beside it; it is placed in the nearest section around it that has one.',
          st.span
        );
    }
    if (total === 0) range = { from: 0, to: 0 };
    const node: DiagramNode = {
      id: n.id,
      label: text(st.text),
      shape: 'note',
      lifeline: fitId(st.ids[0] as string),
    };
    const other = st.ids[1];
    if (other !== undefined && other !== st.ids[0])
      node.lifelineTo = fitId(other);
    if (st.placement !== 'over') node.noteSide = st.placement;
    node.messageRange = range;
    nodes.push(node);
  }

  const edges: DiagramEdge[] = messages.map(({ stmt }, i) => {
    const label = text(stmt.text);
    return {
      id: `message:${i}`,
      from: fitId(stmt.from),
      to: fitId(stmt.to),
      ...(label ? { label } : {}),
      variant: 'message',
      ...messageEnds(stmt),
    };
  });

  return {
    version: 1,
    kind: 'sequence',
    nodes,
    edges,
    ...(boxes.length ? { groups: boxes } : {}),
  };
}
