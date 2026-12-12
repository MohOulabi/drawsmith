import { type MarkLook, markLook, PIECE_PAINT } from '../../theme/marks';
import { DEFAULT_THEME, type Theme } from '../../theme/theme';
import type { MarkStore, Marks } from '../drawing-options';
import type { Scene, SceneElement, SceneItem } from './types';

/*
 * Marks drawn into a scene, for a picture: each marked element's tagged
 * pieces take the values its words' styles give in the theme, as plain
 * attributes, so the SVG string, a flattened export and a PNG show the
 * state with nothing left for a page's stylesheet to do. The live view
 * draws the same values through `markCss`; both read `PIECE_PAINT`.
 */

/** Plain marks from either form `marks` takes, or undefined. */
export function marksOf(
  marks: Marks | MarkStore | undefined | null
): Marks | undefined {
  if (!marks) return undefined;
  return typeof (marks as MarkStore).all === 'function'
    ? (marks as MarkStore).all()
    : (marks as Marks);
}

function paint(el: SceneElement, look: MarkLook): SceneElement {
  if (el.type === 'g')
    return { ...el, children: el.children.map(c => paint(c, look)) };
  if (el.type === 'linearGradient') return el;
  const pieces = el['data-drawsmith-piece'];
  if (!pieces) return el;
  const out = { ...el } as Record<string, unknown>;
  for (const piece of pieces.split(' '))
    for (const [attr, from] of PIECE_PAINT[piece as keyof typeof PIECE_PAINT] ??
      []) {
      const v = look[from];
      if (v === undefined) continue;
      if (attr === 'strokeDasharray' && v === 'none') delete out[attr];
      else out[attr] = v;
    }
  return out as unknown as SceneElement;
}

/**
 * `scene` with `marks` drawn into it in `theme`'s styles (see
 * `Theme.marks`): every piece of a marked element that its style reaches
 * takes the style's values, and nothing else changes. The same scene when
 * nothing is marked or the theme styles none of the words, so a drawing
 * without marks is written byte for byte as before.
 */
export function markScene(
  scene: Scene,
  marks: Marks | MarkStore | undefined | null,
  theme: Theme = DEFAULT_THEME
): Scene {
  const given = marksOf(marks);
  if (!given || !theme.marks) return scene;
  let changed = false;
  const items = scene.items.map((item): SceneItem => {
    const mark =
      item.id !== undefined && Object.hasOwn(given, item.id)
        ? given[item.id]
        : undefined;
    const look = typeof mark === 'string' ? markLook(theme, mark) : undefined;
    if (!look) return item;
    changed = true;
    return { ...item, elements: item.elements.map(el => paint(el, look)) };
  });
  return changed ? { ...scene, items } : scene;
}
