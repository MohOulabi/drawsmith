import type { FontKey } from '@drawsmith/core';
import type { LayoutNote } from '@drawsmith/core/layout';
import { useMemo } from 'react';
import { useRootContext } from './context';
import { useEditorSession, useEditorValue } from './use-editor';

/** A family a font picker can offer. */
export interface FontFamilyOption {
  /** The family's name. */
  family: string;
  /** What a document's `font` field says to use it: `sans` for the
   *  bundled family, else the family's name. */
  value: string;
  /** Its faces, upright first, by weight. */
  faces: { weight: number; italic: boolean }[];
  /** The theme keys it stands for. */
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

/**
 * The families the canvases under this `EditorRoot` measure and draw
 * with, for a font picker: the bundled family first, then the font set's,
 * each with its faces and the theme keys it stands for. The same list
 * while the set is the same.
 */
export function useFontFamilies(): FontFamilyOption[] {
  const { fontSet } = useRootContext('useFontFamilies');
  return useMemo(() => {
    const keys = fontSet?.keys ?? {};
    const keyOf = (family: string): FontKey[] =>
      (Object.keys(keys) as FontKey[]).filter(k => keys[k] === family);
    return [
      {
        family: 'Fustat',
        value: 'sans',
        faces: BUNDLED_FACES,
        keys: keys.sans ? [] : ['sans'],
        bundled: true,
      },
      ...(fontSet?.families ?? []).map(f => ({
        family: f.name,
        value: f.name,
        faces: f.faces.map(x => ({ weight: x.weight, italic: x.italic })),
        keys: keyOf(f.name),
        bundled: false,
      })),
    ];
  }, [fontSet]);
}

const NONE: readonly LayoutNote[] = [];

/**
 * What measuring and layout said about the picture the canvas under this
 * `EditorRoot` shows (`EditorSession.getWarnings`): fonts no face
 * measured, weights and styles a family has no face for, and layout's own
 * notes. Empty with no canvas. Re-renders only when they change.
 */
export function useDiagramWarnings(): readonly LayoutNote[] {
  const session = useEditorSession();
  return useEditorValue(session, s => s.getWarnings(), NONE);
}
