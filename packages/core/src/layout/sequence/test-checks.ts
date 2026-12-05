/* Checks on laid-out sequence diagrams, for tests: what must hold for any
   sequence document, whatever its content. Each returns a list of
   problems, empty when all is well, so a failing test says what broke. */

import type { Geometry, NodeBox, Rect, Sizes } from '../../geometry/types';
import type { DiagramDoc, Id, Point } from '../../model/types';
import { overlaps } from '../test-checks';
import { SECTION_H, TAB_H, TAB_W, TEXT_INSET } from './metrics';
import { spanOf } from './model';

const SLACK = 0.02;

function within(outer: Rect, inner: Rect): boolean {
  return (
    inner.x >= outer.x - SLACK &&
    inner.y >= outer.y - SLACK &&
    inner.x + inner.w <= outer.x + outer.w + SLACK &&
    inner.y + inner.h <= outer.y + outer.h + SLACK
  );
}

function near(a: number, b: number): boolean {
  return Math.abs(a - b) <= SLACK;
}

/** Least room between a fragment's side and a lifeline's stem. */
const SIDE_CLEAR = 8;

/** Whether a person pulled some lifeline or message closer than layout
 *  puts it, or moved a header up or down: then two messages may be level,
 *  and headers, notes and labels may meet, by the person's choice. */
function spacedTight(doc: DiagramDoc): boolean {
  return (
    doc.nodes.some(n => (n.room ?? 0) < 0 || n.drop !== undefined) ||
    doc.edges.some(e => (e.room ?? 0) < 0)
  );
}

/** Every problem in the geometry `g` of the sequence document `doc`. With
 *  `placed`, positions are the author's and may be anywhere, so only the
 *  checks that hold for any positions are made. With `sizes`, the measured
 *  guards and section labels are checked too. A document a person spaced
 *  closer than layout would (`room` below none, or a `drop`) is not held
 *  to headers and labels kept apart, and its messages may be level, never
 *  out of order. */
