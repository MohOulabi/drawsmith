import type { DiagramNode } from '../model/types';
import { isHexColor } from '../theme/color';
import { type PathCommand, readPath } from './glyph-path';

/*
 * Icons. The engine draws no glyph of its own: a host passes an icon set to
 * `measure` as `icons`, and for every node whose icon the set has, sizing
 * keeps room for the glyph and the scene draws it. `@drawsmith/icons` makes
 * such sets; any object with this shape works.
 *
 * Without a set, or for an icon the set does not have, a node is drawn as if
 * it had no icon: no room is kept for a glyph, its label is placed by the
 * ordinary defaults, and a node whose shape is `icon` is drawn as a plain
 * rounded box with its label inside. A sequence actor (a lifeline whose
 * icon is `user`) is drawn with a built-in stick figure until a set gives
 * `user`.
 *
 * A glyph is plain data, read here before it is used: its path data must be
 * nothing but SVG path commands and numbers, and it is written back out by
 * the engine, so nothing a set holds reaches the SVG as it was given.
 */

/** One path of a glyph. */
export interface IconPath {
  /** SVG path data, in the glyph's view box. */
  d: string;
  /** `fill` fills the path; `stroke` draws its outline, with round caps and
   *  joins, and no fill. */
  paint: 'fill' | 'stroke';
  /** For `stroke`: the line width in view box units. Absent: a twelfth of
   *  the view box's larger side (2 in a 24 box). */
  strokeWidth?: number;
  /** For `fill`: `evenodd` when holes are made by direction-free overlap.
   *  Absent: SVG's default, `nonzero`. */
  fillRule?: 'evenodd';
  /** A colour the path keeps whatever the node's colour, as `#rgb` or
   *  `#rrggbb`, for sets whose terms forbid recolouring. Absent: the node's
   *  icon colour. Anything that is not a hex colour is ignored. */
  color?: string;
}

/** A glyph: paths in a view box, drawn scaled to a square. */
export interface IconGlyph {
  /** The glyph's coordinates, as an SVG `viewBox`: left, top, width,
   *  height. Width and height are greater than 0. */
  viewBox: readonly [number, number, number, number];
  /** Drawn in order, one to 64 of them. */
  paths: readonly IconPath[];
}

/** The icons a renderer can draw. */
export interface IconSet {
  /** Whether the set draws the icon named by a node's `icon`. */
  has(name: string): boolean;
  /** The glyph for a name the set has; undefined for any other. */
  get(name: string): IconGlyph | undefined;
  /** What an icon picker shows for the set. Absent: a picker names it as
   *  it likes. */
  readonly label?: string | undefined;
  /** The icon names a picker offers, in order. Absent: none are offered,
   *  though every name the set has is still drawn. */
  names?(): readonly string[];
  /** The sets this one was combined from, in order, so a picker can list
   *  them apart (`combineIcons` sets it). Drawing reads only `has` and
   *  `get`. */
  readonly sets?: readonly IconSet[] | undefined;
}

/**
 * Several icon sets as one, the first that has a name winning, so a host's
 * icons and the built-ins can be used together: what `measure`,
 * `<Diagram>`, `Canvas` and `EditorRoot` take as `icons`. The sets are kept
 * on it as `sets`, so a picker (`useIcons`) lists them apart.
 */
export function combineIcons(sets: readonly IconSet[]): IconSet {
  const find = (name: string): IconSet | undefined =>
    sets.find(s => s.has(name));
  return {
    has: name => find(name) !== undefined,
    get: name => find(name)?.get(name),
    sets,
  };
}

/** Most paths one glyph may have. */
const MAX_PATHS = 64;

/** A glyph after reading: the same data with its paths read into commands.
 *  @internal */
export interface ReadGlyph {
  viewBox: [number, number, number, number];
  paths: {
    commands: PathCommand[];
    paint: 'fill' | 'stroke';
    strokeWidth: number;
    fillRule?: 'evenodd';
    color?: string;
  }[];
}

const READ = new WeakMap<object, ReadGlyph | null>();

function readGlyph(glyph: IconGlyph): ReadGlyph | undefined {
  const vb = glyph.viewBox;
  if (!Array.isArray(vb) || vb.length !== 4) return undefined;
  const box = vb.map(Number) as [number, number, number, number];
  if (!box.every(Number.isFinite) || !(box[2] > 0) || !(box[3] > 0))
    return undefined;
  const list = glyph.paths;
  if (!Array.isArray(list) || list.length === 0 || list.length > MAX_PATHS)
    return undefined;
  const side = Math.max(box[2], box[3]);
  const paths: ReadGlyph['paths'] = [];
  for (const p of list) {
    if (p === null || typeof p !== 'object') return undefined;
    if (p.paint !== 'fill' && p.paint !== 'stroke') return undefined;
    const commands = readPath(p.d);
    if (!commands) return undefined;
    const sw = Number(p.strokeWidth ?? side / 12);
    const out: ReadGlyph['paths'][number] = {
      commands,
      paint: p.paint,
      strokeWidth: Number.isFinite(sw) && sw > 0 && sw <= side ? sw : side / 12,
    };
    if (p.fillRule === 'evenodd') out.fillRule = 'evenodd';
    if (typeof p.color === 'string' && isHexColor(p.color)) out.color = p.color;
    paths.push(out);
  }
  return { viewBox: box, paths };
}

/**
 * The glyph `icons` gives for `name`, read and checked, or undefined when
 * the set does not have it or what it gives cannot be drawn. A set that
 * throws is treated as not having the icon. Each glyph object is read once.
 */
export function glyphFor(
  icons: IconSet | undefined,
  name: string | undefined
): ReadGlyph | undefined {
  if (!icons || name === undefined) return undefined;
  let glyph: IconGlyph | undefined;
  try {
    if (!icons.has(name)) return undefined;
    glyph = icons.get(name);
  } catch {
    return undefined;
  }
  if (glyph === null || typeof glyph !== 'object') return undefined;
  let read = READ.get(glyph);
  if (read === undefined) {
    read = readGlyph(glyph) ?? null;
    READ.set(glyph, read);
  }
  return read ?? undefined;
}

/** Whether `node`'s icon is drawn: it names one and `icons` gives a glyph
 *  for it that can be drawn.
 *  @internal */
export function drawsIcon(node: DiagramNode, icons?: IconSet): boolean {
  return glyphFor(icons, node.icon) !== undefined;
}

/** The shape drawn in place of `icon` while its glyph cannot be drawn. */
export const ICON_STAND_IN = 'round';

/** The icon Mermaid's `actor` is imported with. */
export const ACTOR_ICON = 'user';

/**
 * Whether a lifeline is drawn as an actor: its icon is `user`. An actor has
 * no box: a head above its name, which is the set's `user` glyph when the
 * set has one and a built-in stick figure otherwise. Sizing keeps the same
 * room above the name either way.
 */
export function drawsActorMark(node: DiagramNode, shape: string): boolean {
  return shape === 'lifeline' && node.icon === ACTOR_ICON;
}
