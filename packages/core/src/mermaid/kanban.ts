/**
 * A parsed kanban board to a document.
 *
 * The board is a group `board` that is not drawn and stacks its columns
 * across, `BOARD_GAP` apart. Each column is a frame inside it, titled with
 * the column's name, that stacks its cards down; each card is a plain node
 * in that frame. Order is the order of the document's lists, so the board
 * needs no layout and no line, and a column with no card is still drawn.
 * Every card is `CARD_WIDTH` wide, so the columns are one width unless a
 * title is wider.
 *
 * Ids: a column or a card keeps the id written before its brackets. A
 * column with none, or with one an earlier column or card already has
 * (which Mermaid allows), is `column:<n>`, n counting columns from 0; a
 * card in that case is `node:<n>`, n counting every column and card from 0
 * in source order. No Mermaid id holds a `:` unwrapped, so these never
 * collide with one; a written id `board` is renamed the same way.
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
  DiagramGroup,
  DiagramNode,
  PaletteKey,
} from '../model/types';
import { LINK_RE } from '../schema/patterns';
import { accNote, idMaker, plain, sayer } from './common';
import {
  BOARD_GAP,
  BOARD_ID,
  CARD_WIDTH,
  columnId,
  PRIORITIES,
} from './kanban-form';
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
  // The board's own id is taken before any written one.
  const used = new Set<string>([BOARD_ID]);
  let group = '';

  items.forEach((it, n) => {
    const column = it.kind === 'column';
    let id = column ? columnId(groups.length) : `node:${n}`;
    if (it.id !== undefined) {
      const own = docId(it.id, it.idSpan as Span);
      if (!used.has(own)) id = own;
      else
        say(
          'renamed-id',
          'info',
          own === BOARD_ID
            ? `The id "${it.id}" names the board itself; this one is "${id}".`
            : `An earlier node already has the id "${it.id}"; this one is "${id}".`,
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
    if (column) {
      if (priority || ticket || assigned)
        say(
          'unsupported-feature',
          'warning',
          'A column has no priority, ticket or assignee; they were left out.',
          it.props[0]?.span ?? it.span
        );
      group = id;
      groups.push({
        id,
        group: BOARD_ID,
        label: text,
        layout: { name: 'stack' },
      });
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
    nodes.push(node);
  });

  return {
    version: 1,
    kind: 'free',
    nodes,
    edges: [],
    ...(groups.length
      ? {
          groups: [
            {
              id: BOARD_ID,
              frame: false,
              layout: { name: 'stack', axis: 'across', gap: BOARD_GAP },
            },
            ...groups,
          ],
        }
      : {}),
  };
}
