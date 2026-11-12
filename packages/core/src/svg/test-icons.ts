/**
 * Small icon sets for tests, written by hand so the engine's tests never
 * depend on an icon package. Test use only.
 */
import type { IconGlyph, IconSet } from './icons';

/** A stroked glyph in a 24 box: a rounded square with a bar across. */
export const BOX_GLYPH: IconGlyph = {
  viewBox: [0, 0, 24, 24],
  paths: [
    {
      d: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z',
      paint: 'stroke',
    },
    { d: 'M3 9h18', paint: 'stroke' },
  ],
};

/** A filled glyph in a 256 box with a hole: a ring and a dot. */
export const RING_GLYPH: IconGlyph = {
  viewBox: [0, 0, 256, 256],
  paths: [
    {
      d: 'M128 24a104 104 0 1 0 0 208a104 104 0 1 0 0-208zm0 24a80 80 0 1 1 0 160a80 80 0 1 1 0-160z',
      paint: 'fill',
      fillRule: 'evenodd',
    },
    { d: 'M128 104a24 24 0 1 0 0 48a24 24 0 1 0 0-48z', paint: 'fill' },
  ],
};

/** A person in a 24 box, for the actor head. */
export const PERSON_GLYPH: IconGlyph = {
  viewBox: [0, 0, 24, 24],
  paths: [
    { d: 'M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2', paint: 'stroke' },
    { d: 'M12 3a4 4 0 1 0 0 8a4 4 0 1 0 0-8z', paint: 'stroke' },
  ],
};

/** A glyph that keeps its own colours, as a vendor icon does. */
export const VENDOR_GLYPH: IconGlyph = {
  viewBox: [0, 0, 64, 64],
  paths: [
    { d: 'M0 0H64V64H0Z', paint: 'fill', color: '#ed7100' },
    { d: 'M16 44L32 16L48 44Z', paint: 'fill', color: '#ffffff' },
  ],
};

/** A set made from a map of names to glyphs. */
export function testSet(glyphs: Record<string, IconGlyph>): IconSet {
  const map = new Map(Object.entries(glyphs));
  return { has: name => map.has(name), get: name => map.get(name) };
}

/** A set that has every name, all drawn as `BOX_GLYPH`: what any corpus
 *  document looks like with a complete icon set. */
export const EVERY_ICON: IconSet = {
  has: () => true,
  get: () => BOX_GLYPH,
};

/** The sets samples name in `Sample.icons`. */
export const TEST_ICON_SETS: Readonly<Record<string, IconSet>> = {
  /* The built-in names the samples use, drawn with the glyphs above. */
  test: testSet({
    database: BOX_GLYPH,
    server: BOX_GLYPH,
    cloud: RING_GLYPH,
    globe: RING_GLYPH,
    user: PERSON_GLYPH,
    actor: PERSON_GLYPH,
  }),
  /* A host set: names with a prefix, one keeping its own colours. */
  host: testSet({
    'acme:queue': VENDOR_GLYPH,
    'acme:ring': RING_GLYPH,
  }),
};
