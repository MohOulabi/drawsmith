import type { Rect, Size } from '../geometry/types';
import type { BuiltinShape, DiagramNode, Side } from '../model';
import type { ShapeCorners } from './corners';

/** A width and a height in canvas units: the same record as `Size`. */
export type ShapeSize = Size;

/** A rectangle in canvas units, the same record as `Rect`. Inside a
 *  definition it is in the node's own coordinates, with the box's top-left
 *  corner at 0,0. */
export type ShapeBox = Rect;

/**
 * How a part is painted, in terms of the node's two colours, so a definition
 * never names a colour and every theme applies.
 *
 * - `body`: the node's fill, outlined in its stroke colour.
 * - `line`: no fill, stroked; rules and fold lines.
 * - `ink`: filled and stroked in the stroke colour; a solid bar.
 * - `solid`: filled in the stroke colour, no outline; a dot.
 * - `none`: not drawn (only for the outline).
 */
export type ShapePaint = 'body' | 'line' | 'ink' | 'solid' | 'none';

/**
 * A static piece of drawing that belongs to the shape, in the node's own
 * coordinates. Each kind takes `opacity`, how opaque the part is drawn,
 * from 0 to 1: a tinted band, a faint rule. It is the part's own, on top of
 * the node's `style.opacity`, which fades the whole node. Absent, or not a
 * number from 0 to 1: 1.
 *
 * A path or a line may also take `name`, which makes it a part a press
 * finds: the node is hit on it, outside the outline too, and hit testing
 * reports the name (`Hit.shapePart`), so a kind's move whose `grip` is the
 * name starts there (a person's line under their name, a handle drawn in
 * the shape). Absent: the part is only drawn, and a press on it outside
 * the outline finds nothing of the node.
 */
export type ShapePart =
  | {
      type: 'path';
      /** SVG path data. */
      d: string;
      /** Absent: `line`. */
      paint?: ShapePaint;
      /** How opaque the part is drawn, from 0 to 1. Absent: 1. */
      opacity?: number;
      /** The name a press on it is reported by. Absent: none. */
      name?: string;
    }
  | {
      type: 'line';
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      /** How opaque the part is drawn, from 0 to 1. Absent: 1. */
      opacity?: number;
      /** The name a press on it is reported by. Absent: none. */
      name?: string;
    }
  | {
      type: 'text';
      x: number;
      y: number;
      /** Plain text, drawn in the stroke colour. */
      text: string;
      /** Font size in canvas units. Absent: 12. */
      size?: number;
      /** Absent: `middle`. */
      anchor?: 'start' | 'middle' | 'end';
      /** How opaque the part is drawn, from 0 to 1. Absent: 1. */
      opacity?: number;
    };

/**
 * A named place where an edge can attach, declared by a shape. An edge names
 * it in `fromPort` or `toPort`.
 */
export interface ShapePort {
  /** 1 to 64 letters, digits, `_`, `.` or `-`, not starting with `.` or `-`;
   *  never a side name or `auto`, in any case. */
  name: string;
  /** Position across the box, from 0 (left edge) to 1 (right edge). Put it on
   *  the outline. */
  x: number;
  /** Position down the box, from 0 (top edge) to 1 (bottom edge). */
  y: number;
  /** The direction an edge should leave in. Absent: the router chooses. */
  dir?: Side;
}

/**
 * Everything a shape is, as data and pure functions of the node and its size.
 * Built-in shapes and host shapes use the same type. Every function must be
 * pure and deterministic: renderers on the server and in the browser call
 * them independently and must agree.
 */
export interface ShapeDefinition {
  /** A built-in name, or `custom:<name>` for a host shape. */
  name: string;
  /** Size of a new node, and the smallest size layout fits a label into. */
  size: ShapeSize;
  /** Smallest size a resize may make. Absent: 54 by 40, or `size` where that
   *  is smaller. */
  minSize?: ShapeSize;
  /** False for glyphs and regions whose box does not grow to fit the label
   *  (a fork bar, a junction, a fragment). Absent: true. */
  fitLabel?: boolean;
  /**
   * The outline as SVG path data in the node's own coordinates, for a box of
   * `w` by `h`. Every subpath is closed. It is what is drawn as the body and
   * what hit testing, edge clipping and routing read; marks outside it, such
   * as a lollipop's stem, are parts.
   *
   * `corners` is the corner scale in force, the theme's `node.radii`, as
   * the registry `withCorners` gives passes it. It is absent on the default
   * scale, so a host shape with rounded corners follows the theme as the
   * built-ins do by reading it with `DEFAULT_CORNERS` as the default:
   * `(w, h, node, c = DEFAULT_CORNERS) => …c.round…`.
   */
  outline(
    w: number,
    h: number,
    node: DiagramNode,
    corners?: ShapeCorners
  ): string;
  /** How the outline is painted. `none` when the parts draw the body
   *  themselves. Absent: `body`. */
  outlinePaint?: ShapePaint;
  /** Extra static marks, drawn above the outline in order. Absent: none. */
  parts?(
    w: number,
    h: number,
    node: DiagramNode,
    corners?: ShapeCorners
  ): readonly ShapePart[];
  /** The box the label is laid out in, before padding, in the node's own
   *  coordinates. Absent: the whole box. */
  label?(w: number, h: number, node: DiagramNode): ShapeBox;
  /** Named ports, or a function that computes them from the node (a switch
   *  with one output per case). Absent: none; the four sides always exist. */
  ports?: readonly ShapePort[] | ((node: DiagramNode) => readonly ShapePort[]);
  /** True when the node's `style.radius` changes how it is drawn: it has
   *  a corner a radius rounds, so a corner field means something. Absent:
   *  false. */
  radius?: boolean;
  /** False when a node of this shape draws no icon with its label, so its
   *  `icon` is not read and an icon field means nothing: words alone, a
   *  figure with its label under it. Absent: true, the icon and the label
   *  are drawn as one block inside the shape. */
  icon?: boolean;
  /** False when a node of this shape is never drawn mirrored, so its
   *  `flipX` and `flipY` are ignored: a shape whose picture says nothing
   *  mirrored, such as a card whose words and icon are its whole face.
   *  Absent: true, the outline, parts and ports are mirrored. */
  flips?: boolean;
  /** The category a palette lists it under. The built-ins are in
   *  `basic`, `flowchart`, `state`, `uml` or `general`; a host shape may
   *  name one of those or a category of its own. Absent: a host's own
   *  shapes, listed apart. */
  category?: string;
  /**
   * The built-in shape a node of this shape stands in as wherever the
   * shape itself cannot be: a format with a fixed vocabulary of shapes,
   * such as Mermaid, writes it as this shape and says what was lost. A
   * reader without the definition draws a rectangle whatever this says,
   * since the document names only the host's shape. Absent: `rect`.
   */
  standIn?: BuiltinShape;
}
