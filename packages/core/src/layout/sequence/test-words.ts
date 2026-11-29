/* A check on drawn sequence diagrams, for tests: that none of the
   diagram's own parts is drawn through its words. The words are message
   labels, lifeline headers, notes, a fragment's title (its operator tab
   with the guard beside it) and its section labels. What may not cross
   them is an activation bar, a fragment's border or section rule, a
   destroy mark, a message's line or loop, and other words. Stems and the
   frames of groups are drawn beneath every word, which sits on a backing
   over them, so they are not counted. A bar may run under a note, a guard
   or a section label only when it is painted before them: a note is laid
   over the diagram, and a guard or a section label runs across the
   lifelines inside its fragment on a backing. Message labels, tabs and
   headers are kept clear of bars altogether. Test use only. */

import type { Geometry, Rect } from '../../geometry/types';
import type { DiagramDoc, Id, Point } from '../../model/types';
import type { Measured } from '../../svg/measure/measure';
import type { Scene } from '../../svg/scene/types';
import { DEFAULT_THEME, type Theme } from '../../theme/theme';

/** How far two things must overlap before they count as crossing, so
 *  parts that only touch along an edge do not. */
const E = 0.5;

interface Word {
  name: string;
  rect: Rect;
  /** The note or fragment the words belong to, whose own parts they may
   *  touch. */
  owner?: Id;
  /** Words painted with this element that may lie over a bar painted
   *  before it. */
  over?: Id;
}

interface Part {
  name: string;
  /** A box, or a line from `a` to `b`. */
  rect?: Rect;
  a?: Point;
  b?: Point;
  owner?: Id;
  bar?: Id;
}

function boxesCross(a: Rect, b: Rect): boolean {
  return (
    Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > E &&
    Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > E
  );
}

function lineCrosses(a: Point, b: Point, r: Rect): boolean {
  if (Math.abs(a.y - b.y) < 0.01) {
    const y = a.y;
    if (!(y > r.y + E && y < r.y + r.h - E)) return false;
    const x0 = Math.min(a.x, b.x);
    const x1 = Math.max(a.x, b.x);
    return Math.min(x1, r.x + r.w) - Math.max(x0, r.x) > E;
  }
  if (Math.abs(a.x - b.x) < 0.01) {
    const x = a.x;
    if (!(x > r.x + E && x < r.x + r.w - E)) return false;
    const y0 = Math.min(a.y, b.y);
    const y1 = Math.max(a.y, b.y);
    return Math.min(y1, r.y + r.h) - Math.max(y0, r.y) > E;
  }
  /* A slanted line: sampled. */
  for (let k = 0; k <= 32; k++) {
    const x = a.x + ((b.x - a.x) * k) / 32;
    const y = a.y + ((b.y - a.y) * k) / 32;
    if (x > r.x + E && x < r.x + r.w - E && y > r.y + E && y < r.y + r.h - E)
      return true;
  }
  return false;
}

/** Every place where a part of the sequence diagram in `doc` is drawn
 *  through its words, as sentences; empty when there is none. `measured`,
 *  `g` and `scene` are the document measured, laid out and built. */
