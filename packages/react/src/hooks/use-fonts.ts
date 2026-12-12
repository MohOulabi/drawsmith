import type { FontKey } from '@drawsmith/core';
import type { FontSet } from '@drawsmith/core/font-set';
import type { LayoutNote } from '@drawsmith/core/layout';
import { DEFAULT_THEME, type Theme } from '@drawsmith/core/theme';
import { useMemo } from 'react';
import { useRootContext } from './context';
import { useEditorValue, useSessionOf } from './use-editor';

/** A family a font picker can offer. */
export interface FontFamilyOption {
  /** The family's name. */
  family: string;
  /** What a document's `font` field says to use it: `sans` for the
   *  bundled family, else the family's name. */
  value: string;
  /** Its faces, upright first, by weight. */
  faces: { weight: number; italic: boolean }[];
  /** The theme keys whose text is measured and drawn in it. A key no
   *  face of the font set stands for is drawn in the bundled family, so
   *  the bundled family lists it: a picker offers a key as a choice of
   *  its own only when it is listed under a family of the set. */
  keys: FontKey[];
  /** True for the bundled family, which every editor has. */
  bundled: boolean;
}

/** The bundled family's faces, as `@drawsmith/core/fonts.css` declares
 *  them. It has no italic face: a browser slants the upright, which keeps
 *  its widths. */
const BUNDLED_FACES: FontFamilyOption['faces'] = [
  { weight: 400, italic: false },
  { weight: 500, italic: false },
  { weight: 600, italic: false },
  { weight: 700, italic: false },
];

const KEYS: readonly FontKey[] = ['sans', 'serif', 'mono', 'rounded'];

/** The first family of a CSS family list, without its quotes. */
function firstFamily(list: string): string {
  const s = list.trim();
  const q = s[0];
  if (q === '"' || q === "'") {
    const end = s.indexOf(q, 1);
    return (end < 0 ? s.slice(1) : s.slice(1, end)).trim();
  }
  const comma = s.indexOf(',');
  return (comma < 0 ? s : s.slice(0, comma)).trim();
}

/**
 * The family of the set each key's text is drawn in, by the rule the
 * engine measures by: `sans` in the set's family for it, else the bundled
 * one; another key in the set's family for it, else in the family its
 * stack names first when the set has it, else in the bundled family.
 */
function keyFamilies(
  fontSet: FontSet | undefined,
  theme: Theme
): Partial<Record<FontKey, string>> {
  const out: Partial<Record<FontKey, string>> = {};
  if (!fontSet) return out;
  const named = (name: string) =>
    fontSet.families.find(f => f.name.toLowerCase() === name.toLowerCase())
      ?.name;
  for (const k of KEYS) {
    const given = fontSet.keys[k];
    const family = given
      ? named(given)
      : k === 'sans'
        ? undefined
        : named(firstFamily(theme.fonts[k]));
    if (family) out[k] = family;
  }
  return out;
}

/**
 * The families the canvases under this `EditorRoot` measure and draw
 * with, for a font picker: the bundled family first, then the font set's,
 * each with its faces and the theme keys whose text is drawn in it. The
 * same list while the set and the theme are the same.
 */
export function useFontFamilies(): FontFamilyOption[] {
  const { fontSet, theme } = useRootContext('useFontFamilies');
  return useMemo(() => {
    const drawn = keyFamilies(fontSet, theme ?? DEFAULT_THEME);
    const keysOf = (family: string | undefined): FontKey[] =>
      KEYS.filter(k => drawn[k] === family);
    return [
      {
        family: 'Fustat',
        value: 'sans',
        faces: BUNDLED_FACES,
        keys: keysOf(undefined),
        bundled: true,
      },
      ...(fontSet?.families ?? []).map(f => ({
        family: f.name,
        value: f.name,
        faces: f.faces.map(x => ({ weight: x.weight, italic: x.italic })),
        keys: keysOf(f.name),
        bundled: false,
      })),
    ];
  }, [fontSet, theme]);
}

const NONE: readonly LayoutNote[] = [];

/**
 * What measuring and layout said about the picture the canvas under this
 * `EditorRoot` shows (`EditorSession.getWarnings`): fonts no face
 * measured, weights and styles a family has no face for, and layout's own
 * notes. Empty with no canvas. Re-renders only when they change.
 */
export function useDiagramWarnings(): readonly LayoutNote[] {
  const session = useSessionOf('useDiagramWarnings');
  return useEditorValue(session, s => s.getWarnings(), NONE);
}
