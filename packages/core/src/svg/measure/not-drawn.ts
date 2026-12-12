import type { DiagramDoc, Id } from '../../model/types';

/** A note from sizing: a font no face measured, a weight or style a
 *  family has no face for, an icon no set draws, a host's shape with no
 *  definition, a shadow the theme does not draw, an angle a node is not
 *  drawn turned by, a flip a node is not drawn mirrored by, or a field
 *  read but not drawn. Layout's notes have the same
 *  shape. */
export interface MeasureNote {
  code:
    | 'font-not-measured'
    | 'font-face-missing'
    | 'icon-not-drawn'
    | 'shape-not-drawn'
    | 'shadow-not-drawn'
    | 'angle-not-drawn'
    | 'flip-not-drawn'
    | 'not-drawn';
  /** Always `warning`: something named is not drawn as named. */
  severity: 'warning';
  message: string;
  id?: Id;
}

/**
 * Fields this release reads and keeps but does not draw yet, by the kind of
 * element that holds them (`doc` for the document's own). The format gains
 * fields in batches, and a field may be read a release before it is drawn;
 * listing it here makes `measure` say so, once for each element that sets
 * it, so the drawing never looks finished while it is not. Empty while every
 * field read is drawn.
 */
export const NOT_DRAWN: Record<'doc' | 'node' | 'edge' | 'group', string[]> = {
  doc: [],
  node: [],
  edge: [],
  group: [],
};

/** The `not-drawn` note for `field` of the element `id`, or of the document
 *  itself when there is no id. */
export function notDrawn(field: string, id?: Id): MeasureNote {
  const what =
    id === undefined ? `The document's "${field}"` : `"${field}" on ${id}`;
  const note: MeasureNote = {
    code: 'not-drawn',
    severity: 'warning',
    message: `${what} is read and kept, but this release does not draw it yet.`,
  };
  if (id !== undefined) note.id = id;
  return note;
}

/** A `not-drawn` note for each listed field that `doc` sets, in document
 *  order: the document's own, then nodes, groups and edges. */
export function notDrawnNotes(
  doc: DiagramDoc,
  fields: typeof NOT_DRAWN
): MeasureNote[] {
  const notes: MeasureNote[] = [];
  const check = (el: object, list: string[], id?: Id): void => {
    for (const field of list)
      if (Object.hasOwn(el, field)) notes.push(notDrawn(field, id));
  };
  check(doc, fields.doc);
  for (const [kind, els] of [
    ['node', doc.nodes],
    ['group', doc.groups ?? []],
    ['edge', doc.edges],
  ] as const)
    if (fields[kind].length > 0)
      for (const el of els) check(el, fields[kind], el.id);
  return notes;
}
