/* Geometry for a sequence diagram: a grid of lifelines across and message
   rows down, worked out directly, with no layout engine.

   Two ways in. When every visible lifeline has a position and every
   visible message has a `y`, the author has placed the diagram: headers
   stay where they are and each message's line is at its `y`. Otherwise
   everything is laid out from the order of things, and positions in the
   document are not used. Either way activation bars, fragments, notes and
   stems are worked out from the messages they span.

   Grown from a drawing on screen (`previous`, while text arrives), the
   lifelines drawn there keep their columns: neighbours start as far apart
   as they were, a message that needs more room widens only the last gap
   it spans, and the drawing is placed so that the first lifeline drawn
   there stays where it was. Rows are added below, so what is drawn above
   the newest row stays too, and a fragment just opened is drawn once its
   first message comes. */

import type {
  EdgePath,
  Geometry,
  GroupBox,
  NodeBox,
  Rect,
  Sizes,
} from '../../geometry/types';
import type { DiagramDoc, DiagramNode, Id, Point } from '../../model/types';
import { outlinesFor } from '../../routing/clip-ends';
import { plainEdge, plainPlaces } from '../../routing/plain-route';
import type { ShapeRegistry } from '../../shapes/registry';
import { finish } from '../finish';
import { frameLeast, frameRoom, type Prepared } from '../graph';
import { type LayoutNote, layoutNote } from '../notes';
import { selfReach, spaceColumns } from './columns';
import {
  BAR_MIN_H,
  BAR_PAD,
  FRAG_MIN_W,
  FRAG_NEST,
  FRAG_PAD_X,
  LABEL_GAP,
  LABEL_MARGIN,
  LOOP_H,
  LOOP_W,
  NOTE_OVERHANG,
  NOTE_SIDE_GAP,
  OTHER_GAP,
  OTHER_SPACING,
  ROW_GAP,
  SELF_LABEL_DX,
  STEM_TAIL,
  TAB_H,
  TAB_W,
  TEXT_INSET,
} from './metrics';
import { endOffset, readSequence, type SequenceModel } from './model';
import { coverBefore, type NoteCover, noteCover } from './note-cover';
import { placeRows, type Rows } from './rows';

type Draft = Omit<Geometry, 'bounds'>;

/** Whether the author placed the diagram: every visible lifeline has a
 *  position and every visible message a `y`. */
function authorPlaced(m: SequenceModel): boolean {
  return (
    m.lifelines.length > 0 &&
    m.lifelines.every(l => l.x !== undefined && l.y !== undefined) &&
    m.messages.every(msg => msg.edge.hidden || msg.edge.y !== undefined)
  );
}

/** The stems of the lifelines drawn in `previous`, by id, and the box of
 *  the first of them in drawing order whose header is on the top row, which
 *  the new drawing is placed by. */
function keptColumns(
  m: SequenceModel,
  previous: Geometry | undefined
): { stems: Map<Id, number>; anchor?: NodeBox } | undefined {
  if (!previous) return undefined;
  const was = new Map(previous.nodes.map(n => [n.id, n]));
  const stems = new Map<Id, number>();
  let anchor: NodeBox | undefined;
  for (const l of m.lifelines) {
    const box = was.get(l.id);
    if (!box) continue;
    stems.set(l.id, box.x + box.w / 2);
    if (!anchor && l.createAt === undefined) anchor = box;
  }
  return stems.size > 0 ? { stems, ...(anchor ? { anchor } : {}) } : undefined;
}

/** Lays out a sequence document, before rounding. Notes go into `notes`.
 *  `previous`, the drawing on screen, keeps the columns of the lifelines it
 *  holds; it is not read when the author placed the diagram. `fresh`
 *  leaves out the room and drops a person gave lifelines and messages.
 *  @internal */
