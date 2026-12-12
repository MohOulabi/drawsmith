import type { DiagramNode, Id } from '../../model/types';
import { drawsActorMark, glyphFor, type IconSet } from '../icons';
import type { MeasureNote } from './not-drawn';

/** How many element ids a note names before it counts the rest. */
const NAMED_IDS = 3;

/** The ids a note names: the first few, then how many more. */
export function idList(ids: readonly Id[]): string {
  const shown = ids.slice(0, NAMED_IDS).join(', ');
  const more = ids.length - NAMED_IDS;
  return more > 0 ? `${shown} and ${more} more` : shown;
}

/**
 * An `icon-not-drawn` note for each icon name that `nodes` use and `icons`
 * gives no glyph for that can be drawn, in the order first met, with the
 * first node that names it as `id`. A node whose icon is not drawn looks
 * like a node that never had one, so without the note nothing says a set
 * is missing or a name is misspelt. An actor's `user` is left out: it has
 * a figure of the engine's own when no set draws it.
 */
export function iconNotes(
  nodes: readonly DiagramNode[],
  icons: IconSet | undefined
): MeasureNote[] {
  const missing = new Map<string, Id[]>();
  for (const node of nodes) {
    const name = node.icon;
    if (name === undefined || drawsActorMark(node, node.shape ?? '')) continue;
    if (glyphFor(icons, name)) continue;
    const ids = missing.get(name) ?? [];
    ids.push(node.id);
    missing.set(name, ids);
  }
  const notes: MeasureNote[] = [];
  for (const [name, ids] of missing)
    notes.push({
      code: 'icon-not-drawn',
      severity: 'warning',
      message: icons
        ? `No icon set given has an icon "${name}" that can be drawn (${idList(ids)}), so its nodes are drawn without an icon.`
        : `No icon set was given, so the icon "${name}" (${idList(ids)}) is not drawn.`,
      id: ids[0] as Id,
    });
  return notes;
}
