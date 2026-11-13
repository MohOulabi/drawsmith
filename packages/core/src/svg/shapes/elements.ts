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

/** A path. */
export interface SvgPath {
  type: 'path';
  d: string;
  fill: string;
  stroke: string;
  strokeWidth?: number;
  strokeLinejoin?: 'round';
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
  /** Absent: 1.6. */
  strokeWidth?: number;
}

const RECT = BUILTIN_DEFINITIONS[0] as ShapeDefinition;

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
        },
      ];
    case 'line':
      return [
        { type: 'path', d, fill: 'none', stroke: s.stroke, strokeWidth: sw },
      ];
    case 'ink':
      return [
        { type: 'path', d, fill: s.stroke, stroke: s.stroke, strokeWidth: sw },
      ];
    case 'solid':
      return [{ type: 'path', d, fill: s.stroke, stroke: 'none' }];
    default:
      return [];
  }
}

function partElements(part: ShapePart, s: ShapeStyle): SvgElement[] {
  switch (part?.type) {
    case 'path':
      return typeof part.d === 'string'
        ? paintPath(part.d, part.paint ?? 'line', s)
        : [];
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
        },
      ];
    case 'text':
      return [
        {
          type: 'text',
          x: part.x,
          y: part.y,
          fill: s.stroke,
          fontSize: part.size ?? 12,
          textAnchor: part.anchor ?? 'middle',
          className: 'drawsmith-shape-text',
          text: String(part.text),
        },
      ];
    default:
      return [];
  }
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
  const out: SvgElement[] = paintPath(outline, def.outlinePaint ?? 'body', s);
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