export function layoutSequence(
  doc: DiagramDoc,
  p: Prepared,
  sizes: Sizes,
  shapes: ShapeRegistry,
  notes: LayoutNote[],
  previous?: Geometry,
  fresh = false
): Draft {
  const read = readSequence(doc, p, sizes, undefined, fresh);
  const placed = authorPlaced(read);
  /* Grown from the drawing on screen, read again knowing what it holds. */
  const m =
    previous && !placed
      ? readSequence(
          doc,
          p,
          sizes,
          new Set(previous.nodes.map(n => n.id)),
          fresh
        )
      : read;
  const kept = placed ? undefined : keptColumns(m, previous);
  if (
    !placed &&
    (m.messages.some(msg => msg.edge.y !== undefined) ||
      m.lifelines.some(l => l.x !== undefined))
  )
    notes.push(
      layoutNote(
        'sequence-positions-ignored',
        'Some lifelines or messages have positions but not all of them do, so the whole sequence was laid out from its order.'
      )
    );
  for (const id of m.crossing)
    notes.push(
      layoutNote(
        'fragments-cross',
        `Fragment ${JSON.stringify(id)} overlaps another without being inside it; both were drawn over the messages they name.`,
        id
      )
    );

  const size = (id: Id) => p.nodeSize.get(id) ?? { w: 0, h: 0 };
  const boxes = new Map<Id, NodeBox>();

  /* Across: each lifeline's stem. */
  const stems = new Map<Id, number>();
  if (placed)
    for (const l of m.lifelines)
      stems.set(l.id, (l.x as number) + size(l.id).w / 2);
  else
    spaceColumns(m, kept?.stems).forEach((x, i) => {
      stems.set((m.lifelines[i] as DiagramNode).id, x);
    });
  const stem = (id: Id) => stems.get(id) ?? 0;

  /* Down: the header row, then the rows. Frames around lifelines need
     room above the headers for their titles. */
  let headTop = 0;
  if (!placed)
    for (const l of m.lifelines) {
      let inset = 0;
      for (
        let g = p.nodeGroup.get(l.id), k = 0;
        g !== undefined && k < 1_000;
        k++
      ) {
        if (p.drawn.has(g))
          inset += frameRoom(p.titles.get(g), p.padding.get(g))[0];
        g = p.groupParent.get(g);
      }
      headTop = Math.max(headTop, inset);
    }
  const count = m.messages.length;
  const created = (l: DiagramNode) =>
    l.createAt !== undefined && l.createAt >= 0 && l.createAt <= count;
  let headBottom = headTop;
  for (const l of m.lifelines)
    headBottom = placed
      ? Math.max(headBottom, (l.y as number) + size(l.id).h)
      : created(l)
        ? headBottom
        : Math.max(headBottom, headTop + size(l.id).h);
  let given: number[] | undefined;
  if (placed) {
    given = [];
    let last = headBottom;
    for (const msg of m.messages) {
      last = msg.edge.y ?? last;
      given.push(last);
    }
  }
  const rows: Rows = placeRows(m, headBottom, given);
  const rowY = (i: number) => rows.y[i] ?? rows.end;
  const rowBottom = (i: number) => rows.bottom[i] ?? rows.end;

  /* Activation bars. */
  for (const b of m.bars) {
    const y = rowY(b.span.from) - BAR_PAD;
    const h = Math.max(BAR_MIN_H, rowBottom(b.span.to) + BAR_PAD - y);
    boxes.set(b.node.id, {
      id: b.node.id,
      x: stem(b.lifeline) + b.dx,
      y,
      w: b.w,
      h,
    });
  }

  /* Lifelines: the header on the top row, as far below it as a person
     dropped it, or centred on the message that creates it (below
     everything when no message follows); the stem to the last row, to the
     message that destroys it (just below everything when no message
     follows), or as long as the author made it, but never ending above
     the last thing on it. */
  const headerY = (l: DiagramNode): number => {
    if (placed) return l.y as number;
    if (!created(l)) return headTop + (m.fresh ? 0 : finite(l.drop));
    const at = l.createAt as number;
    return at < count ? rowY(at) - size(l.id).h / 2 : rows.end + ROW_GAP;
  };
  let last = rows.end;
  for (const l of m.lifelines) last = Math.max(last, headerY(l) + size(l.id).h);
  const stemEnd = last + STEM_TAIL;
  const lowest = lowestOn(m, rows, boxes);
  const ends = new Map<Id, number>();
  for (const l of m.lifelines) {
    const s = size(l.id);
    const y = headerY(l);
    const box: NodeBox = {
      id: l.id,
      x: stem(l.id) - s.w / 2,
      y,
      w: s.w,
      h: s.h,
    };
    const d = l.destroyAt;
    const end =
      l.stem !== undefined
        ? Math.max(
            y + s.h + l.stem,
            lowest.get(l.id) ?? Number.NEGATIVE_INFINITY
          )
        : d !== undefined && d >= 0 && d < count
          ? rowBottom(d)
          : d === count
            ? Math.max(rows.end, y + s.h) + ROW_GAP
            : stemEnd;
    box.stem = Math.max(0, end - y - s.h);
    ends.set(l.id, y + s.h + box.stem);
    boxes.set(l.id, box);
  }

  /* Messages. */
  const edges: EdgePath[] = [];
  const paths = new Map<Id, EdgePath>();
  for (const msg of m.messages) {
    if (!msg.drawn) continue;
    const { from, to } = msg.edge;
    const y = rowY(msg.index);
    const label = msg.label;
    let path: EdgePath;
    if (msg.self) {
      const s = msg.edge.loopSide === 'left' ? -1 : 1;
      const x0 = stem(from) + endOffset(m, from, msg.index, s, true);
      const x1 = stem(from) + endOffset(m, from, msg.index, s);
      const out = s > 0 ? Math.max(x0, x1) + LOOP_W : Math.min(x0, x1) - LOOP_W;
      path = {
        id: msg.edge.id,
        points: [
          { x: x0, y },
          { x: out, y },
          { x: out, y: y + LOOP_H },
          { x: x1, y: y + LOOP_H },
        ],
      };
      if (label)
        path.label = {
          x: s > 0 ? x0 + SELF_LABEL_DX : x0 - SELF_LABEL_DX - label.w,
          y: y - LABEL_GAP - label.h,
          w: label.w,
          h: label.h,
        };
    } else {
      const dir = stem(to) >= stem(from) ? 1 : -1;
      const a = stem(from) + endOffset(m, from, msg.index, dir);
      const b = stem(to) + endOffset(m, to, msg.index, dir > 0 ? -1 : 1);
      path = {
        id: msg.edge.id,
        points: [
          { x: a, y },
          { x: b, y },
        ],
      };
      if (label) {
        const top = y - LABEL_GAP - label.h;
        const [s0, s1] = clearStretch(boxes, m, a, b, top, y);
        path.label = {
          x: (s0 + s1) / 2 - label.w / 2,
          y: top,
          w: label.w,
          h: label.h,
        };
      }
    }
    paths.set(msg.edge.id, path);
  }

  /* Notes, in their own rows. */
  const coverOf = new Map<Id, NoteCover | undefined>();
  m.notes.forEach((note, i) => {
    const s = size(note.node.id);
    const cover = noteCover(m, note);
    coverOf.set(note.node.id, cover);
    const y = rows.noteTop[i] as number;
    let x = 0;
    let w = s.w;
    if (cover?.side === 'right' || cover?.side === 'left') {
      const t = cover.side === 'right' ? 1 : -1;
      const reach = Math.abs(endOffset(m, cover.first, note.anchor, t));
      x =
        t > 0
          ? stem(cover.first) + reach + NOTE_SIDE_GAP
          : stem(cover.first) - reach - NOTE_SIDE_GAP - w;
    } else if (cover) {
      const a = stem(cover.first);
      const b = stem(cover.last);
      w = Math.max(w, b - a + 2 * NOTE_OVERHANG);
      x = (a + b) / 2 - w / 2;
    }
    boxes.set(note.node.id, { id: note.node.id, x, y, w, h: s.h });
  });

  /* Fragments, inner first, around the lifelines, rows and notes they
     hold. */
  const nested = new Map<number, number[]>();
  m.fragments.forEach((f, i) => {
    if (f.parent === undefined) return;
    const list = nested.get(f.parent);
    if (list) list.push(i);
    else nested.set(f.parent, [i]);
  });
  for (let i = m.fragments.length - 1; i >= 0; i--) {
    const f = m.fragments[i] as SequenceModel['fragments'][number];
    /* Grown from the drawing on screen, a fragment just opened is drawn
       once its first message comes, round it, rather than over the
       message before and then moved: its rows are kept for it. */
    if (m !== read && !f.node.messageRange) continue;
    let x0 = Number.POSITIVE_INFINITY;
    let x1 = Number.NEGATIVE_INFINITY;
    const take = (a: number, b: number, pad: number) => {
      x0 = Math.min(x0, a - pad);
      x1 = Math.max(x1, b + pad);
    };
    const touched = new Set<Id>();
    for (let k = f.span.from; k <= f.span.to && k < count; k++) {
      const msg = m.messages[k];
      const path = msg && paths.get(msg.edge.id);
      if (!msg || !path) continue;
      touched.add(msg.edge.from).add(msg.edge.to);
      for (const q of path.points) take(q.x, q.x, FRAG_PAD_X);
      if (path.label)
        take(path.label.x, path.label.x + path.label.w, FRAG_PAD_X);
    }
    for (const b of m.bars)
      if (
        touched.has(b.lifeline) &&
        b.span.from <= f.span.to &&
        f.span.from <= b.span.to
      ) {
        const box = boxes.get(b.node.id) as Rect;
        take(box.x, box.x + box.w, FRAG_PAD_X);
      }
    m.notes.forEach(n => {
      if (n.anchor < f.span.from || n.anchor > f.span.to) return;
      const box = boxes.get(n.node.id) as Rect;
      take(box.x, box.x + box.w, FRAG_PAD_X);
    });
    for (const c of nested.get(i) ?? []) {
      const box = boxes.get((m.fragments[c] as typeof f).node.id);
      if (box) take(box.x, box.x + box.w, FRAG_NEST);
    }
    for (const id of touched) {
      take(stem(id), stem(id), FRAG_PAD_X);
      /* A lifeline a message inside creates has its header in here. */
      const at = m.lifelines[m.column.get(id) ?? -1]?.createAt;
      const head = boxes.get(id);
      if (head && at !== undefined && at >= f.span.from && at <= f.span.to)
        take(head.x, head.x + head.w, FRAG_PAD_X);
    }
    if (x0 === Number.POSITIVE_INFINITY) {
      /* Nothing inside: over the lifelines of the message before it. */
      const cover = coverBefore(m, f.span.from);
      if (cover) take(stem(cover.first), stem(cover.last), FRAG_PAD_X);
      else take(0, 0, FRAG_PAD_X);
    }
    /* Wide enough for the tab and the guard beside it, and for every
       section label, when sizing measured them. */
    const measured = m.measured.get(f.node.id);
    let least = FRAG_MIN_W;
    if (f.node.label && measured?.guard)
      least = Math.max(least, TAB_W + 2 * TEXT_INSET + measured.guard.w);
    for (const l of measured?.sections ?? [])
      least = Math.max(least, l.w + 2 * TEXT_INSET);
    if (x1 - x0 < least) {
      const more = (least - (x1 - x0)) / 2;
      x0 -= more;
      x1 += more;
    }
    const y = rows.fragTop[i] as number;
    if (f.node.label) {
      const band = Math.max(TAB_H, measured?.guard?.h ?? 0);
      [x0, x1] = tabClear(
        m,
        boxes,
        stems,
        [x0, x1],
        [y, y + band],
        measured?.tab?.w ?? TAB_W,
        f.node.style?.align === 'right'
      );
    }
    const box: NodeBox = {
      id: f.node.id,
      x: x0,
      y,
      w: x1 - x0,
      h: (rows.fragBottom[i] as number) - y,
    };
    if (f.node.branches?.length) box.sections = rows.sections[i] as number[];
    boxes.set(f.node.id, box);
  }

  /* Marks pinned to a lifeline (a destroy cross): on the end of its stem. */
  for (const n of m.marks) {
    const s = size(n.id);
    const life = n.lifeline as Id;
    const y = ends.get(life) ?? stemEnd;
    boxes.set(n.id, {
      id: n.id,
      x: stem(life) - s.w / 2,
      y: y - s.h / 2,
      w: s.w,
      h: s.h,
    });
  }

  /* Everything else: where the author put it when the diagram is placed,
     otherwise in a row below the sequence. */
  let seqLeft = Number.POSITIVE_INFINITY;
  let seqBottom = Number.NEGATIVE_INFINITY;
  for (const b of boxes.values()) {
    seqLeft = Math.min(seqLeft, b.x);
    seqBottom = Math.max(seqBottom, b.y + b.h + (b.stem ?? 0));
  }
  if (seqLeft === Number.POSITIVE_INFINITY) {
    seqLeft = 0;
    seqBottom = -OTHER_GAP;
  }
  /* Wide enough apart for the widest connector label between them. */
  let spacing = OTHER_SPACING;
  for (const e of p.edges) {
    const w = p.labels.get(e.id)?.label?.w;
    if (w !== undefined) spacing = Math.max(spacing, w + 2 * LABEL_MARGIN);
  }
  let x = seqLeft;
  for (const n of m.others) {
    const s = size(n.id);
    if (placed && n.x !== undefined && n.y !== undefined) {
      boxes.set(n.id, { id: n.id, x: n.x, y: n.y, w: s.w, h: s.h });
      continue;
    }
    boxes.set(n.id, { id: n.id, x, y: seqBottom + OTHER_GAP, w: s.w, h: s.h });
    x += s.w + spacing;
  }

  const groups = fitFrames(m, boxes, ends, headTop, placed, paths, notes);

  /* Connectors that are not messages between lifelines take a plain
     route between the boxes of their ends. */
  const nodeById = new Map(p.nodes.map(n => [n.id, n]));
  const outlineOf = outlinesFor(nodeById, shapes);
  const ends2 = new Map<Id, Rect>(boxes);
  for (const g of groups) ends2.set(g.id, g);
  const obstacles = m.others.map(n => boxes.get(n.id) as Rect);
  const vertical = doc.direction !== 'LR' && doc.direction !== 'RL';
  const routed = new Set(p.edges.map(e => e.id));
  // The stray flow edges share their named sides as every plain line does.
  const places = plainPlaces(
    doc,
    doc.edges.filter(
      e => !paths.has(e.id) && !e.hidden && e.variant !== 'message'
    ),
    ends2,
    nodeById,
    shapes,
    outlineOf
  );
  for (const e of doc.edges) {
    const path = paths.get(e.id);
    if (path) {
      edges.push(path);
      continue;
    }
    if (e.hidden) continue;
    const plain =
      routed.has(e.id) ||
      (e.variant === 'message' && ends2.has(e.from) && ends2.has(e.to));
    if (!plain) continue;
    const r = plainEdge(
      e,
      ends2,
      nodeById,
      shapes,
      vertical,
      p.labels.get(e.id),
      obstacles,
      outlineOf,
      places
    );
    if (r) edges.push(r);
  }

  const nodes = p.nodes
    .map(n => boxes.get(n.id))
    .filter((b): b is NodeBox => b !== undefined);
  const draft: Draft = { nodes, groups, edges };
  if (placed) return draft;
  const anchor = kept?.anchor;
  const now = anchor && boxes.get(anchor.id);
  return now
    ? shift(draft, anchor.x - now.x, anchor.y - now.y)
    : moveToOrigin(draft);
}

