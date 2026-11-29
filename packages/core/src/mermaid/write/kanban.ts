/**
 * A document as a Mermaid kanban board, the reverse of how the import reads
 * one. A board is a top-level group that stacks across, and each group it
 * holds is a column, in `groups` order; any other top-level group is a
 * column too. A column's title is its name, and the nodes in it, at any
 * depth, are its cards in `nodes` order. A node in no column is a column
 * of its own. A card's label gives its text, then its ticket on a second
 * line and `@name` on a last one; its colour, when it is one of the four
 * priority colours, gives its priority; a link that every ticket shares
 * the shape of is written as `ticketBaseUrl` in the front matter. What a
 * board has no place for is reported and left out.
 */
import { isStack } from '../../model/stack';
import type {
  DiagramDoc,
  DiagramGroup,
  DiagramNode,
  PaletteKey,
} from '../../model/types';
import {
  edgeFields,
  escapeText,
  groupFields,
  Lines,
  type Notes,
  nodeFields,
} from './common';

/* What the reader (`mermaid/kanban.ts`) is built on, kept here as well so
   that the writer shares no module with it; the round trip tests hold the
   two equal. */

/** How wide every card is. */
const CARD_WIDTH = 240;

/** The id of the group that holds a board's columns. */
const BOARD_ID = 'board';

/** Space between one column of a board and the next. */
const BOARD_GAP = 32;

/** The card colour for each priority, as the palette names it. */
const PRIORITIES: Record<string, PaletteKey> = {
  'very high': 'rose',
  high: 'amber',
  low: 'sky',
  'very low': 'slate',
};

/** The id of the frame of the column at `index` that has no id of its
 *  own. */
const columnId = (index: number): string => `column:${index}`;

/** Priority words by palette key. */
const PRIORITY_OF: Record<string, string> = Object.fromEntries(
  Object.entries(PRIORITIES).map(([word, key]) => [
    key,
    word.replace(/\b\w/g, c => c.toUpperCase()),
  ])
);

