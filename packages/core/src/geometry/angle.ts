/* How far a node is turned, and where that puts its box.

   A node's box (`x`, `y`, `w`, `h`) is the box before turning; its `angle`
   turns it clockwise as drawn, in degrees, about the box's centre. Every
   reader that needs a turned box asks here, so the mathematics is written
   once.

   `cosSin` uses no `Math.sin` or `Math.cos`, which may differ in the last
   bit between engines: the angle is reduced in whole hundredths of a degree
   to at most an eighth of a turn, and two fixed polynomials are worked out
   with `+` and `*` alone, which IEEE fixes to the bit. So a turned box is
   the same to the last bit in every engine, as drawing and layout need. */

import type { Point, Side } from '../model/types';
import type { OutlinePolygon } from '../shapes/outline';
import type { Rect } from './types';

/** A box and how far it is turned about its centre, in degrees clockwise.
 *  Absent: not turned. @internal */
export type Rotated = Rect & { angle?: number };

/* `n` rounded to 0.01, minus zero as 0: the rule `roundPx` and the
   drawing's `round2` follow for a finite number, written here so that this
   file imports no code. */
function round2(n: number): number {
  return Math.round(n * 100) / 100 + 0;
}

/** `v` degrees brought into 0 up to but not 360, to 0.01. 360 and minus
 *  zero become 0, and so does a value that is not a finite number.
 *  @internal */
export function normalAngle(v: number): number {
  if (!Number.isFinite(v)) return 0;
  const a = round2(((v % 360) + 360) % 360);
  return a >= 360 || a === 0 ? 0 : a;
}

/* Radians in one hundredth of a degree: pi / 18000. */
const HUNDREDTH = 0.00017453292519943294;

/* 1 / n! for the terms of the two series. */
const F2 = 0.5;
const F3 = 0.16666666666666666;
const F4 = 0.041666666666666664;
const F5 = 0.008333333333333333;
const F6 = 0.001388888888888889;
const F7 = 0.0001984126984126984;
const F8 = 0.0000248015873015873;
const F9 = 0.0000027557319223985893;
const F10 = 2.755731922398589e-7;
const F11 = 2.505210838544172e-8;
const F12 = 2.08767569878681e-9;
const F13 = 1.6059043836821613e-10;
const F14 = 1.1470745597729725e-11;
const F15 = 7.647163731819816e-13;
const F16 = 4.779477332387385e-14;
const F17 = 2.8114572543455206e-15;
const F18 = 1.5619206968586225e-16;

/* cos and sin of `t` hundredths of a degree, for t from 0 to 4500: the
   series to x^18 and x^17, whose next terms are below 1e-18 there. */
function eighth(t: number): [number, number] {
  if (t === 4500) return [Math.SQRT1_2, Math.SQRT1_2];
  const x = t * HUNDREDTH;
  const x2 = x * x;
  const cos =
    1 +
    x2 *
      (-F2 +
        x2 *
          (F4 +
            x2 *
              (-F6 +
                x2 *
                  (F8 +
                    x2 *
                      (-F10 +
                        x2 * (F12 + x2 * (-F14 + x2 * (F16 + x2 * -F18))))))));
  const sin =
    x *
    (1 +
      x2 *
        (-F3 +
          x2 *
            (F5 +
              x2 *
                (-F7 +
                  x2 *
                    (F9 +
                      x2 * (-F11 + x2 * (F13 + x2 * (-F15 + x2 * F17))))))));
  return [cos, sin];
}

const COS_SIN = new Map<number, readonly [number, number]>();

/** The cosine and sine of `angle` degrees, the same to the last bit in
 *  every engine. The angle is taken through `normalAngle` first; quarter
 *  turns give exact 0, 1 and -1, never minus zero. @internal */
export function cosSin(angle: number): readonly [cos: number, sin: number] {
  const t = Math.round(normalAngle(angle) * 100);
  const known = COS_SIN.get(t);
  if (known) return known;
  const quarter = Math.floor(t / 9000);
  const r = t - quarter * 9000;
  let c: number;
  let s: number;
  if (r <= 4500) [c, s] = eighth(r);
  else [s, c] = eighth(9000 - r);
  let out: readonly [number, number];
  if (quarter === 0) out = [c, s];
  else if (quarter === 1) out = [-s + 0, c];
  else if (quarter === 2) out = [-c + 0, -s + 0];
  else out = [s, -c + 0];
  COS_SIN.set(t, out);
  return out;
}

/** True when `box` is turned by more than nothing. */
function turned(box: Rotated): boolean {
  return box.angle !== undefined && normalAngle(box.angle) !== 0;
}

/** The sides in the order a clockwise quarter turn takes one to the next. */
const CLOCKWISE: readonly Side[] = ['top', 'right', 'bottom', 'left'];

/**
 * The page side that `side`, a side of a box's own frame, faces once the
 * box is turned by `angle` degrees: the page side within 45 degrees of
 * its outward direction, worked out in whole hundredths of a degree so
 * that every engine agrees. From exactly 45 degrees past a side, the next
 * side clockwise. `side` itself at no angle.
 * @internal
 */