/** A number a person gave, or none. */
function finite(v: number | undefined): number {
  return v !== undefined && Number.isFinite(v) ? v : 0;
}

/**
 * The lowest point of what is drawn on each lifeline, by id: the line of
 * each message that starts or ends on it (the bottom of the loop for a
 * message to itself) and the bottom of each activation bar on it. A tail
 * never ends above it, and the editor's tail handle stops there
 * (`sequenceSnap` reads the same parts from the drawing).
 */
function lowestOn(
  m: SequenceModel,
  rows: Rows,
  boxes: Map<Id, NodeBox>
): Map<Id, number> {
  const out = new Map<Id, number>();
  const take = (id: Id, y: number) =>
    out.set(id, Math.max(out.get(id) ?? Number.NEGATIVE_INFINITY, y));
  for (const msg of m.messages) {
    if (!msg.drawn) continue;
    const y = rows.y[msg.index] as number;
    take(msg.edge.from, msg.self ? y + LOOP_H : y);
    take(msg.edge.to, y);
  }
  for (const b of m.bars) {
    const box = boxes.get(b.node.id);
    if (box) take(b.lifeline, box.y + box.h);
  }
  return out;
}

/**
 * A fragment's sides, `x0` and `x1`, with room for its tab: the corner the
 * tab is drawn in (top left, or top right when the fragment is aligned
 * right) moves outwards until the tab ends `TEXT_INSET` short of every
 * activation bar that crosses the band of the title (`top` to `bottom`),
 * and is never on a stem. The guard beside the tab and the section labels
 * run on across the lifelines inside, so they are drawn over the bars on
 * their backing instead (see `buildScene`).
 */
