import type {
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  NodeStyle,
  Side,
} from '@drawsmith/core';
import { CARDS, type Card, type CardNode, type Lang } from './cards';

/*
 * The cards made into documents: one per card for the poster, and one for
 * the whole wall, with a frame per card, for the editor. Both come from
 * the same function, so a box is placed, sized and styled in one place.
 *
 * Every look is in the document as a style the theme resolves: the
 * accent through palette keys, and the dashes through a line's `dash` and
 * a box's `style.dash`. The monospace words are the theme's own font, so
 * the document names a font only where it wants the plain one. All of it
 * survives editing and export.
 */

/** The grid every card is placed on, in canvas units. */
export const GRID = { column: 124, row: 56 } as const;

/** A box's size, the same in every card. */
const BOX = { w: 96, h: 30 } as const;

/** Shapes drawn taller than a box, centred on their row. */
const TALL: Partial<Record<string, number>> = {
  diamond: 40,
  cylinder: 36,
  document: 34,
};

/** Shapes drawn wider than a box, whose words have less room inside
 *  their outline, centred on their column. */
const WIDE: Partial<Record<string, number>> = {
  hexagon: 112,
  queue: 108,
};

/** A side as drawn: left and right swap for right to left. */
function sideOf(side: Side | undefined, rtl: boolean): Side | undefined {
  if (!rtl || side === undefined) return side;
  return side === 'left' ? 'right' : side === 'right' ? 'left' : side;
}

/** How wide a card's diagram is: four columns of boxes. */
export const SPAN: number = GRID.column * 3 + BOX.w;

/** Where a card's caption sits in the wall, below three rows. */
const CAPTION_Y = GRID.row * 2 + BOX.h + 34;

/** How wide a note is and the size of its words: narrow enough for a
 *  note in the third column to end where the fourth column's boxes end,
 *  so every card is as wide as the others. */
const NOTE = { w: 220, size: 9 } as const;

/** The room a card's frame leaves round its diagram and caption, more
 *  than the default: `t` is the room below the title. */
const ROOM = { t: 24, r: 28, b: 26, l: 28 } as const;

/** How far apart the cards of the wall are, corner to corner, leaving
 *  room for the frames and a gap between them. */
const WALL = {
  x: SPAN + ROOM.l + ROOM.r + 64,
  y: CAPTION_Y + 34 + ROOM.t + ROOM.b + 94,
} as const;

const ACCENT: NodeStyle = {
  color: 'emerald',
  fill: 'teal',
  textColor: 'emerald',
  fontWeight: 700,
};
/** A step that is planned or optional: a dashed outline and quiet words. */
const PLANNED: NodeStyle = { dash: true, textColor: 'sky' };

interface Placed {
  x: number;
  y: number;
}

/** A card's elements, placed with their top left at `at`, ids made
 *  unique with `prefix`, mirrored for right to left. */
function cardElements(
  card: Card,
  lang: Lang,
  at: Placed,
  prefix: string,
  frame?: string
): { nodes: DiagramNode[]; edges: DiagramEdge[]; groups: DiagramGroup[] } {
  const rtl = lang === 'ar';
  const id = (local: string): string => `${prefix}${local}`;
  const x = (left: number, w: number): number =>
    at.x + (rtl ? SPAN - left - w : left);
  const inner = new Map<string, string>();
  const groups: DiagramGroup[] = [];
  for (const f of card.frames ?? []) {
    groups.push({
      id: id(f.id),
      label: f.label[lang],
      frame: true,
      ...(frame && { group: frame }),
      style: { fontSize: 9, fontWeight: 400, color: 'sky' },
    });
    for (const m of f.members) inner.set(m, id(f.id));
  }
  const nodes: DiagramNode[] = card.nodes.map((n: CardNode) => {
    const shape = n.shape ?? 'round';
    const h = TALL[shape] ?? BOX.h;
    const w = WIDE[shape] ?? BOX.w;
    const group = inner.get(n.id) ?? frame;
    return {
      id: id(n.id),
      label: n.label[lang],
      shape,
      x: x(n.at[0] * GRID.column + (BOX.w - w) / 2, w),
      y: at.y + n.at[1] * GRID.row + (BOX.h - h) / 2,
      w,
      h,
      ...(group && { group }),
      ...((n.accent || n.planned) && { style: n.accent ? ACCENT : PLANNED }),
    };
  });
  for (const [i, note] of (card.notes ?? []).entries())
    nodes.push({
      id: id(`note-${i + 1}`),
      label: note.text[lang],
      shape: 'text',
      x: x(note.at[0] * GRID.column, NOTE.w),
      y: at.y + note.at[1] * GRID.row + 6,
      w: NOTE.w,
      ...(frame && { group: frame }),
      // A note is a short sentence: in Arabic it takes the plain face,
      // since the monospace face's wide spaces pull its words apart.
      style: {
        fontSize: NOTE.size,
        textColor: 'sky',
        ...(rtl && { font: 'sans' }),
      },
    });
  const edges: DiagramEdge[] = card.edges.map((e, i) => ({
    id: id(`line-${i + 1}`),
    from: id(e.from),
    to: id(e.to),
    ...(e.label && { label: e.label[lang] }),
    ...(e.dashed && { dash: true }),
    ...(e.head && { toHead: e.head }),
    ...(e.fromPort && { fromPort: sideOf(e.fromPort, rtl) }),
    ...(e.toPort && { toPort: sideOf(e.toPort, rtl) }),
    style: { textColor: 'sky', ...(e.hot && { color: 'emerald' }) },
  }));
  return { nodes, edges, groups };
}

/** One card's diagram, for the poster. */
export function cardDoc(card: Card, lang: Lang): DiagramDoc {
  const { nodes, edges, groups } = cardElements(card, lang, { x: 0, y: 0 }, '');
  return {
    version: 1,
    direction: lang === 'ar' ? 'RL' : 'LR',
    nodes,
    edges,
    ...(groups.length > 0 && { groups }),
  };
}

/** The frame that holds card `index` in the wall. */
export function frameId(index: number): string {
  return `card-${String(index + 1).padStart(2, '0')}`;
}

/** The whole wall in one document: a frame per card, three across and
 *  five down, each titled, with its diagram and its caption inside. */
export function wallDoc(lang: Lang): DiagramDoc {
  const doc: DiagramDoc = {
    version: 1,
    direction: lang === 'ar' ? 'RL' : 'LR',
    nodes: [],
    edges: [],
    groups: [],
  };
  for (const [index, card] of CARDS.entries()) {
    const column = lang === 'ar' ? 2 - (index % 3) : index % 3;
    const at = { x: column * WALL.x, y: Math.floor(index / 3) * WALL.y };
    const frame = frameId(index);
    doc.groups?.push({
      id: frame,
      label: card.title[lang],
      frame: true,
      style: { color: 'slate', font: 'sans', padding: ROOM },
    });
    const parts = cardElements(card, lang, at, `${card.id}-`, frame);
    doc.nodes.push(...parts.nodes, {
      id: `${card.id}-caption`,
      label: card.caption[lang],
      shape: 'text',
      x: at.x,
      y: at.y + CAPTION_Y,
      w: SPAN,
      h: 34,
      group: frame,
      style: { font: 'sans', fontSize: 11, textColor: 'sky' },
    });
    doc.edges.push(...parts.edges);
    doc.groups?.push(...parts.groups);
  }
  return doc;
}
