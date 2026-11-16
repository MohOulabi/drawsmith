/**
 * A parsed kanban board to a document.
 *
 * The document is laid out as a tree, which draws each column as a stack.
 * A column is a frame with no title that holds its header node and its
 * cards; the header is the root of the column and each card hangs under
 * the one before it on a hidden line, so every column is one chain and the
 * chains stand side by side, their headers in one row. Every header and
 * card is `CARD_WIDTH` wide, so the columns are one width.
 *
 * Ids: a node keeps the id written before its brackets, else (and when an
 * earlier node already has it, which Mermaid allows) it is `node:<n>`,
 * where n counts every column and card from 0 in source order. A column's
 * frame is `column:<n>`, n counting columns from 0, and the line into a
 * node is `link:<n>`, n counting the chain lines from 0. No Mermaid id
 * holds a `:` unwrapped, so these never collide with one.
 *
 * A card's `priority` is its colour (the palette key of PRIORITIES), its
 * `ticket` a second line of its label and its `assigned` a last line
 * written `@name`; `label` replaces its text. The ticket is the card's
 * link when the front matter gives `ticketBaseUrl`.
 */
import type { KanbanDiagram, KanbanItem } from '../mermaid-parser/kanban';
import type { Prop, Span } from '../mermaid-parser/types';
import { LIMITS } from '../model/constants';
import type {
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  PaletteKey,
} from '../model/types';
import { LINK_RE } from '../schema/patterns';
import { accNote, idMaker, plain, sayer } from './common';
import { linkId } from './ids';
import { CARD_WIDTH, columnId, PRIORITIES } from './kanban-form';
import type { Warnings } from './warnings';

/** The `ticketBaseUrl` the front matter gives, with where it is, or
 *  undefined. */
function ticketBase(raw: string): string | undefined {
  const m =
    /^[ \t]*ticketBaseUrl[ \t]*:[ \t]*(?:"([^"]*)"|'([^']*)'|(\S.*?))[ \t]*$/m.exec(
      raw
    );
  return m ? (m[1] ?? m[2] ?? m[3]) : undefined;
}

/** Front matter lines this reader acts on. */
const KNOWN_FRONT = /^(config|kanban|ticketBaseUrl)\s*:/;

/** The keys a card has no place for, said once each. */
function value(p: Prop): string {
  return p.value.trim();
}

export function kanbanToDoc(d: KanbanDiagram, w: Warnings): DiagramDoc {
  const say = sayer(w);
  const docId = idMaker(say);

  let base: string | undefined;
  const fm = d.frontMatter;
  if (fm) {
    base = ticketBase(fm.raw);
    if (base !== undefined && !base.includes('#TICKET#')) {
      say(
        'invalid-value',
        'warning',
        'The ticketBaseUrl has no "#TICKET#" to put a ticket in; no card has a link.',
        fm.span
      );
      base = undefined;
    }
    const other = fm.raw
      .split('\n')
      .some(l => l.trim() && !KNOWN_FRONT.test(l.trim()));
    if (other)
      say(
        'ignored-config',
        'info',
        'Front matter settings other than ticketBaseUrl are not applied.',
        fm.span
      );
  }
  for (const dir of d.directives)
    say(
      'ignored-config',
      'info',
      'The "%%{ }%%" directive was skipped; its settings are not applied.',
      dir
    );

  const items: KanbanItem[] = [];
  for (const st of d.body)
    if (st.kind === 'column' || st.kind === 'card') items.push(st);
    else if (st.kind === 'accTitle' || st.kind === 'accDescr')
      accNote(say, st.kind, st.span);

  const nodes: DiagramNode[] = [];
  const groups: DiagramGroup[] = [];
  const edges: DiagramEdge[] = [];
  const used = new Set<string>();
  let columns = 0;
  /** The last node of the column being read, which the next card hangs
   *  under. */
  let tail = '';
  let group = '';

  items.forEach((it, n) => {
    let id = `node:${n}`;
    if (it.id !== undefined) {
      const own = docId(it.id, it.idSpan as Span);
      if (!used.has(own)) id = own;
      else
        say(
          'renamed-id',
          'info',
          `An earlier node already has the id "${it.id}"; this one is "${id}".`,
          it.idSpan as Span
        );
    }
    used.add(id);
    let text = plain(say, it.label);
    const node: DiagramNode = { id, w: CARD_WIDTH };

    const lines: string[] = [];
    let priority: PaletteKey | undefined;
    let ticket: string | undefined;
    let assigned: string | undefined;
    for (const p of it.props) {
      const v = value(p);
      switch (p.key) {
        case 'label':
          if (v) text = v;
          break;
        case 'ticket':
          if (v) ticket = v;
          break;
        case 'assigned':
          if (v) assigned = v;
          break;
        case 'priority': {
          const key = PRIORITIES[v.toLowerCase()];
          if (key) priority = key;
          else
            say(
              'invalid-value',
              'warning',
              `The priority "${v}" is not one of Very High, High, Low and Very Low; it was left out.`,
              p.span
            );
          break;
        }
        default:
          say(
            'unsupported-feature',
            'warning',
            `A card has no place for "${p.key}"; it was left out.`,
            p.span
          );
      }
    }
    lines.push(text);
    if (it.kind === 'column') {
      if (priority || ticket || assigned)
        say(
          'unsupported-feature',
          'warning',
          'A column has no priority, ticket or assignee; they were left out.',
          it.props[0]?.span ?? it.span
        );
      node.label = text;
      node.shape = 'round';
      node.style = { fontWeight: 700 };
      group = columnId(columns);
      node.group = group;
      groups.push({ id: group, name: text });
      columns++;
      nodes.push(node);
      tail = id;
      return;
    }

    if (ticket) lines.push(ticket);
    if (assigned) lines.push(`@${assigned}`);
    node.label = lines.join('\n');
    node.group = group;
    node.style = { align: 'left', ...(priority ? { color: priority } : {}) };
    if (ticket && base !== undefined) {
      const link = base.split('#TICKET#').join(encodeURIComponent(ticket));
      if (link.length <= LIMITS.linkLength && LINK_RE.test(link))
        node.link = link;
      else
        say(
          'unsafe-link',
          'warning',
          `The link for ticket "${ticket.slice(0, 60)}" is not an http, https, mailto or relative link; it was left out.`,
          it.span
        );
    }
    edges.push({
      id: linkId(edges.length),
      from: tail,
      to: id,
      toHead: 'none',
      hidden: true,
    });
    tail = id;
    nodes.push(node);
  });

  return {
    version: 1,
    kind: 'free',
    layout: 'tree',
    nodes,
    edges,
    ...(groups.length ? { groups } : {}),
  };
}
