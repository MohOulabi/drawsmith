/* The vertical half of a sequence diagram: one row per message, in time
   order, and what comes between rows.

   Layout walks down the diagram keeping track of the fragments it is in,
   and in which section of each. Before message i come the notes whose row
   is there, in `nodes` order, then the message itself. To reach each of
   them the walk leaves the fragments the next thing is not in (bottom
   edge, inner first), draws the rule of every section it moves into
   (including sections with no messages, which get their rule's band as a
   row of their own), and enters the fragments the next thing is in (top
   edge with room for the tab and guard, outer first). After the last
   message the walk places the notes that come after it and leaves every
   fragment. Every part has a band of its own, so no label, note, tab or
   rule is ever on another. */

import {
  BARE_ROW,
  FRAG_GAP,
  FRAG_MIN_H,
  FRAG_PAD_BOTTOM,
  LABEL_GAP,
  LOOP_H,
  NOTE_GAP,
  ROW_GAP,
  SECTION_GAP,
  SECTION_H,
  TAB_GAP,
  TAB_H,
} from './metrics';
import { messageRoom, type SequenceModel } from './model';

/** Where the rows and the parts between them are. */
export interface Rows {
  /** The line of each message, by index. */
  y: number[];
  /** The bottom of each message's row: its line, or its loop. */
  bottom: number[];
  /** Each fragment's top and bottom edge, by its place in `fragments`. */
  fragTop: number[];
  fragBottom: number[];
  /** Each fragment's section rules, one per branch. */
  sections: number[][];
  /** Each note's top edge, by its place in `notes`. */
  noteTop: number[];
  /** The lowest point of anything placed. */
  end: number;
}

/** Being inside a fragment, in one of its sections. */
interface Scope {
  frag: number;
  section: number;
}

type Step =
  | { kind: 'open' | 'close'; frag: number }
  | { kind: 'rule'; frag: number; branch: number }
  | { kind: 'note'; note: number };

/** Which section of fragment `frag` message `i` is in: one past the last
 *  branch that starts at or before it. */
export function sectionOf(m: SequenceModel, frag: number, i: number): number {
  let k = 0;
  (m.fragments[frag]?.node.branches ?? []).forEach((b, j) => {
    if (Math.floor(b.at) <= i) k = j + 1;
  });
  return k;
}

/** The fragments message `i` is in, outer first, with its section in each.
 *  At the number of messages: the fragments whose range starts after the
 *  last message, which have nowhere else to go. */
function scopesOf(m: SequenceModel, i: number): Scope[] {
  const count = m.messages.length;
  const out: Scope[] = [];
  m.fragments.forEach((f, frag) => {
    const inside =
      i < count ? f.span.from <= i && i <= f.span.to : f.span.from >= count;
    if (inside)
      out.push({ frag, section: i < count ? sectionOf(m, frag, i) : 0 });
  });
  return out;
}

/** The steps that lead from `stack` into `target`; `stack` is updated. */
function walkTo(
  m: SequenceModel,
  stack: Scope[],
  target: Scope[],
  left: Set<number>
): Step[] {
  const steps: Step[] = [];
  const branches = (frag: number) =>
    m.fragments[frag]?.node.branches?.length ?? 0;
  const rulesUpTo = (s: Scope, section: number) => {
    while (s.section < section) {
      steps.push({ kind: 'rule', frag: s.frag, branch: s.section });
      s.section++;
    }
  };
  /* A fragment left once is not entered again. */
  const want = target.filter(t => !left.has(t.frag));
  let k = 0;
  while (
    k < stack.length &&
    k < want.length &&
    (stack[k] as Scope).frag === (want[k] as Scope).frag &&
    (stack[k] as Scope).section === (want[k] as Scope).section
  )
    k++;
  const same =
    k < stack.length &&
    k < want.length &&
    (stack[k] as Scope).frag === (want[k] as Scope).frag;
  const keep = same ? k + 1 : k;
  while (stack.length > keep) {
    const s = stack.pop() as Scope;
    /* Sections after the last message are empty ones: their rules come
       before the bottom edge. */
    rulesUpTo(s, branches(s.frag));
    steps.push({ kind: 'close', frag: s.frag });
    left.add(s.frag);
  }
  if (same) rulesUpTo(stack[k] as Scope, (want[k] as Scope).section);
  for (let j = keep; j < want.length; j++) {
    const t = want[j] as Scope;
    const s = { frag: t.frag, section: 0 };
    steps.push({ kind: 'open', frag: t.frag });
    rulesUpTo(s, t.section);
    stack.push(s);
  }
  return steps;
}

/** How many of `steps` lead up to the last bottom edge among them: what
 *  belongs to the fragments that end before the message, a note written
 *  as the last thing inside one of them included, which stays with them
 *  when the message is given room. */
function closing(steps: Step[]): number {
  let n = 0;
  steps.forEach((step, k) => {
    if (step.kind === 'close') n = k + 1;
  });
  return n;
}

