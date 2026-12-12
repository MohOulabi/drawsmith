import type { DiagramGroup, DiagramNode, Id } from '../../model/types';
import { shadowMissing } from '../../theme/shadows';
import type { Theme } from '../../theme/theme';
import { idList } from './icon-notes';
import type { MeasureNote } from './not-drawn';

/**
 * A `shadow-not-drawn` note for each shadow name that `elements` use and
 * `theme` does not draw, in the order first met, with the first element
 * that names it as `id`. The note says what the theme lacks: the shadow
 * itself, a colour for it, or numbers that can be drawn. A document
 * travels between hosts whose themes name different shadows, so this is
 * a note and the element is drawn without one.
 */
export function shadowNotes(
  elements: readonly (DiagramNode | DiagramGroup)[],
  theme: Theme
): MeasureNote[] {
  const missing = new Map<string, { why: string; ids: Id[] }>();
  for (const el of elements) {
    const name = el.style?.shadow;
    if (name === undefined) continue;
    let entry = missing.get(name);
    if (!entry) {
      const why = shadowMissing(theme, name);
      if (why === undefined) continue;
      entry = { why, ids: [] };
      missing.set(name, entry);
    }
    entry.ids.push(el.id);
  }
  const notes: MeasureNote[] = [];
  for (const { why, ids } of missing.values())
    notes.push({
      code: 'shadow-not-drawn',
      severity: 'warning',
      message: `The theme ${why} (${idList(ids)}), so none is drawn.`,
      id: ids[0] as Id,
    });
  return notes;
}