function tabClear(
  m: SequenceModel,
  boxes: Map<Id, NodeBox>,
  stems: Map<Id, number>,
  [x0, x1]: [number, number],
  [top, bottom]: [number, number],
  tab: number,
  right: boolean
): [number, number] {
  const room = tab + TEXT_INSET;
  for (let k = 0; k < 4 * (m.bars.length + m.lifelines.length) + 1; k++) {
    let moved = false;
    for (const bar of m.bars) {
      const r = boxes.get(bar.node.id);
      if (!r || r.y >= bottom || r.y + r.h <= top) continue;
      if (!right && r.x < x0 + room && r.x + r.w > x0) {
        x0 = r.x - room;
        moved = true;
      } else if (right && r.x + r.w > x1 - room && r.x < x1) {
        x1 = r.x + r.w + room;
        moved = true;
      }
    }
    for (const x of stems.values()) {
      if (!right && Math.abs(x0 - x) < TEXT_INSET) {
        x0 = x - TEXT_INSET;
        moved = true;
      } else if (right && Math.abs(x1 - x) < TEXT_INSET) {
        x1 = x + TEXT_INSET;
        moved = true;
      }
    }
    if (!moved) break;
  }
  return [x0, x1];
}

/**
 * The stretch of a message's line, from `a` to `b`, that its label is
 * centred on: the widest stretch no activation bar crosses between `top`
 * and `bottom` (the band of the label and its line), the one nearest the
 * sender on a tie. Columns are spaced so that the stretch beside the
 * sender holds the label (`spaceColumns`), so the widest holds it too.
 * With no bar in the way it is the whole line.
 */
