// The measurer a font set gives: the set's own families measured from their
// tables, everything else by the measurer it is laid over (the bundled
// faces, or a host's own). The engine turns a document's font names into
// families before a measurer sees them (`fontMeasurer` in svg/measure), so
// this only routes by family.

import { createTableMeasurer, snapWeight } from '../text';
import type { FaceData, TextMeasurer, TextStyle } from '../text/types';
import { type FontSet, type FontSetFamily, findFamily } from './set';

/** The weight from which a browser makes up a bold face it was not given
 *  (CSS Fonts 4: a "bold" weight with only lighter faces at hand). */
const BOLD = 600;

/** How a browser draws `style` in `family`, when not from a face of its
 *  own weight and style: in words, or undefined when it has one. */
export function missingFaceOf(
  family: FontSetFamily,
  style: TextStyle
): string | undefined {
  const wanted = style.weight ?? 400;
  const italic = !!style.italic;
  const sameStyle = family.faces.filter(f => f.italic === italic);
  const set = sameStyle.length ? sameStyle : family.faces;
  const weight = snapWeight(
    wanted,
    set.map(f => f.weight)
  );
  if (sameStyle.length && weight === wanted) return undefined;
  const name = `"${family.name}" ${wanted}${italic ? ' italic' : ''}`;
  const from = `${weight}${set[0]?.italic ? ' italic' : ''}`;
  const made: string[] = [];
  if (wanted >= BOLD && weight < BOLD) made.push('thickens');
  if (italic && !sameStyle.length) made.push('slants');
  return made.length
    ? `${name} has no face, so a browser ${made.join(' and ')} its ${from} face, which may draw wider than it was measured`
    : `${name} has no face, so its ${from} face draws it, as it was measured`;
}

/**
 * A measurer for a font set laid over `base`: text in one of the set's
 * families (or, when the set gives the `sans` key, in no family) is
 * measured from the set's tables; anything else goes to `base`. Its `id`
 * changes with the set and with `base`, so caches keyed by it stay right.
 * `missingFace` names a weight or style a family of the set has no face
 * for; `hasFamily` answers for the set's families, then for `base`'s.
 */
export function fontSetMeasurer(
  set: FontSet,
  base: TextMeasurer
): TextMeasurer {
  const faces: FaceData[] = set.families.flatMap(f =>
    f.faces.map(x => ({
      family: f.name,
      weight: x.weight,
      italic: x.italic,
      tables: x.tables,
    }))
  );
  const own = createTableMeasurer(faces, { id: `set:${set.id}` });
  const sans = set.keys.sans;
  const families = new Map<string, FontSetFamily | undefined>();
  const familyOf = (name: string): FontSetFamily | undefined => {
    let f = families.get(name);
    if (f === undefined && !families.has(name)) {
      f = findFamily(set, name);
      families.set(name, f);
    }
    return f;
  };
  /** The style the set measures, or undefined for `base`'s. */
  const route = (style: TextStyle): TextStyle | undefined => {
    if (style.family === undefined)
      return sans === undefined ? undefined : { ...style, family: sans };
    return familyOf(style.family) ? style : undefined;
  };
  return {
    id: `${base.id}+set:${set.id}`,
    deterministic: base.deterministic,
    measure(text, style) {
      const r = route(style);
      return r ? own.measure(text, r) : base.measure(text, style);
    },
    metrics(style) {
      const r = route(style);
      return r ? own.metrics(r) : base.metrics(style);
    },
    covers(text, style) {
      const r = route(style);
      if (r) return own.covers?.(text, r) ?? true;
      return base.covers?.(text, style) ?? true;
    },
    hasFamily(name) {
      return familyOf(name) !== undefined || (base.hasFamily?.(name) ?? true);
    },
    missingFace(style) {
      const r = route(style);
      if (!r) return base.missingFace?.(style);
      const family = familyOf(r.family as string);
      return family ? missingFaceOf(family, r) : undefined;
    },
  };
}
