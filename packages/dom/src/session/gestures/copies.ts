// A drag with Alt held where a rule owns every place (a mind map's topic,
// a stack's member, a lifeline, a message) leaves what was pressed where
// it is and lands copies of it instead: the copies are made, then given
// the place the drop asks for, as one undo step, and are selected.

import type { Id } from '@drawsmith/core';
import { duplicate } from '@drawsmith/core/edit';
import type { GestureContext, LiveEdit } from './types';

/** Copies `ids` in place and hands the copies to `land`, which runs the
 *  command that places them, all in one live edit: one undo step. Nothing
 *  happens when nothing could be copied. */
export function landCopies(
  ctx: GestureContext,
  ids: readonly Id[],
  land: (copies: readonly Id[], edit: LiveEdit) => void
): void {
  const edit = ctx.edit();
  if (!edit) return;
  const was = ctx.store.getState().doc;
  edit.run(duplicate, { ids, offset: { x: 0, y: 0 } });
  const copies = ctx.store.getState().selection;
  if (ctx.store.getState().doc === was || copies.length === 0) {
    edit.cancel();
    return;
  }
  land(copies, edit);
  edit.commit();
}