export function wordProblems(
  doc: DiagramDoc,
  measured: Measured,
  g: Geometry,
  scene: Scene,
  theme: Theme = DEFAULT_THEME
): string[] {
  const seq = theme.sequence;
  const node = new Map(doc.nodes.map(n => [n.id, n]));
  const texts = new Map(measured.nodes.map(t => [t.id, t]));
  const messages = new Set(
    doc.edges.filter(e => e.variant === 'message').map(e => e.id)
  );
  const lifelines = new Set(
    doc.nodes.filter(n => n.shape === 'lifeline').map(n => n.id)
  );
  const paintAt = new Map<Id, number>();
  scene.items.forEach((item, i) => {
    if (item.part === 'node' && item.id !== undefined) paintAt.set(item.id, i);
  });

  const words: Word[] = [];
  const parts: Part[] = [];
  const side = (r: Rect, name: string, owner: Id) => {
    const tl = { x: r.x, y: r.y };
    const tr = { x: r.x + r.w, y: r.y };
    const bl = { x: r.x, y: r.y + r.h };
    const br = { x: r.x + r.w, y: r.y + r.h };
    for (const [a, b] of [
      [tl, tr],
      [tr, br],
      [bl, br],
      [tl, bl],
    ] as const)
      parts.push({ name: `the border of ${name}`, a, b, owner });
  };

  for (const e of g.edges) {
    if (!messages.has(e.id)) continue;
    if (e.label) {
      words.push({ name: `the label of ${e.id}`, rect: e.label });
      parts.push({ name: `the label of ${e.id}`, rect: e.label });
    }
    for (let i = 0; i + 1 < e.points.length; i++)
      parts.push({
        name: `the line of ${e.id}`,
        a: e.points[i] as Point,
        b: e.points[i + 1] as Point,
      });
  }

  for (const box of g.nodes) {
    const n = node.get(box.id);
    if (!n) continue;
    const rect: Rect = { x: box.x, y: box.y, w: box.w, h: box.h };
    if (n.shape === 'lifeline') {
      words.push({ name: `the header of ${n.id}`, rect });
      parts.push({ name: `the header of ${n.id}`, rect });
      continue;
    }
    if (n.lifeline !== undefined && lifelines.has(n.lifeline)) {
      if (n.shape === 'note') {
        words.push({ name: `note ${n.id}`, rect, over: n.id });
        parts.push({ name: `note ${n.id}`, rect, owner: n.id });
      } else if (n.messageRange)
        parts.push({ name: `bar ${n.id}`, rect, bar: n.id });
      else parts.push({ name: `mark ${n.id}`, rect });
      continue;
    }
    if (n.shape === 'note' && n.messageRange) {
      words.push({ name: `note ${n.id}`, rect, over: n.id });
      parts.push({ name: `note ${n.id}`, rect, owner: n.id });
      continue;
    }
    if (n.shape !== 'fragment' || !n.messageRange) continue;
    const t = texts.get(n.id);
    /* A fragment with no operator is a band drawn beneath everything. */
    if (!t || t.label.lines.every(l => l === '')) continue;
    side(rect, `fragment ${n.id}`, n.id);
    const right = n.style?.align === 'right';
    const at = (dx: number, w: number) =>
      right ? box.x + box.w - dx - w : box.x + dx;
    const tw = Math.min(box.w, t.label.w + 2 * seq.tabPadX + seq.tabCut);
    const th = Math.min(box.h, seq.tabHeight);
    words.push({
      name: `the tab of ${n.id}`,
      rect: { x: at(0, tw), y: box.y, w: tw, h: th },
      owner: n.id,
    });
    if (t.guard) {
      const r = {
        x: at(tw + 8 - seq.labelPad, t.guard.w + 2 * seq.labelPad),
        y: box.y + (th - t.guard.h) / 2,
        w: t.guard.w + 2 * seq.labelPad,
        h: t.guard.h,
      };
      words.push({
        name: `the guard of ${n.id}`,
        rect: r,
        owner: n.id,
        over: n.id,
      });
      parts.push({ name: `the guard of ${n.id}`, rect: r, owner: n.id });
    }
    (box.sections ?? []).forEach((y, i) => {
      parts.push({
        name: `a section rule of ${n.id}`,
        a: { x: box.x, y },
        b: { x: box.x + box.w, y },
        owner: n.id,
      });
      const l = t.branches?.[i];
      if (!l || l.lines.every(s => s === '')) return;
      const r = {
        x: at(8 - seq.labelPad, l.w + 2 * seq.labelPad),
        y: y + 2,
        w: l.w + 2 * seq.labelPad,
        h: l.h,
      };
      words.push({
        name: `section ${i} of ${n.id}`,
        rect: r,
        owner: n.id,
        over: n.id,
      });
      parts.push({ name: `section ${i} of ${n.id}`, rect: r, owner: n.id });
    });
  }

  const out: string[] = [];
  for (const w of words)
    for (const p of parts) {
      if (p.name === w.name) continue;
      if (
        p.owner !== undefined &&
        p.owner === w.owner &&
        !p.name.startsWith('the border')
      )
        continue;
      const crosses = p.rect
        ? boxesCross(p.rect, w.rect)
        : lineCrosses(p.a as Point, p.b as Point, w.rect);
      if (!crosses) continue;
      if (
        p.bar !== undefined &&
        w.over !== undefined &&
        (paintAt.get(w.over) ?? -1) > (paintAt.get(p.bar) ?? -1)
      )
        continue;
      out.push(`${p.name} crosses ${w.name}`);
    }
  return out;
}