function clearStretch(
  boxes: Map<Id, NodeBox>,
  m: SequenceModel,
  a: number,
  b: number,
  top: number,
  bottom: number
): [number, number] {
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  const cuts: [number, number][] = [];
  for (const bar of m.bars) {
    const r = boxes.get(bar.node.id);
    if (!r || r.y >= bottom || r.y + r.h <= top) continue;
    if (r.x + r.w <= lo || r.x >= hi) continue;
    cuts.push([r.x, r.x + r.w]);
  }
  if (cuts.length === 0) return [a, b];
  cuts.sort((p, q) => p[0] - q[0]);
  const stretches: [number, number][] = [];
  let at = lo;
  for (const [x0, x1] of cuts) {
    if (x0 > at) stretches.push([at, x0]);
    at = Math.max(at, x1);
  }
  if (hi > at) stretches.push([at, hi]);
  /* From the sender's side, so a tie goes to the one nearest it. */
  if (b < a) stretches.reverse();
  let best: [number, number] = stretches[0] ?? [a, b];
  for (const s of stretches)
    if (s[1] - s[0] > best[1] - best[0] + 0.001) best = s;
  return best;
}

/** Frames around their members. A lifeline counts as its whole column,
 *  from the header row to the bottom of the longest stem, with its bars and
 *  self-messages, so a frame round lifelines runs the diagram's full
 *  height. */
