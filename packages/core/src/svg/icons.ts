import type { DiagramNode } from '../model/types';

/*
 * The switch for icons. Drawing has no icon glyphs yet, so by default a node
 * is drawn as if it had no icon: no room is kept for a glyph, its label is
 * placed by the ordinary defaults, and a node whose shape is `icon` is drawn
 * as a plain rounded box with its label inside. A package that brings an icon
 * set passes it to `measure` as `icons`; for every node whose icon the set
 * has, the room above the label and the `icon` shape come back.
 */

/** The icons a renderer can draw, as far as sizing needs to know. */
export interface IconSet {
  /** Whether the set draws the icon named by a node's `icon`. */
  has(name: string): boolean;
}

/** Whether `node`'s icon is drawn: it names one and `icons` has it. */
export function drawsIcon(node: DiagramNode, icons?: IconSet): boolean {
  return node.icon !== undefined && icons?.has(node.icon) === true;
}

/** The shape drawn in place of `icon` while its glyph cannot be drawn. */
export const ICON_STAND_IN = 'round';