/** An id Mermaid can read before the brackets. */
const VALID_ID = /^[^\s()[\]{}"'`:@,]+$/;

/** A label as card text: bare when it holds nothing that reads as markup,
 *  quoted and escaped otherwise. */
function text(label: string): string {
  const simple =
    /^[^\s"@[\](){}][^"@[\](){}\n]*$/.test(label) && !/\s$/.test(label);
  return simple ? label : `"${escapeText(label)}"`;
}

/** A metadata value: bare when plain, else quoted with the quote that
 *  fits. */
function value(v: string, notes: Notes, id: string): string {
  if (/^[\p{L}\p{N}_.-]+$/u.test(v)) return v;
  if (!v.includes("'")) return `'${v}'`;
  if (!v.includes('"')) return `"${v}"`;
  notes.approx(
    'A double quote in a ticket or name is written as a single one',
    id
  );
  return `'${v.replace(/"/g, "'")}'`;
}

/** The text, ticket and assignee a card's label holds. */
function parts(label: string): {
  text: string;
  ticket?: string;
  assigned?: string;
} {
  const lines = label.split('\n');
  let assigned: string | undefined;
  if (lines.length > 1 && (lines[lines.length - 1] as string).startsWith('@'))
    assigned = (lines.pop() as string).slice(1);
  if (lines.length === 2)
    return {
      text: lines[0] as string,
      ticket: lines[1] as string,
      ...(assigned !== undefined ? { assigned } : {}),
    };
  return {
    text: lines.join('\n'),
    ...(assigned !== undefined ? { assigned } : {}),
  };
}

export function writeKanban(doc: DiagramDoc, notes: Notes): string {
  if (doc.layout !== undefined) notes.dropped('The layout name');
  if (doc.background !== undefined) notes.dropped('The background colour');
  if (doc.oneSided === true) notes.dropped('Branches on one side');
  if (doc.meta !== undefined) notes.dropped('Host data (meta)');
  // Mermaid's kanban has no direction and its reader reads every board
  // left to right; a board's own direction only says which side it is
  // read from, so writing one as a kanban board loses nothing of it.
  if (doc.direction !== undefined) notes.droppedShown('A board direction');
  const groups = new Map((doc.groups ?? []).map(g => [g.id, g]));
  const isBoard = (g: DiagramGroup): boolean =>
    (g.group === undefined || !groups.has(g.group)) &&
    isStack(g) &&
    g.layout?.axis === 'across';

  // The columns: the groups a board holds, and every other top-level group.
  const columns: { group?: DiagramGroup; members: DiagramNode[] }[] = [];
  const byGroup = new Map<string, (typeof columns)[number]>();
  for (const g of doc.groups ?? []) {
    const parent = g.group === undefined ? undefined : groups.get(g.group);
    if (isBoard(g)) {
      groupFields(g, notes, ['layout', 'frame']);
      if (g.frame !== false) notes.dropped('A frame round the board', g.id);
      if (g.label !== undefined) notes.dropped('A board title', g.id);
      if (g.style !== undefined) notes.dropped('A board style', g.id);
      if ((g.layout?.gap ?? 16) !== BOARD_GAP)
        notes.dropped('A space between columns', g.id);
      if (g.id !== BOARD_ID) notes.renumbered('boards', g.id, BOARD_ID);
      continue;
    }
    if (parent && !isBoard(parent)) {
      notes.dropped('A group inside a column', g.id);
      continue;
    }
    groupFields(g, notes, [
      'name',
      'group',
      ...(isStack(g) ? (['layout'] as const) : []),
    ]);
    if (g.style !== undefined) notes.dropped('A column frame style', g.id);
    const stack = isStack(g) ? g.layout : undefined;
    if (stack?.axis === 'across')
      notes.dropped('A column of cards side by side', g.id);
    if (stack?.gap !== undefined && stack.gap !== 16)
      notes.dropped('A space between cards', g.id);
    const c = { group: g, members: [] as DiagramNode[] };
    byGroup.set(g.id, c);
    columns.push(c);
  }

  // Each node's column: the nearest group round it that is one.
  const columnOf = (n: DiagramNode): (typeof columns)[number] | undefined => {
    let at = n.group;
    for (let i = 0; at !== undefined && i <= groups.size; i++) {
      const c = byGroup.get(at);
      if (c) return c;
      at = groups.get(at)?.group;
    }
    return undefined;
  };
  const strays: DiagramNode[] = [];
  for (const n of doc.nodes) {
    const c = columnOf(n);
    if (c) c.members.push(n);
    else strays.push(n);
  }
  for (const n of strays) {
    notes.approx('A node in no group is written as a column of its own', n.id);
    columns.push({ members: [n] });
  }

  for (const e of doc.edges) {
    edgeFields(e, notes);
    notes.dropped('A line (a board has none)', e.id);
    if (e.label !== undefined) notes.dropped('A line label', e.id);
  }

  // Cards with a ticket, to know whether the links can be one base.
  let base: string | undefined;
  let baseOk = true;
  let ticketed = 0;
  let anyLink = 0;
  let index = 0;
  let columnNo = 0;
  const body = new Lines();
  body.indent(1);

  const idText = (n: DiagramNode): string => {
    if (VALID_ID.test(n.id)) return n.id;
    if (n.id !== `node:${index}`)
      notes.renumbered('nodes without a Mermaid id', n.id, `node:${index}`);
    return '';
  };

  for (const col of columns) {
    const g = col.group;
    const stray = g ? undefined : col.members[0];
    if (stray) {
      // A node in no column stands for a column of its own.
      nodeFields(stray, notes, ['label', 'w']);
      if (stray.w !== undefined && stray.w !== CARD_WIDTH)
        notes.dropped('A size', stray.id);
      for (const k of [
        'link',
        'icon',
        'compartments',
        'stereotype',
        'style',
        'shape',
      ] as const)
        if (stray[k] !== undefined)
          notes.dropped(`A column header's "${k}"`, stray.id);
    }
    const id = g?.id ?? stray?.id ?? '';
    const own = VALID_ID.test(id) && id !== BOARD_ID;
    if (!own && id !== columnId(columnNo))
      notes.renumbered('columns', id, columnId(columnNo));
    const name = g ? (g.label ?? g.name ?? '') : (stray?.label ?? '');
    if (g?.label !== undefined && g.name !== undefined && g.name !== g.label)
      notes.dropped('A column name that differs from its title', g.id);
    body.line(`${own ? id : ''}[${text(name)}]`);
    columnNo++;
    index++;

    body.indent(1);
    for (const card of g ? col.members : []) {
      nodeFields(card, notes, [
        'label',
        'shape',
        'style',
        'group',
        'link',
        'w',
      ]);
      if (card.w !== undefined && card.w !== CARD_WIDTH)
        notes.dropped('A size', card.id);
      for (const k of ['icon', 'compartments', 'stereotype'] as const)
        if (card[k] !== undefined) notes.dropped(`A card's "${k}"`, card.id);
      // A card is a box, so a node added as one keeps nothing back.
      if (card.shape !== undefined && card.shape !== 'rect')
        notes.dropped('A card shape (every card is a box)', card.id);
      let priority: string | undefined;
      const s = card.style;
      if (s) {
        if (!Object.keys(s).every(k => k === 'color' || k === 'align'))
          notes.dropped('A card style other than its priority colour', card.id);
        if (s.color !== undefined) {
          priority = PRIORITY_OF[s.color];
          if (!priority)
            notes.dropped(
              'A card colour other than the four priority colours',
              card.id
            );
        }
      }
      const p = parts(card.label ?? '');
      if (card.link !== undefined) anyLink++;
      if (p.ticket !== undefined) {
        ticketed++;
        const mark = encodeURIComponent(p.ticket);
        if (card.link?.includes(mark)) {
          const b = card.link.split(mark).join('#TICKET#');
          if (base === undefined) base = b;
          else if (base !== b) baseOk = false;
        } else if (card.link !== undefined) baseOk = false;
      } else if (card.link !== undefined) baseOk = false;

      const meta: string[] = [];
      if (p.ticket !== undefined)
        meta.push(`ticket: ${value(p.ticket, notes, card.id)}`);
      if (p.assigned !== undefined)
        meta.push(`assigned: ${value(p.assigned, notes, card.id)}`);
      if (priority) meta.push(`priority: '${priority}'`);
      const id = idText(card);
      body.line(
        `${id}[${text(p.text)}]${meta.length ? `@{ ${meta.join(', ')} }` : ''}`
      );
      index++;
    }
    body.indent(-1);
  }

  const shared = base !== undefined && baseOk && anyLink === ticketed;
  if (anyLink > 0 && !shared)
    notes.dropped('A card link that is not one base with each ticket');

  const out = new Lines();
  if (shared) {
    out.line('---');
    out.line('config:');
    out.line('  kanban:');
    out.line(`    ticketBaseUrl: '${(base as string).replace(/'/g, '%27')}'`);
    out.line('---');
  }
  out.line('kanban');
  const lines = body.text().replace(/\n$/, '');
  return `${out.text()}${lines}${lines ? '\n' : ''}`;
}