function fitFrames(
  m: SequenceModel,
  boxes: Map<Id, NodeBox>,
  ends: Map<Id, number>,
  headTop: number,
  placed: boolean,
  paths: Map<Id, EdgePath>,
  notes: LayoutNote[]
): GroupBox[] {
  const p = m.p;
  let bottom = Number.NEGATIVE_INFINITY;
  for (const e of ends.values()) bottom = Math.max(bottom, e);
  const column = (id: Id): Rect | undefined => {
    const box = boxes.get(id);
    if (!box) return undefined;
    if (!m.column.has(id)) return box;
    let x0 = box.x;
    let x1 = box.x + box.w;
    for (const b of m.bars)
      if (b.lifeline === id) {
        const r = boxes.get(b.node.id) as Rect;
        x0 = Math.min(x0, r.x);
        x1 = Math.max(x1, r.x + r.w);
      }
    for (const msg of m.messages) {
      const path = msg.self && msg.edge.from === id && paths.get(msg.edge.id);
      if (!path) continue;
      const reach = selfReach(m, msg.index);
      const sx = (path.points[0] as Point).x;
      const s = msg.edge.loopSide === 'left' ? -1 : 1;
      x0 = Math.min(x0, s > 0 ? x0 : sx - reach);
      x1 = Math.max(x1, s > 0 ? sx + reach : x1);
    }
    const top = placed ? box.y : Math.min(headTop, box.y);
    const end = placed ? (ends.get(id) ?? box.y + box.h) : bottom;
    return { x: x0, y: top, w: x1 - x0, h: end - top };
  };

  const content = new Map<Id, Id[]>();
  const add = (group: Id, id: Id) => {
    const list = content.get(group);
    if (list) list.push(id);
    else content.set(group, [id]);
  };
  for (const [node, group] of p.nodeGroup) add(group, node);
  for (const [group, parent] of p.groupParent) add(parent, group);

  const byId = new Map(p.groups.map(g => [g.id, g]));
  const frames = new Map<Id, Rect>();
  const fitting = new Set<Id>();
  const frame = (id: Id): Rect | undefined => {
    const done = frames.get(id);
    if (done) return done;
    const g = byId.get(id);
    if (!g || fitting.has(id)) return undefined;
    fitting.add(id);
    let box: Rect | undefined;
    if (
      placed &&
      g.x !== undefined &&
      g.y !== undefined &&
      g.w !== undefined &&
      g.h !== undefined
    )
      box = { x: g.x, y: g.y, w: g.w, h: g.h };
    else {
      const inner = (content.get(id) ?? [])
        .map(c => (byId.has(c) ? frame(c) : column(c)))
        .filter((r): r is Rect => r !== undefined);
      if (inner.length > 0) {
        const title = p.titles.get(id);
        const pad = p.padding.get(id);
        const [t, r, b, l] = frameRoom(title, pad);
        const drawn = p.drawn.has(id);
        const x0 = Math.min(...inner.map(q => q.x)) - (drawn ? l : 0);
        const y0 = Math.min(...inner.map(q => q.y)) - (drawn ? t : 0);
        const x1 = Math.max(...inner.map(q => q.x + q.w)) + (drawn ? r : 0);
        const y1 = Math.max(...inner.map(q => q.y + q.h)) + (drawn ? b : 0);
        const w = drawn ? Math.max(x1 - x0, frameLeast(title, pad)) : x1 - x0;
        box = { x: x0 - (w - (x1 - x0)) / 2, y: y0, w, h: y1 - y0 };
      }
    }
    if (box) frames.set(id, box);
    return box;
  };

  const out: GroupBox[] = [];
  for (const g of p.groups) {
    const box = frame(g.id);
    if (!p.drawn.has(g.id)) continue;
    if (!box) {
      notes.push(
        layoutNote(
          'empty-group',
          `Group ${JSON.stringify(g.id)} has no members and no bounds, so it was not drawn.`,
          g.id
        )
      );
      continue;
    }
    out.push({ id: g.id, ...box });
  }
  return out;
}

/** The same drawing moved so that its top-left corner is at 0, 0. */
function moveToOrigin(d: Draft): Draft {
  const b = finish(d).bounds;
  return shift(d, -b.x, -b.y);
}

/** The same drawing moved by `dx`, `dy`. */
function shift(d: Draft, dx: number, dy: number): Draft {
  if (dx === 0 && dy === 0) return d;
  const move = <T extends Rect>(r: T): T => ({
    ...r,
    x: r.x + dx,
    y: r.y + dy,
  });
  return {
    nodes: d.nodes.map(n => {
      const out = move(n);
      if (n.sections) out.sections = n.sections.map(y => y + dy);
      return out;
    }),
    groups: d.groups.map(move),
    edges: d.edges.map(e => {
      const out: EdgePath = {
        id: e.id,
        points: e.points.map(q => ({ x: q.x + dx, y: q.y + dy })),
      };
      if (e.label) out.label = move(e.label);
      if (e.fromLabel) out.fromLabel = move(e.fromLabel);
      if (e.toLabel) out.toLabel = move(e.toLabel);
      return out;
    }),
  };
}
