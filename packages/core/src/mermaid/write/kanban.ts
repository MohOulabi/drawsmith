/**
 * A document as a Mermaid kanban board, the reverse of how the import reads
 * one: each top-level group is a column, written with the document's first
 * member of it as its header and the others as its cards in the order the
 * hidden lines chain them (else the order of the nodes). A node with no
 * group is a column of its own. A card's label gives its text, then its
 * ticket on a second line and `@name` on a last one; its colour, when it is
 * one of the four priority colours, gives its priority; a link that every
 * ticket shares the shape of is written as `ticketBaseUrl` in the front
 * matter. What a board has no place for is reported and left out.
 */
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

/** How wide every header and card is. */
const CARD_WIDTH = 240;

/** The card colour for each priority, as the palette names it. */
const PRIORITIES: Record<string, PaletteKey> = {
  'very high': 'rose',
  high: 'amber',
  low: 'sky',
  'very low': 'slate',
};

/** The id of the frame of the column at `index`. */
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
  if (doc.layout !== undefined && doc.layout !== 'tree')
    notes.dropped('The layout name');
  if (doc.background !== undefined) notes.dropped('The background colour');
  if (doc.oneSided === true) notes.dropped('Branches on one side');
  if (doc.meta !== undefined) notes.dropped('Host data (meta)');
  if (doc.direction !== undefined) notes.dropped('A board direction');
  const byId = new Map(doc.nodes.map(n => [n.id, n]));
  const groups = new Map((doc.groups ?? []).map(g => [g.id, g]));

  // Each node's column: the outermost group it is in.
  const top = (g: string | undefined): DiagramGroup | undefined => {
    let at = g === undefined ? undefined : groups.get(g);
    for (let i = 0; at?.group !== undefined && i < groups.size; i++) {
      const up = groups.get(at.group);
      if (!up) break;
      at = up;
    }
    return at;
  };
  const columns: { group?: DiagramGroup; members: DiagramNode[] }[] = [];
  const byGroup = new Map<string, (typeof columns)[number]>();
  for (const g of doc.groups ?? []) {
    groupFields(g, notes, ['name']);
    if (g.style !== undefined) notes.dropped('A column frame style', g.id);
    if (g.group !== undefined) notes.dropped('A group inside a group', g.id);
    else {
      const c = { group: g, members: [] as DiagramNode[] };
      byGroup.set(g.id, c);
      columns.push(c);
    }
  }
  const strays: DiagramNode[] = [];
  for (const n of doc.nodes) {
    const g = top(n.group);
    const c = g && byGroup.get(g.id);
    if (c) c.members.push(n);
    else strays.push(n);
  }
  for (const n of strays) {
    notes.approx('A node in no group is written as a column of its own', n.id);
    columns.push({ members: [n] });
  }

  // The chain lines order a column's members; any other line is lost.
  const next = new Map<string, string>();
  const chained = new Set<string>();
  for (const e of doc.edges) {
    edgeFields(e, notes);
    const a = byId.get(e.from);
    const b = byId.get(e.to);
    const sameColumn =
      a &&
      b &&
      top(a.group)?.id !== undefined &&
      top(a.group)?.id === top(b.group)?.id;
    if (
      e.hidden === true &&
      sameColumn &&
      !next.has(e.from) &&
      !chained.has(e.to)
    ) {
      next.set(e.from, e.to);
      chained.add(e.to);
    } else
      notes.dropped('A line (a board has none but its column order)', e.id);
    if (e.hidden !== true && e.label !== undefined)
      notes.dropped('A line label', e.id);
  }

  // Cards with a ticket, to know whether the links can be one base.
  let base: string | undefined;
  let baseOk = true;
  let ticketed = 0;
  let anyLink = 0;
  let index = 0;
  let columnNo = 0;
  let link = 0;
  const body = new Lines();
  body.indent(1);

  const idText = (n: DiagramNode): string => {
    if (VALID_ID.test(n.id)) return n.id;
    if (n.id !== `node:${index}`)
      notes.renumbered('nodes without a Mermaid id', n.id, `node:${index}`);
    return '';
  };

  for (const col of columns) {
    // Order the members along their chain.
    const members = col.members;
    const seen = new Set<string>();
    const ordered: DiagramNode[] = [];
    const first = members.find(m => !chained.has(m.id));
    for (
      let m = first;
      m && !seen.has(m.id);
      m = byId.get(next.get(m.id) ?? '')
    ) {
      seen.add(m.id);
      ordered.push(m);
    }
    for (const m of members) if (!seen.has(m.id)) ordered.push(m);

    const header = ordered[0];
    const g = col.group;
    if (g && g.id !== columnId(columnNo))
      notes.renumbered('columns', g.id, columnId(columnNo));
    columnNo++;
    if (header) {
      nodeFields(header, notes, ['label', 'shape', 'style', 'group', 'w']);
      if (header.w !== undefined && header.w !== CARD_WIDTH)
        notes.dropped('A size', header.id);
      for (const k of ['link', 'icon', 'compartments', 'stereotype'] as const)
        if (header[k] !== undefined)
          notes.dropped(`A column header's "${k}"`, header.id);
      if (
        header.style !== undefined &&
        !Object.keys(header.style).every(k => k === 'fontWeight')
      )
        notes.dropped('A column header style', header.id);
      const label = header.label ?? '';
      if (g?.name !== undefined && g.name !== label)
        notes.dropped('A column name that differs from its header', g.id);
      body.line(`${idText(header)}[${text(label)}]`);
      index++;
    } else {
      const name = g?.name ?? g?.label ?? '';
      if (g?.label !== undefined && g.label !== g.name)
        notes.approx(
          'A column frame title is written as the column header',
          g.id
        );
      body.line(`[${text(name)}]`);
      index++;
    }

    body.indent(1);
    for (const card of ordered.slice(1)) {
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
      if (card.shape !== undefined)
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
      const edge = doc.edges.find(e => e.to === card.id && e.hidden === true);
      if (edge && edge.id !== `link:${link}`)
        notes.renumbered('lines between cards', edge.id, `link:${link}`);
      link++;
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
