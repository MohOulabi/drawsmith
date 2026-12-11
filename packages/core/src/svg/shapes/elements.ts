import type { DiagramNode } from '../../model';
import { BUILTIN_DEFINITIONS } from '../../shapes/builtins';
import { isClosedPath } from '../../shapes/check';
import { num } from '../../shapes/path';
import type {
  ShapeBox,
  ShapeDefinition,
  ShapePaint,
  ShapePart,
} from '../../shapes/types';

/*
 * A shape as a small tree of plain records, ready to draw. Each record's
 * `type` is its SVG tag and its other keys are attribute names as React
 * spells them, so a React renderer maps a record to an element without
 * knowing the shape, and `shapeSvg` serialises the same records, so the two
 * can never drift.
 */

/** One SVG path a shape is drawn with, filled and stroked as its fields say. */
export interface SvgPath {
  type: 'path';
  d: string;
  fill: string;
  stroke: string;
  strokeWidth?: number;
  /** The outline's dash pattern. Absent: solid. */
  strokeDasharray?: string;
  strokeLinejoin?: 'round';
  /** Which pieces of the node this is, for a mark's style; see
   *  `MarkPiece`. */
  'data-drawsmith-piece'?: string;
  /** How opaque this part is drawn, from 0 to 1. Absent: 1. */
  opacity?: number;
}

/** A straight line. */
export interface SvgLine {
  type: 'line';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  stroke: string;
  strokeWidth?: number;
  /** Which pieces of the node this is, for a mark's style; see
   *  `MarkPiece`. */
  'data-drawsmith-piece'?: string;
  /** How opaque this part is drawn, from 0 to 1. Absent: 1. */
  opacity?: number;
}

/** A run of text. */
export interface SvgText {
  type: 'text';
  x: number;
  y: number;
  fill: string;
  fontSize: number;
  textAnchor: 'start' | 'middle' | 'end';
  className: string;
  /** Which pieces of the node this is, for a mark's style; see
   *  `MarkPiece`. */
  'data-drawsmith-piece'?: string;
  /** How opaque this part is drawn, from 0 to 1. Absent: 1. */
  opacity?: number;
  text: string;
}

/** A group, placed by a translation. */
export interface SvgGroup {
  type: 'g';
  className: string;
  'data-drawsmith-shape': string;
  transform: string;
  children: SvgElement[];
}

/** Any record in a shape's tree. */
export type SvgElement = SvgPath | SvgLine | SvgText | SvgGroup;

/** The node's colours, already resolved (usually to `var(--drawsmith-…)`). */
export interface ShapeStyle {
  fill: string;
  stroke: string;
  /** Outline and parts thickness. Absent: 1.6, the default theme's. */
  strokeWidth?: number;
  /** The outline's dash pattern, as `stroke-dasharray`, on the outline
   *  and on the parts painted as the body; the other parts stay solid.
   *  Absent: solid. */
  dash?: string;
  /** Size of a text part that gives none. Absent: 12, the default
   *  theme's. */
  textSize?: number;
}

const RECT = BUILTIN_DEFINITIONS[0] as ShapeDefinition;

/** `paths` with the style's dash on each that is stroked. */
function dashed(paths: SvgPath[], s: ShapeStyle): SvgPath[] {
  if (s.dash)
    for (const el of paths)
      if (el.stroke !== 'none') el.strokeDasharray = s.dash;
  return paths;
}

function paintPath(d: string, paint: ShapePaint, s: ShapeStyle): SvgPath[] {
  const sw = s.strokeWidth ?? 1.6;
  switch (paint) {
    case 'body':
      return [
        {
          type: 'path',
          d,
          fill: s.fill,
          stroke: s.stroke,
          strokeWidth: sw,
          strokeLinejoin: 'round',
          'data-drawsmith-piece': 'outline',
        },
      ];
    case 'line':
      return [
        {
          type: 'path',
          d,
          fill: 'none',
          stroke: s.stroke,
          strokeWidth: sw,
          'data-drawsmith-piece': 'line',
        },
      ];
    case 'ink':
      return [
        {
          type: 'path',
          d,
          fill: s.stroke,
          stroke: s.stroke,
          strokeWidth: sw,
          'data-drawsmith-piece': 'line solid',
        },
      ];
    case 'solid':
      return [
        {
          type: 'path',
          d,
          fill: s.stroke,
          stroke: 'none',
          'data-drawsmith-piece': 'solid',
        },
      ];
    default:
      return [];
  }
}

