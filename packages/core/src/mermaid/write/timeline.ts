/**
 * A timeline document as a Mermaid timeline, the reverse of how the import
 * reads one: the title, then the periods the board holds before any
 * section, then each section with its periods in order. On the board, a
 * group that holds groups is a section and the groups it holds are its
 * periods; any other group is a period, and the nodes it holds, at any
 * depth, are its events in the order they are seated. A group that holds
 * nodes of its own is a period whatever else it holds. A node on the
 * board with no period round it is a period with no events. A
 * board that stacks down is written `timeline TD`. A document whose nodes
 * and groups carry no colour is written with `disableMulticolor`, which is
 * how the import reads one back.
 */
import { isStack } from '../../model/stack';
import type { DiagramDoc, DiagramGroup, DiagramNode } from '../../model/types';
import {
  droppedFields,
  groupFields,
  Lines,
  type Notes,
  nodeFields,
} from './common';
import {
  BOARD_GAP,
  BOARD_ID,
  EVENT_WIDTH,
  lineText,
  nodesIn,
  type Part,
  readBoard,
} from './outline';

/** A label as timeline text. */
const text = (label: string, first: boolean): string => lineText(label, first);

/** A style that holds a palette colour and nothing else, or the header
 *  and rail the reader gives. */
function plainStyle(
  style: object | undefined,
  allowed: readonly string[]
): boolean {
  if (!style) return true;
  return Object.entries(style).every(
    ([k, v]) =>
      allowed.includes(k) &&
      (k !== 'color' || (typeof v === 'string' && !v.startsWith('#')))
  );
}

export function writeTimeline(doc: DiagramDoc, notes: Notes): string {
  if (doc.layout !== undefined) notes.dropped('The layout name');
  if (doc.background !== undefined) notes.dropped('The background colour');
  if (doc.meta !== undefined) notes.dropped('Host data (meta)');
  if (doc.direction !== undefined)
    notes.droppedShown(`The direction ${doc.direction}`);

  const { title, wrappers, parts } = readBoard(doc, notes, 'a timeline');
  const board = wrappers[wrappers.length - 1];
  const td = board !== undefined && isStack(board) && !board.layout?.axis;
  for (const w of wrappers) {
    groupFields(w, notes, ['layout', 'frame', 'group', 'style']);
    if (w.label !== undefined) notes.dropped('A board title', w.id);
  }
  if (board) {
    if (board.id !== BOARD_ID) notes.renumbered('boards', board.id, BOARD_ID);
    if ((board.layout?.gap ?? 16) !== BOARD_GAP)
      notes.dropped('A space between periods', board.id);
  }

  let coloured = false;
  const node = (n: DiagramNode, what: string): void => {
    nodeFields(n, notes, ['label', 'shape', 'style', 'icon', 'group', 'w']);
    droppedFields(n, [['icon', 'A timeline icon']], notes);
    if (n.w !== undefined && n.w !== EVENT_WIDTH) notes.dropped('A size', n.id);
    for (const k of ['link', 'compartments', 'stereotype'] as const)
      if (n[k] !== undefined)
        notes.dropped(`A timeline ${what}'s "${k}"`, n.id);
    if (n.shape !== undefined && n.shape !== 'round')
      notes.approx(`A timeline draws each ${what} its own way`, n.id);
    if (!plainStyle(n.style, ['color'])) notes.dropped('A node style', n.id);
    if (n.style?.color !== undefined) coloured = true;
  };
  const frame = (g: DiagramGroup, what: string): void => {
    groupFields(g, notes, ['layout', 'group']);
    if (!plainStyle(g.style, ['color', 'header', 'rail']))
      notes.dropped(`A ${what} style`, g.id);
    if (g.style?.color !== undefined) coloured = true;
    if (g.layout?.gap !== undefined)
      notes.dropped(`A space inside a ${what}`, g.id);
  };

  // The front matter goes first and hangs on the colours, so the body is
  // written apart and joined last.
  const body = new Lines();
  body.indent(1);
  if (title) body.line(`title ${text(title.text, false)}`);

  /** Counts for the ids the import would give. */
  let sections = 0;
  let periods = 0;
  let events = 0;
  const expect = (id: string, as: string, what: string): void => {
    if (id !== as) notes.renumbered(what, id, as);
  };

  /** A period: a group with its events, or a node standing for one. */
  const period = (p: Part): void => {
    if ('node' in p) {
      node(p.node, 'period');
      expect(p.node.id, `period:${periods++}`, 'timeline periods');
      body.line(text(p.node.label ?? '', true));
      return;
    }
    frame(p.group, 'period');
    expect(p.group.id, `period:${periods++}`, 'timeline periods');
    const below: DiagramNode[] = [];
    for (const q of p.parts) {
      if (!('node' in q)) notes.dropped('A group inside a period', q.group.id);
      below.push(...nodesIn(q));
    }
    for (const e of below) {
      node(e, 'event');
      expect(e.id, `event:${events++}`, 'timeline events');
    }
    body.line(
      [
        text(p.group.label ?? '', true),
        ...below.map(e => text(e.label ?? '', false)),
      ].join(' : ')
    );
  };
  // A section holds periods and no node of its own; a period may hold a
  // group, whose nodes are its events too.
  const isSection = (p: Part): boolean =>
    'group' in p &&
    p.parts.some(q => 'group' in q) &&
    p.parts.every(q => 'group' in q);

  let open = false;
  for (const p of parts) {
    if ('group' in p && isSection(p)) {
      const g = p.group;
      frame(g, 'section');
      const label = (g.label ?? '').trim();
      if (label === '')
        notes.approx('A section with no text is written as "-"', g.id);
      expect(g.id, `section:${sections++}`, 'timeline sections');
      body.line(`section ${label === '' ? '-' : text(label, false)}`);
      open = true;
      body.indent(1);
      for (const q of p.parts) period(q);
      body.indent(-1);
    } else {
      if (open)
        notes.approx(
          'A period outside a section after a section is written inside it',
          'node' in p ? p.node.id : p.group.id
        );
      period(p);
    }
  }

  const out = new Lines();
  if (doc.nodes.length > 0 && !coloured) {
    out.line('---');
    out.line('config:');
    out.line('  timeline:');
    out.line('    disableMulticolor: true');
    out.line('---');
  }
  out.line(td && parts.length > 0 ? 'timeline TD' : 'timeline');
  const rest = body.text();
  return rest === '\n' ? out.text() : out.text() + rest;
}
