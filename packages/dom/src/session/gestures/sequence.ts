// A sequence diagram edited by its order, whose places are its layout's:
// in a whole sequence document or in a sequence region on a free canvas.
//
// - A drag from a lifeline's stem, or from anywhere on a lifeline with the
//   connect tool, to another lifeline of the same diagram adds a message
//   between them (`addMessage`) at the place in time where it is let go:
//   between the two messages whose lines are nearest above and below. A
//   drag that leaves the lifeline and comes back onto it adds a self
//   message. While it runs a level line follows the pointer from the
//   lifeline it started at, the lifeline it would reach is outlined, and a
//   rule marks the place in time.
// - The one selected message shows a handle at each end. A drag from one
//   onto another lifeline of the same diagram moves that end there
//   (`reconnect`); let go anywhere else, the end goes back.
// - A drag on a message's line moves it up or down to the place in time
//   where it is let go (`moveMessage`).
// - A drag on a lifeline's header moves it sideways to the place among
//   the lifelines where it is let go (`moveLifeline`).
//
// Nothing changes until the drop, which runs one command, one undo step,
// and Escape takes it back. While the region round the diagram is
// selected, a drag on a member moves the region, which is the move
// gesture's. A click selects, as a click on any element does.
// A locked lifeline or message, or one in a locked region, starts the
// drag and changes nothing at the drop, which says so; a switch that is
// off (`connect` for the first two, `move` for the last two) leaves the
// press a click. `canConnect` is asked at the drop, and a refusal is said
// with the host's reason.

import type { DiagramDoc, DiagramEdge, Id, Point, Rect } from '@drawsmith/core';
import {
  addMessage,
  askCanConnect,
  lookup,
  moveLifeline,
  moveMessage,
  reconnect,
  type SequenceParts,
  sequenceOf,
} from '@drawsmith/core/edit';
import { lockedBy } from '@drawsmith/core/svg';
import { endSetting } from '../ends';
import type { ConnectOverlay, EndHandle, Ghost } from '../overlay';
import type { Picture } from '../picture';
import { type Press, pressClick, pressDown } from '../selection';
import { CONNECT_TOOL, isConnectTool } from './connect';
import { HANDLE_HIT } from './handles';
import type { GestureFactory, PointerInput, Target } from './types';

/** How near a lifeline's stem, in screen pixels, a pointer is on its
 *  column when its header is narrower than that. */
const COLUMN_REACH = 14;
/** How far past the first or last line the place-in-time rule is drawn,
 *  in canvas units. */
const RULE_OUT = 12;

type Kind = 'draw' | 'end' | 'message' | 'lifeline';

interface Drag {
  kind: Kind;
  seq: SequenceParts;
  /** The lifeline the line starts at (draw), or the end that stays
   *  (end); the lifeline moved (lifeline). */
  anchor: Id;
  /** The message moved or whose end moves. */
  edge?: DiagramEdge;
  end?: 'from' | 'to';
  origin: Point;
  at: Point;
  /** The pointer has been off the lifeline it started at. */
  left: boolean;
  /** Something locked keeps the diagram as it is. */
  locked: boolean;
  press: Press;
  click: ReturnType<typeof pressClick>;
  pressed: Id;
}

/** The lifeline of `seq` whose column holds `at`: its header across, from
 *  its header's top to the end of its stem down; the nearest stem when
 *  columns overlap. */
export function lifelineAt(
  picture: Picture,
  seq: SequenceParts,
  at: Point,
  zoom: number
): Id | undefined {
  let best: Id | undefined;
  let gap = Number.POSITIVE_INFINITY;
  for (const l of seq.lifelines) {
    const b = picture.node(l.id);
    if (!b) continue;
    const x = b.x + b.w / 2;
    const reach = Math.max(b.w / 2, COLUMN_REACH / zoom);
    const bottom = b.y + b.h + (b.stem ?? 0) + COLUMN_REACH / zoom;
    const d = Math.abs(at.x - x);
    if (d > reach || at.y < b.y || at.y > bottom || d >= gap) continue;
    best = l.id;
    gap = d;
  }
  return best;
}