/** A part's records as painted, before its own opacity. */
function paintPart(part: ShapePart, s: ShapeStyle): SvgElement[] {
  switch (part?.type) {
    case 'path': {
      if (typeof part.d !== 'string') return [];
      const paint = part.paint ?? 'line';
      // A part painted as the body is outline, as a shape drawn in layers
      // or an open cup is.
      const paths = paintPath(part.d, paint, s);
      return paint === 'body' ? dashed(paths, s) : paths;
    }
    case 'line':
      return [
        {
          type: 'line',
          x1: part.x1,
          y1: part.y1,
          x2: part.x2,
          y2: part.y2,
          stroke: s.stroke,
          strokeWidth: s.strokeWidth ?? 1.6,
          'data-drawsmith-piece': 'line',
        },
      ];
    case 'text':
      return [
        {
          type: 'text',
          x: part.x,
          y: part.y,
          fill: s.stroke,
          fontSize: part.size ?? s.textSize ?? 12,
          textAnchor: part.anchor ?? 'middle',
          className: 'drawsmith-shape-text',
          'data-drawsmith-piece': 'solid',
          text: String(part.text),
        },
      ];
    default:
      return [];
  }
}

/** A part's records, each at the part's `opacity` when it gives one below
 *  1. A value that is not a number from 0 to 1 is read as absent. */
function partElements(part: ShapePart, s: ShapeStyle): SvgElement[] {
  const out = paintPart(part, s);
  const opacity = part?.opacity;
  if (typeof opacity === 'number' && opacity >= 0 && opacity < 1)
    for (const el of out) (el as SvgPath).opacity = opacity;
  return out;
}

function draw(
  def: ShapeDefinition,
  node: DiagramNode,
  w: number,
  h: number,
  s: ShapeStyle
): SvgElement[] {
  const outline = def.outline(w, h, node);
  if (!isClosedPath(outline)) throw new Error('bad outline');
  const out: SvgElement[] = dashed(
    paintPath(outline, def.outlinePaint ?? 'body', s),
    s
  );
  for (const part of def.parts?.(w, h, node) ?? [])
    out.push(...partElements(part, s));
  return out;
}

/**
 * The shape of `node`, drawn by `definition` at `box` (canvas units), as
 * plain records: a group translated to the box, holding the outline and then
 * the parts. Never throws: a host definition that throws or returns a broken
 * outline is drawn as `rect` instead.
 */
export function shapeElements(
  definition: ShapeDefinition,
  node: DiagramNode,
  box: ShapeBox,
  style: ShapeStyle
): SvgGroup {
  let children: SvgElement[];
  try {
    children = draw(definition, node, box.w, box.h, style);
  } catch {
    children = draw(RECT, node, box.w, box.h, style);
  }
  return {
    type: 'g',
    className: 'drawsmith-shape',
    'data-drawsmith-shape': definition.name,
    transform: `translate(${num(box.x)} ${num(box.y)})`,
    children,
  };
}

/** A shape drawn small: see `shapePreview`. */
export interface ShapePreview {
  /** The shape's default size, the box the records are drawn in. */
  w: number;
  h: number;
  /** `0 0 w h`: an `<svg>` with this viewBox and the width and height
   *  wanted scales the drawing to fit. */
  viewBox: string;
  /** The outline as path data, the same the scene draws for a node of
   *  the shape at its default size. */
  outline: string;
  /** The outline and the parts, as `shapeElements` draws them for that
   *  node: draw them with `vector-effect: non-scaling-stroke`, so lines
   *  keep the stroke width given however small the picture is. */
  elements: SvgElement[];
}

/**
 * A small picture of a shape that cannot disagree with the node it adds:
 * the scene's own records for a node of the shape at its default size, at
 * 0,0, with that size as the viewBox. Pass a definition from the registry
 * the canvas draws with (`withCorners(shapes, theme.node.radii)`), so its
 * corners are the theme's.
 */
export function shapePreview(
  definition: ShapeDefinition,
  style: ShapeStyle
): ShapePreview {
  const { w, h } = definition.size;
  const node = { id: '', shape: definition.name } as DiagramNode;
  const { children } = shapeElements(
    definition,
    node,
    { x: 0, y: 0, w, h },
    style
  );
  let outline: string;
  try {
    outline = definition.outline(w, h, node);
  } catch {
    outline = '';
  }
  return {
    w,
    h,
    viewBox: `0 0 ${num(w)} ${num(h)}`,
    outline: isClosedPath(outline) ? outline : RECT.outline(w, h, node),
    elements: children,
  };
}