export function facingSide(side: Side, angle: number | undefined): Side {
  if (angle === undefined) return side;
  const h = Math.round(normalAngle(angle) * 100);
  if (h === 0) return side;
  const quarters = Math.floor((h + 4500) / 9000) % 4;
  return CLOCKWISE[(CLOCKWISE.indexOf(side) + quarters) % 4] as Side;
}

/** Whether `box` is turned by more than nothing. @internal */
export function isTurned(box: Rotated): boolean {
  return turned(box);
}

/** `v`, a direction in the box's own frame, as a direction on the page.
 *  @internal */
export function turnedWay(box: Rotated, v: Point): Point {
  if (!turned(box)) return { x: v.x, y: v.y };
  const [c, s] = cosSin(box.angle as number);
  return { x: c * v.x - s * v.y, y: s * v.x + c * v.y };
}

/** `p`, a point in the box's own frame (the box before turning), where it
 *  is drawn on the page. @internal */
export function toPage(box: Rotated, p: Point): Point {
  if (!turned(box)) return { x: p.x, y: p.y };
  const [c, s] = cosSin(box.angle as number);
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const dx = p.x - cx;
  const dy = p.y - cy;
  return { x: cx + c * dx - s * dy, y: cy + s * dx + c * dy };
}

/** `p`, a point on the page, in the box's own frame: the inverse of
 *  `toPage`. @internal */
export function toOwn(box: Rotated, p: Point): Point {
  if (!turned(box)) return { x: p.x, y: p.y };
  const [c, s] = cosSin(box.angle as number);
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const dx = p.x - cx;
  const dy = p.y - cy;
  return { x: cx + c * dx + s * dy, y: cy - s * dx + c * dy };
}

/** `polys`, polygons in canvas units placed on `box` as if it were not
 *  turned, as drawn: each point turned about the box's centre. Given back
 *  as they are when the box is not turned. */
export function rotatedPolygons(
  polys: OutlinePolygon[],
  box: Rotated
): OutlinePolygon[] {
  if (!turned(box)) return polys;
  const [c, s] = cosSin(box.angle as number);
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  return polys.map(poly =>
    poly.map(p => {
      const dx = p.x - cx;
      const dy = p.y - cy;
      return { x: cx + c * dx - s * dy, y: cy + s * dx + c * dy };
    })
  );
}

/** The four corners of the box as drawn, in the order of its own corners:
 *  top left, top right, bottom right, bottom left. @internal */
export function rotatedCorners(box: Rotated): [Point, Point, Point, Point] {
  const { x, y, w, h } = box;
  return [
    toPage(box, { x, y }),
    toPage(box, { x: x + w, y }),
    toPage(box, { x: x + w, y: y + h }),
    toPage(box, { x, y: y + h }),
  ];
}

/** The page-aligned box the turned box fits in, rounded to 0.01: the
 *  bounds. An unturned box is given back as it is, the same object.
 *  @internal */
export function rotatedBounds<T extends Rotated>(box: T): T | Rect {
  if (!turned(box)) return box;
  const [c, s] = cosSin(box.angle as number);
  const hw = (Math.abs(c) * box.w + Math.abs(s) * box.h) / 2;
  const hh = (Math.abs(s) * box.w + Math.abs(c) * box.h) / 2;
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const x = round2(cx - hw);
  const y = round2(cy - hh);
  return { x, y, w: round2(cx + hw) - x, h: round2(cy + hh) - y };
}

/** `box` read by what it covers on the page: a turned box as a copy at its
 *  bounds with no angle, any other as the same object. @internal */
export function withBounds<T extends Rotated>(box: T): T {
  if (!turned(box)) return box;
  const { angle: _angle, ...plain } = box;
  return { ...plain, ...rotatedBounds(box) } as T;
}

/** Whether two boxes are drawn the same: the same place, size and angle,
 *  an absent angle counting as 0. @internal */
export function sameBox(a: Rotated, b: Rotated): boolean {
  return (
    a.x === b.x &&
    a.y === b.y &&
    a.w === b.w &&
    a.h === b.h &&
    normalAngle(a.angle ?? 0) === normalAngle(b.angle ?? 0)
  );
}

/**
 * The box to store for a turned box resized in its own frame. `own` is the
 * new box worked out as if `box` were not turned and had its top left
 * corner at the origin (so a box that keeps its size and place is
 * `{ x: 0, y: 0, w: box.w, h: box.h }`). The result has `own`'s size and
 * the place that draws it, turned by the same angle about its own centre,
 * exactly where `own` lies in the turned frame of `box`: whatever `own`
 * held still stays still on the page. Places are rounded to 0.01; the
 * angle is kept as it is.
 * @internal
 */
export function resizedAbout<T extends Rotated>(box: T, own: Rect): T {
  const m = toPage(box, {
    x: box.x + own.x + own.w / 2,
    y: box.y + own.y + own.h / 2,
  });
  return {
    ...box,
    x: round2(m.x - own.w / 2),
    y: round2(m.y - own.h / 2),
    w: own.w,
    h: own.h,
  };
}
