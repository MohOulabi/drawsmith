/* The icons a document carries, read as a set, and the shape of a set:
   what a host gives the drawing as `icons`. Reading a document's own
   icons draws nothing, so it lives with the document's readers and not
   with the drawing, which reads a glyph again before it draws it. */

import { DOC_ICON_PREFIX } from './constants';
import type { DiagramDoc, DocIcon, IconPath } from './types';

export type { IconPath };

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

const DOC_SETS = new WeakMap<readonly DocIcon[], IconSet>();

/**
 * The icons `doc` carries (`DiagramDoc.icons`) as a set, each named
 * `doc:<id>`, or undefined when it carries none. An icon is drawn in the
 * node's icon colour unless it says `colors: 'keep'`. The set is made once
 * for each list, so the same document gives the same set.
 */
export function docIconSet(
  doc: Pick<DiagramDoc, 'icons'>
): IconSet | undefined {
  const list = doc.icons;
  if (!Array.isArray(list) || list.length === 0) return undefined;
  let set = DOC_SETS.get(list);
  if (set) return set;
  const glyphs = new Map<string, IconGlyph>();
  for (const icon of list) {
    const name = DOC_ICON_PREFIX + icon.id;
    if (glyphs.has(name)) continue;
    glyphs.set(
      name,
      icon.colors === 'keep'
        ? icon
        : {
            viewBox: icon.viewBox,
            paths: icon.paths.map(({ color: _, ...path }) => path),
          }
    );
  }
  const names = [...glyphs.keys()];
  set = {
    has: name => glyphs.has(name),
    get: name => glyphs.get(name),
    names: () => names,
  };
  DOC_SETS.set(list, set);
  return set;
}