/** The line of each drawn message of `seq`, but `skip`, in time order. */
function rows(
  picture: Picture,
  seq: SequenceParts,
  skip?: Id
): { id: Id; y: number }[] {
  const out: { id: Id; y: number }[] = [];
  for (const m of seq.messages) {
    if (m.id === skip) continue;
    const y = picture.edge(m.id)?.points[0]?.y;
    if (y !== undefined) out.push({ id: m.id, y });
  }
  return out;
}

/** The place in time a drop at height `y` takes among `lines`: before the
 *  first line below it, and the height of the rule that marks it. */
export function placeAt(
  lines: readonly { y: number }[],
  y: number
): { index: number; rule: number } {
  let index = 0;
  while (index < lines.length && (lines[index]?.y as number) < y) index++;
  const above = lines[index - 1]?.y;
  const below = lines[index]?.y;
  const rule =
    above !== undefined && below !== undefined
      ? (above + below) / 2
      : above !== undefined
        ? above + RULE_OUT
        : below !== undefined
          ? below - RULE_OUT
          : y;
  return { index, rule };
}

/** Whether `seq` is drawn right to left. */
function rightToLeft(doc: DiagramDoc, seq: SequenceParts): boolean {
  if (seq.region === null) return doc.direction === 'RL';
  const g = doc.groups?.find(x => x.id === seq.region);
  return g?.layout?.direction === 'RL';
}

/** The place among the lifelines of `seq` in `nodes` order, without
 *  `moved`, that a drop at `x` takes, and the x of the rule that marks
 *  it. */
export function lifelinePlaceAt(
  picture: Picture,
  doc: DiagramDoc,
  seq: SequenceParts,
  moved: Id,
  x: number
): { index: number; rule: number } | null {
  const rtl = rightToLeft(doc, seq);
  const mids: { mid: number; box: Rect }[] = [];
  for (const l of seq.lifelines) {
    if (l.id === moved) continue;
    const b = picture.node(l.id);
    if (!b) return null;
    mids.push({ mid: b.x + b.w / 2, box: b });
  }
  // In `nodes` order the lifelines stand left to right, or right to left.
  const before = (m: number) => (rtl ? m > x : m < x);
  let index = 0;
  while (index < mids.length && before((mids[index] as { mid: number }).mid))
    index++;
  const a = mids[index - 1]?.box;
  const b = mids[index]?.box;
  const near = (r: Rect, side: 1 | -1) =>
    side > 0 ? r.x + r.w + RULE_OUT : r.x - RULE_OUT;
  const toward: 1 | -1 = rtl ? -1 : 1;
  const rule =
    a && b
      ? (a.x + a.w / 2 + b.x + b.w / 2) / 2
      : a
        ? near(a, toward)
        : b
          ? near(b, toward > 0 ? -1 : 1)
          : x;
  return { index, rule };
}