/** The gap above a step and its height. */
function extent(m: SequenceModel, step: Step): [number, number] {
  if (step.kind === 'close') return [FRAG_PAD_BOTTOM, 0];
  if (step.kind === 'rule') {
    const id = m.fragments[step.frag]?.node.id ?? '';
    const label = m.measured.get(id)?.sections?.[step.branch];
    /* The label is drawn just under the rule. */
    return [SECTION_GAP, Math.max(SECTION_H, label ? label.h + 2 : 0)];
  }
  if (step.kind === 'open') {
    const node = m.fragments[step.frag]?.node;
    /* A fragment with no operator is a highlighted band: no tab. */
    if (!node?.label) return [FRAG_GAP, TAB_GAP];
    const guard = m.measured.get(node.id)?.guard?.h ?? 0;
    return [FRAG_GAP, Math.max(TAB_H, guard) + TAB_GAP];
  }
  if (step.kind !== 'note') return [FRAG_GAP, 0];
  const id = m.notes[step.note]?.node.id ?? '';
  return [NOTE_GAP, m.p.nodeSize.get(id)?.h ?? 0];
}

/** From the bottom of what comes before a message to its line. */
function lead(m: SequenceModel, i: number): number {
  const msg = m.messages[i];
  if (!msg?.drawn) return 0;
  let d = msg.label ? ROW_GAP + msg.label.h + LABEL_GAP : BARE_ROW;
  for (const id of [msg.edge.from, msg.edge.to]) {
    const node = m.lifelines[m.column.get(id) ?? -1];
    if (node?.createAt === i) {
      /* The created lifeline's header is centred on the line. */
      const h = m.p.nodeSize.get(id)?.h ?? 0;
      d = Math.max(d, ROW_GAP + h / 2);
    }
  }
  return d;
}

/** The bottom of message `i`'s row, given its line. */
function rowBottom(m: SequenceModel, i: number, y: number): number {
  const msg = m.messages[i];
  if (!msg?.drawn) return y;
  let b = msg.self ? y + LOOP_H : y;
  for (const id of [msg.edge.from, msg.edge.to]) {
    const node = m.lifelines[m.column.get(id) ?? -1];
    if (node?.createAt === i)
      b = Math.max(b, y + (m.p.nodeSize.get(id)?.h ?? 0) / 2);
  }
  return b;
}

/**
 * Places the rows. With `given`, each message's line is at the position
 * given for it (an author's `y`), and what comes before a message is
 * stacked upwards from it; without, rows are stacked downwards from
 * `top`, the bottom of the header row, each message moved down by the
 * room a person gave it (`messageRoom`), and everything after it with it.
 */
export function placeRows(
  m: SequenceModel,
  top: number,
  given?: number[]
): Rows {
  const count = m.messages.length;
  const rows: Rows = {
    y: [],
    bottom: [],
    fragTop: m.fragments.map(() => top),
    fragBottom: m.fragments.map(() => top),
    sections: m.fragments.map(f => (f.node.branches ?? []).map(() => top)),
    noteTop: m.notes.map(() => top),
    end: top,
  };
  const stack: Scope[] = [];
  const left = new Set<number>();
  const place = (steps: Step[], from: number): number => {
    let at = from;
    for (const step of steps) {
      const [gap, h] = extent(m, step);
      if (step.kind === 'close') {
        at = Math.max(
          at + gap,
          (rows.fragTop[step.frag] as number) + FRAG_MIN_H
        );
        rows.fragBottom[step.frag] = at;
      } else {
        at += gap;
        if (step.kind === 'rule')
          (rows.sections[step.frag] as number[])[step.branch] = at;
        else if (step.kind === 'open') rows.fragTop[step.frag] = at;
        else if (step.kind === 'note') rows.noteTop[step.note] = at;
        at += h;
      }
      rows.end = Math.max(rows.end, at);
    }
    return at;
  };
  const height = (steps: Step[]): number => {
    let total = 0;
    for (const step of steps) {
      const [gap, h] = extent(m, step);
      total += gap + h;
    }
    return total;
  };

  let cursor = top;
  for (let i = 0; i <= count; i++) {
    const steps: Step[] = [];
    m.notes.forEach((n, note) => {
      if (n.slot !== i) return;
      steps.push(...walkTo(m, stack, scopesOf(m, n.anchor), left));
      steps.push({ kind: 'note', note });
    });
    steps.push(...walkTo(m, stack, scopesOf(m, i), left));
    if (i === count) {
      steps.push(...walkTo(m, stack, [], left));
      cursor = place(steps, cursor);
      break;
    }
    let y: number;
    if (given) {
      y = given[i] as number;
      place(steps, y - lead(m, i) - height(steps));
    } else {
      /* A person's room above the message goes below the fragments that
         end before it and above what opens before it, so a fragment's
         bottom stays on its last message and its top on its first. Less
         than none pulls only the line up, never above what comes before
         it. */
      const room = messageRoom(m, i);
      const split = closing(steps);
      const at = place(
        steps.slice(split),
        place(steps.slice(0, split), cursor) + Math.max(0, room)
      );
      y = at + Math.max(0, lead(m, i) + Math.min(0, room));
    }
    const bottom = rowBottom(m, i, y);
    rows.y.push(y);
    rows.bottom.push(bottom);
    rows.end = Math.max(rows.end, bottom);
    cursor = given ? bottom : Math.max(cursor, bottom);
  }
  return rows;
}