export function sequenceProblems(
  doc: DiagramDoc,
  g: Geometry,
  placed = false,
  sizes?: Sizes
): string[] {
  const measured = new Map((sizes?.nodes ?? []).map(n => [n.id, n]));
  const out: string[] = [];
  const tight = spacedTight(doc);
  const box = new Map<Id, NodeBox>(g.nodes.map(n => [n.id, n]));
  const node = new Map(doc.nodes.map(n => [n.id, n]));
  const path = new Map(g.edges.map(e => [e.id, e]));
  const kind = (id: Id) => node.get(id)?.shape;

  /* Numbers. */
  const rects: [string, Rect][] = [
    ...g.nodes.map(n => [`node ${n.id}`, n] as [string, Rect]),
    ...g.groups.map(x => [`group ${x.id}`, x] as [string, Rect]),
  ];
  for (const e of g.edges)
    if (e.label) rects.push([`label of ${e.id}`, e.label]);
  for (const [name, r] of rects) {
    const vs = [r.x, r.y, r.w, r.h];
    if (vs.some(v => !Number.isFinite(v))) out.push(`${name} has a non-number`);
    if (r.w < 0 || r.h < 0) out.push(`${name} has a negative size`);
    if (!placed && (r.x < -SLACK || r.y < -SLACK))
      out.push(`${name} is at a negative position`);
  }
  for (const n of g.nodes) {
    if (n.stem !== undefined && !(n.stem >= 0))
      out.push(`node ${n.id} has a bad stem`);
    for (const y of n.sections ?? [])
      if (!Number.isFinite(y)) out.push(`node ${n.id} has a bad section`);
  }
  for (const e of g.edges)
    if (e.points.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.y)))
      out.push(`edge ${e.id} has a non-number`);

  /* Headers. */
  const heads = g.nodes.filter(n => kind(n.id) === 'lifeline');
  for (let i = 0; i < heads.length && !tight; i++)
    for (let j = i + 1; j < heads.length; j++)
      if (overlaps(heads[i] as Rect, heads[j] as Rect))
        out.push(`headers ${heads[i]?.id} and ${heads[j]?.id} overlap`);

  /* Rows in time order. */
  const messages = doc.edges.filter(e => e.variant === 'message');
  const count = messages.length;
  let last = Number.NEGATIVE_INFINITY;
  let lastId = '';
  const drawn = messages.filter(
    e =>
      path.has(e.id) && kind(e.from) === 'lifeline' && kind(e.to) === 'lifeline'
  );
  for (const e of drawn) {
    const y = path.get(e.id)?.points[0]?.y ?? Number.NaN;
    if (!placed && !(y > last || (tight && y >= last)))
      out.push(`message ${e.id} is not below message ${lastId}`);
    last = y;
    lastId = e.id;
  }

  /* Each message: horizontal, ends on its lifelines, label above it. */
  const stemX = (id: Id) => {
    const b = box.get(id);
    return b ? b.x + b.w / 2 : Number.NaN;
  };
  const onLifeline = (id: Id, p: Point): boolean => {
    const head = box.get(id);
    if (!head) return false;
    if (near(p.x, stemX(id))) return true;
    const inY = (r: Rect) => p.y >= r.y - SLACK && p.y <= r.y + r.h + SLACK;
    if (inY(head) && (near(p.x, head.x) || near(p.x, head.x + head.w)))
      return true;
    return doc.nodes.some(n => {
      const b = box.get(n.id);
      return (
        n.lifeline === id &&
        n.messageRange !== undefined &&
        b !== undefined &&
        inY(b) &&
        (near(p.x, b.x) || near(p.x, b.x + b.w))
      );
    });
  };
  const labels: [string, Rect][] = [];
  for (const e of drawn) {
    const pth = path.get(e.id);
    if (!pth) continue;
    const first = pth.points[0] as Point;
    const end = pth.points[pth.points.length - 1] as Point;
    if (!onLifeline(e.from, first))
      out.push(`message ${e.id} does not start on ${e.from}`);
    if (!onLifeline(e.to, end))
      out.push(`message ${e.id} does not end on ${e.to}`);
    if (e.from !== e.to && !near(first.y, end.y))
      out.push(`message ${e.id} is not level`);
    const l = pth.label;
    if (!l) continue;
    labels.push([`label of ${e.id}`, l]);
    if (l.y + l.h > first.y + SLACK)
      out.push(`label of ${e.id} is not above its line`);
    if (e.from !== e.to && !tight) {
      const x0 = Math.min(first.x, end.x);
      const x1 = Math.max(first.x, end.x);
      if (l.x < x0 - SLACK || l.x + l.w > x1 + SLACK)
        out.push(`label of ${e.id} is wider than its line`);
    }
  }

  /* Labels against labels, headers, notes, fragment tabs and section
     labels. */
  const avoid: [string, Rect][] = [...labels];
  for (const h of heads) avoid.push([`header ${h.id}`, h]);
  const notes = g.nodes.filter(n => kind(n.id) === 'note');
  for (const n of notes) avoid.push([`note ${n.id}`, n]);
  const frags = g.nodes.filter(n => kind(n.id) === 'fragment');
  for (const f of frags) {
    /* A fragment with no operator is a highlighted band, with no tab. */
    if (node.get(f.id)?.label)
      avoid.push([`tab of ${f.id}`, { x: f.x, y: f.y, w: f.w, h: TAB_H }]);
    const m = measured.get(f.id);
    (f.sections ?? []).forEach((y, i) => {
      const h = Math.max(SECTION_H, (m?.sections?.[i]?.h ?? 0) + 2);
      avoid.push([`section of ${f.id}`, { x: f.x, y, w: f.w, h }]);
      const w = m?.sections?.[i]?.w;
      if (w !== undefined && f.w + SLACK < w + 2 * TEXT_INSET)
        out.push(`fragment ${f.id} is narrower than section label ${i}`);
    });
    if (
      node.get(f.id)?.label &&
      m?.guard &&
      f.w + SLACK < TAB_W + 2 * TEXT_INSET + m.guard.w
    )
      out.push(`fragment ${f.id} is narrower than its tab and guard`);
    if (!placed)
      for (const h of heads) {
        const x = h.x + h.w / 2;
        for (const side of [f.x, f.x + f.w])
          if (Math.abs(side - x) < SIDE_CLEAR)
            out.push(`a side of fragment ${f.id} is on the stem of ${h.id}`);
      }
  }
  for (const [name, l] of tight ? [] : labels)
    for (const [other, r] of avoid)
      if (
        other !== name &&
        overlaps(l, r) &&
        (other.startsWith('label') ? name < other : true)
      )
        out.push(`${name} overlaps ${other}`);

  /* Fragments hold their rows and lifelines, and nest. */
  const fragNodes = doc.nodes.filter(
    n => n.shape === 'fragment' && n.messageRange && box.has(n.id)
  );
  for (const f of fragNodes) {
    const b = box.get(f.id) as NodeBox;
    const span = spanOf(f.messageRange as { from: number; to: number }, count);
    for (let i = span.from; i <= span.to && i < count; i++) {
      const e = messages[i];
      const pth = e && path.get(e.id);
      if (!e || !pth || !drawn.includes(e)) continue;
      for (const p of pth.points)
        if (
          p.x < b.x - SLACK ||
          p.x > b.x + b.w + SLACK ||
          (!placed && (p.y < b.y + TAB_H || p.y > b.y + b.h))
        )
          out.push(`fragment ${f.id} does not hold message ${e.id}`);
      if (pth.label && !within(b, pth.label))
        out.push(`fragment ${f.id} does not hold the label of ${e.id}`);
      for (const id of [e.from, e.to]) {
        const x = stemX(id);
        if (x < b.x || x > b.x + b.w)
          out.push(`fragment ${f.id} does not hold lifeline ${id}`);
      }
    }
    for (const o of fragNodes) {
      if (o === f) continue;
      const os = spanOf(o.messageRange as { from: number; to: number }, count);
      const holds =
        span.from <= os.from &&
        os.to <= span.to &&
        (span.from < os.from ||
          os.to < span.to ||
          doc.nodes.indexOf(f) < doc.nodes.indexOf(o));
      if (holds && !within(b, box.get(o.id) as Rect))
        out.push(`fragment ${o.id} is not inside ${f.id}`);
    }
  }

  /* Notes overlap nothing: no other node but the fragments around them and
     the activation bars of the lifelines they are over (a note over a
     lifeline covers its stem, and a bar on it), no label, no message
     line. */
  for (const n of notes) {
    for (const o of g.nodes) {
      if (o.id === n.id || !overlaps(n, o)) continue;
      if (kind(o.id) === 'fragment' && within(o, n)) continue;
      const pinned = node.get(o.id);
      if (pinned?.lifeline !== undefined && pinned.messageRange) continue;
      // A header a person dropped may sit over anything.
      if (tight && kind(o.id) === 'lifeline') continue;
      out.push(`note ${n.id} overlaps node ${o.id}`);
    }
    for (const [name, l] of tight ? [] : labels)
      if (overlaps(n, l)) out.push(`note ${n.id} overlaps ${name}`);
    for (const e of drawn) {
      const pts = path.get(e.id)?.points ?? [];
      for (let i = 0; i + 1 < pts.length; i++) {
        const a = pts[i] as Point;
        const c = pts[i + 1] as Point;
        const seg = {
          x: Math.min(a.x, c.x),
          y: Math.min(a.y, c.y),
          w: Math.abs(a.x - c.x) || 0.1,
          h: Math.abs(a.y - c.y) || 0.1,
        };
        if (overlaps(n, seg, 0))
          out.push(`note ${n.id} covers message ${e.id}`);
      }
    }
  }
  return out;
}