export const createSequenceDrag: GestureFactory = ctx => {
  let drag: Drag | null = null;

  const doc = (): DiagramDoc => ctx.store.getState().doc;
  const zoom = (): number => ctx.view.zoom();

  /** The one selected message whose ends may be moved, with its line. */
  function selectedMessage(
    picture: Picture | null
  ): { edge: DiagramEdge; points: readonly Point[] } | null {
    const st = ctx.store.getState();
    if (!picture || st.selection.length !== 1 || !ctx.allows('connect'))
      return null;
    const found = lookup(st.doc, st.selection[0] as Id);
    if (found?.kind !== 'edge' || found.el.variant !== 'message') return null;
    if (!sequenceOf(st.doc, found.el.id)) return null;
    if (lockedBy(st.doc, found.el.id) !== undefined) return null;
    const path = picture.edge(found.el.id);
    if (!path || path.points.length < 2) return null;
    return { edge: found.el, points: path.points };
  }

  function stemX(id: Id): number | undefined {
    const b = ctx.picture()?.node(id);
    return b ? b.x + b.w / 2 : undefined;
  }

  function start(
    input: PointerInput,
    kind: Kind,
    seq: SequenceParts,
    anchor: Id,
    pressed: Id,
    locked: boolean,
    extra: Partial<Drag> = {}
  ): void {
    const st = ctx.store.getState();
    const down = pressDown(
      st.doc,
      st.selection,
      st.entered,
      pressed,
      input.shift
    );
    if (kind !== 'end') ctx.select(down.change);
    drag = {
      kind,
      seq,
      anchor,
      origin: input.at,
      at: input.at,
      left: false,
      locked,
      press: down.press,
      click: pressClick(down.press, pressed),
      pressed,
      ...extra,
    };
  }

  /** What a drop at the pointer would do, for the overlay and the drop. */
  function landing():
    | { kind: 'add'; to: Id; index: number; rule: number }
    | { kind: 'end'; to: Id }
    | { kind: 'message'; index: number; rule: number }
    | { kind: 'lifeline'; index: number; rule: number }
    | null {
    const d = drag;
    const picture = ctx.picture();
    if (!d || !picture) return null;
    if (d.kind === 'lifeline') {
      const p = lifelinePlaceAt(picture, doc(), d.seq, d.anchor, d.at.x);
      return p ? { kind: 'lifeline', ...p } : null;
    }
    if (d.kind === 'message') {
      const p = placeAt(rows(picture, d.seq, d.edge?.id), d.at.y);
      return { kind: 'message', ...p };
    }
    const over = lifelineAt(picture, d.seq, d.at, zoom());
    if (over === undefined) return null;
    if (d.kind === 'end') {
      const now = d.end === 'from' ? d.edge?.from : d.edge?.to;
      return over === now ? null : { kind: 'end', to: over };
    }
    if (over === d.anchor && !d.left) return null;
    return { kind: 'add', to: over, ...placeAt(rows(picture, d.seq), d.at.y) };
  }

  /** The rule across the diagram at height `y`, from its first lifeline
   *  to its last. */
  function across(
    seq: SequenceParts,
    y: number
  ): { from: Point; to: Point } | null {
    const xs = seq.lifelines
      .map(l => stemX(l.id))
      .filter((x): x is number => x !== undefined);
    if (xs.length === 0) return null;
    return {
      from: { x: Math.min(...xs) - RULE_OUT, y },
      to: { x: Math.max(...xs) + RULE_OUT, y },
    };
  }

  /** The rule down the diagram at `x`, the height of the headers. */
  function down(
    seq: SequenceParts,
    x: number
  ): { from: Point; to: Point } | null {
    const picture = ctx.picture();
    let top = Number.POSITIVE_INFINITY;
    let bottom = Number.NEGATIVE_INFINITY;
    for (const l of seq.lifelines) {
      const b = picture?.node(l.id);
      if (!b) continue;
      top = Math.min(top, b.y);
      bottom = Math.max(bottom, b.y + b.h);
    }
    return Number.isFinite(top)
      ? { from: { x, y: top }, to: { x, y: bottom } }
      : null;
  }

  function clear(): void {
    drag = null;
    ctx.changed();
  }

  function refused(from: Id, to: Id, edge?: DiagramEdge): boolean {
    const can = ctx.connecting.canConnect();
    if (!can) return false;
    const said = askCanConnect(can, {
      from: { id: from },
      to: { id: to },
      dragging: 'to',
      ...(edge ? { edge } : {}),
      doc: doc(),
    });
    if (said === true) return false;
    ctx.connecting.refuse({
      from: { id: from },
      to: { id: to },
      reason: said || undefined,
    });
    return true;
  }

  return {
    hit(at) {
      const picture = ctx.picture();
      if (!picture || drag) return null;
      const m = selectedMessage(picture);
      if (!m) return null;
      const reach = HANDLE_HIT / 2 / zoom();
      for (const [end, p] of [
        ['to', m.points.at(-1)],
        ['from', m.points[0]],
      ] as const)
        if (p && Math.abs(at.x - p.x) <= reach && Math.abs(at.y - p.y) <= reach)
          return { kind: 'end', id: m.edge.id, end };
      return null;
    },
    press(input) {
      if (input.alt) return false;
      const connectTool = isConnectTool(input.tool);
      if (input.tool !== 'select' && !connectTool) return false;
      const t: Target = input.target;
      const d = doc();
      const picture = ctx.picture();
      if (!picture) return false;
      if (t.kind === 'end') {
        const m = selectedMessage(picture);
        if (!m || m.edge.id !== t.id) return false;
        const seq = sequenceOf(d, m.edge.id);
        if (!seq) return false;
        start(
          input,
          'end',
          seq,
          t.end === 'to' ? m.edge.from : m.edge.to,
          m.edge.id,
          false,
          {
            edge: m.edge,
            end: t.end,
          }
        );
        return true;
      }
      if (t.kind !== 'element') return false;
      const id = t.hit.id;
      const found = lookup(d, id);
      if (!found) return false;
      const seq = sequenceOf(d, id);
      if (!seq) return false;
      // A selected region moves whole by a drag on any member: the move
      // gesture's.
      const sel = ctx.store.getState().selection;
      if (seq.region !== null && sel.includes(seq.region)) return false;
      const locked = lockedBy(d, id) !== undefined;
      if (found.kind === 'node' && found.el.shape === 'lifeline') {
        const draws = connectTool || t.hit.part === 'stem';
        if (draws) {
          if (!ctx.allows('connect')) return false;
          start(input, 'draw', seq, id, id, locked);
          return true;
        }
        if (!ctx.allows('move')) return false;
        start(input, 'lifeline', seq, id, id, locked);
        return true;
      }
      if (
        found.kind === 'edge' &&
        found.el.variant === 'message' &&
        !connectTool &&
        ctx.allows('move')
      ) {
        start(input, 'message', seq, id, id, locked, { edge: found.el });
        return true;
      }
      return false;
    },
    move(input) {
      const d = drag;
      if (!d) return;
      d.at = input.at;
      const picture = ctx.picture();
      if (picture && d.kind === 'draw') {
        const over = lifelineAt(picture, d.seq, input.at, zoom());
        if (over !== d.anchor) d.left = true;
      }
      ctx.changed();
    },
    end(_input, moved) {
      const d = drag;
      if (!d) return;
      const l = moved ? landing() : null;
      clear();
      if (!moved) {
        if (d.kind === 'end') return;
        ctx.select(d.click);
        return;
      }
      if (!l) return;
      if (
        d.locked ||
        ((l.kind === 'add' || l.kind === 'end') &&
          lockedBy(doc(), l.to) !== undefined)
      ) {
        ctx.announce(ctx.labels().sequenceLocked);
        return;
      }
      if (l.kind === 'add') {
        if (refused(d.anchor, l.to)) return;
        const index = l.index;
        ctx.store.run(addMessage, { from: d.anchor, to: l.to, index });
        if (ctx.tool() === CONNECT_TOOL) ctx.setTool('select');
        return;
      }
      if (l.kind === 'end' && d.edge && d.end) {
        const [from, to] =
          d.end === 'to' ? [d.edge.from, l.to] : [l.to, d.edge.to];
        if (refused(from, to, d.edge)) return;
        ctx.store.run(reconnect, { id: d.edge.id, end: d.end, target: l.to });
        return;
      }
      if (l.kind === 'message' && d.edge) {
        ctx.store.run(moveMessage, { id: d.edge.id, index: l.index });
        return;
      }
      if (l.kind === 'lifeline')
        ctx.store.run(moveLifeline, { id: d.anchor, index: l.index });
    },
    cancel() {
      if (drag) clear();
    },
    overlay() {
      const picture = ctx.picture();
      const d = drag;
      if (!d) {
        const m = selectedMessage(picture);
        if (!m) return null;
        const handle = (end: 'from' | 'to', p: Point): EndHandle => ({
          end,
          x: p.x,
          y: p.y,
          setting: endSetting(m.edge, end),
          side: null,
          along: null,
        });
        const first = m.points[0] as Point;
        const last = m.points.at(-1) as Point;
        return {
          connect: connecting([handle('from', first), handle('to', last)]),
        };
      }
      if (d.at === d.origin) return null;
      const l = landing();
      const out: {
        connect?: ConnectOverlay;
        insert?: { from: Point; to: Point } | null;
        ghost?: Ghost | null;
      } = {};
      if (d.kind === 'lifeline') {
        const b = picture?.node(d.anchor);
        if (b)
          out.ghost = {
            box: { ...b, x: b.x + d.at.x - d.origin.x },
            d: `M0 0H${b.w}V${b.h}H0Z`,
          };
        out.insert = l?.kind === 'lifeline' ? down(d.seq, l.rule) : null;
        return out;
      }
      if (d.kind === 'message') {
        const e = d.edge && picture?.edge(d.edge.id);
        const a = e?.points[0];
        const b = e?.points.at(-1);
        if (a && b)
          out.connect = connecting(
            [],
            [
              { x: a.x, y: d.at.y },
              { x: b.x, y: d.at.y },
            ]
          );
        out.insert = l?.kind === 'message' ? across(d.seq, l.rule) : null;
        return out;
      }
      // Drawing a message, or moving an end: a level line from the
      // lifeline that stays, at the height the message will be drawn.
      const fixed = stemX(d.anchor);
      const y =
        d.kind === 'end'
          ? (picture?.edge(d.edge?.id ?? '')?.points[0]?.y ?? d.at.y)
          : d.at.y;
      if (fixed === undefined) return null;
      const target =
        l && (l.kind === 'add' || l.kind === 'end')
          ? picture?.node(l.to)
          : undefined;
      const from = { x: fixed, y };
      const to = { x: d.at.x, y: d.kind === 'end' ? y : d.at.y };
      const line =
        d.kind === 'end' && d.end === 'from' ? [to, from] : [from, to];
      out.connect = connecting(
        [],
        line,
        target ? { x: target.x, y: target.y, w: target.w, h: target.h } : null
      );
      out.insert = l?.kind === 'add' ? across(d.seq, l.rule) : null;
      return out;
    },
    cursor(t) {
      if (drag)
        return drag.kind === 'lifeline' || drag.kind === 'message'
          ? 'grabbing'
          : 'crosshair';
      if (t?.kind === 'end' && selectedMessage(ctx.picture())?.edge.id === t.id)
        return 'crosshair';
      if (t?.kind !== 'element') return null;
      const d = doc();
      const found = lookup(d, t.hit.id);
      if (!found || !sequenceOf(d, t.hit.id)) return null;
      if (found.kind === 'node' && found.el.shape === 'lifeline')
        return isConnectTool(ctx.tool()) || t.hit.part === 'stem'
          ? ctx.allows('connect')
            ? 'crosshair'
            : null
          : ctx.allows('move')
            ? 'grab'
            : null;
      if (found.kind === 'edge' && found.el.variant === 'message')
        return ctx.allows('move') ? 'grab' : null;
      return null;
    },
  };
};

/** What connecting draws for a message: its end handles, or the line
 *  being drawn, with the lifeline it reaches outlined. */
function connecting(
  ends: readonly EndHandle[],
  preview: readonly Point[] | null = null,
  target: Rect | null = null
): ConnectOverlay {
  return {
    ports: [],
    ends,
    preview,
    target,
    side: null,
    head: preview !== null,
    refused: null,
    slide: null,
  };
}
