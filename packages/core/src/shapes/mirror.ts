/* A shape's drawing mirrored inside its box.

   A node flipped across or down draws its outline and its parts mirrored
   about the centre of its box (`flipX`, `flipY`). The mirror is worked on
   the path data itself, every command absolute and relative, so a curve
   stays a curve and an arc an arc: nothing is flattened. Text parts keep
   reading as text: only the point they hang from moves, and a flip across
   swaps the end they are anchored by. */

import type { Flips } from '../geometry/flip';
import { pathTokens } from './path-tokens';
import type { ShapeDefinition, ShapePart } from './types';

/* A number for path data, to 0.001, minus zero as 0. */
function n(v: number): string {
  const r = Math.round(v * 1000) / 1000;
  return r === 0 ? '0' : String(r);
}

/* What each argument of a command is, by its place in one set of
   arguments: `x` and `y` are coordinates, `r` an arc's rotation, `s` its
   sweep flag, and `-` anything a mirror leaves as it is. */
const ROLES: Record<string, string> = {
  M: 'xy',
  L: 'xy',
  T: 'xy',
  H: 'x',
  V: 'y',
  C: 'xyxyxy',
  S: 'xyxy',
  Q: 'xyxy',
  A: '--r-sxy',
  Z: '',
};

/**
 * Path data `d`, drawn in a box `w` by `h` with its corner at the origin,
 * mirrored about the box's centre as `flips` says: across, `x` becoming
 * `w - x`, and down, `y` becoming `h - y`. Every command is kept as it was
 * written, absolute or relative, with arcs mirrored exactly. `d` itself
 * when it mirrors nothing, and when it cannot be read.
 */
export function mirroredPath(
  d: string,
  w: number,
  h: number,
  flips: Flips | undefined
): string {
  const fx = flips?.flipX === true;
  const fy = flips?.flipY === true;
  if (!fx && !fy) return d;
  const list = pathTokens(d);
  if (!list) return d;
  // One mirror turns the drawing over, so an arc sweeps the other way and
  // its ellipse leans the other way; two are a half turn, which does
  // neither.
  const over = fx !== fy;
  let out = '';
  for (const [k, { cmd, args }] of list.entries()) {
    const roles = ROLES[cmd.toUpperCase()] ?? '';
    const lower = cmd !== cmd.toUpperCase();
    const nums = args.map((v, i) => {
      const role = roles[i % Math.max(roles.length, 1)];
      // A path's first move is from the origin, so it is absolute however
      // it is written.
      const relative = lower && !(k === 0 && i < 2);
      if (role === 'x' && fx) return relative ? -v : w - v;
      if (role === 'y' && fy) return relative ? -v : h - v;
      if (role === 'r' && over) return -v;
      if (role === 's' && over) return v === 0 ? 1 : 0;
      return v;
    });
    out += cmd + nums.map(n).join(' ');
  }
  return out;
}

/**
 * `part`, one of a shape's parts drawn in a box `w` by `h`, mirrored as
 * `mirroredPath` mirrors the outline: a path's data and a line's ends
 * mirrored, and a text part hung from its mirrored point, still upright,
 * anchored by its other end on a flip across. `part` itself when it
 * mirrors nothing.
 */
export function mirroredPart(
  part: ShapePart,
  w: number,
  h: number,
  flips: Flips | undefined
): ShapePart {
  const fx = flips?.flipX === true;
  const fy = flips?.flipY === true;
  if ((!fx && !fy) || !part) return part;
  const x = (v: number) => (fx ? w - v : v);
  const y = (v: number) => (fy ? h - v : v);
  switch (part.type) {
    case 'path':
      return typeof part.d === 'string'
        ? { ...part, d: mirroredPath(part.d, w, h, flips) }
        : part;
    case 'line':
      return {
        ...part,
        x1: x(part.x1),
        y1: y(part.y1),
        x2: x(part.x2),
        y2: y(part.y2),
      };
    case 'text': {
      const anchor = part.anchor ?? 'middle';
      const swapped =
        fx && anchor === 'start'
          ? 'end'
          : fx && anchor === 'end'
            ? 'start'
            : anchor;
      return {
        ...part,
        x: x(part.x),
        y: y(part.y),
        ...(swapped === 'middle' && part.anchor === undefined
          ? {}
          : { anchor: swapped }),
      };
    }
    default:
      return part;
  }
}

/**
 * `def` drawn mirrored as `flips` says: the same definition with its
 * outline and its parts mirrored inside the box, which the scene draws a
 * flipped node with. `def` itself when it mirrors nothing.
 */
export function mirroredShape(
  def: ShapeDefinition,
  flips: Flips | undefined
): ShapeDefinition {
  if (flips?.flipX !== true && flips?.flipY !== true) return def;
  const parts = def.parts;
  return {
    ...def,
    outline: (w, h, node, corners) =>
      mirroredPath(def.outline(w, h, node, corners), w, h, flips),
    ...(parts && {
      parts: (w, h, node, corners) =>
        parts
          .call(def, w, h, node, corners)
          .map(p => mirroredPart(p, w, h, flips)),
    }),
  };
}
