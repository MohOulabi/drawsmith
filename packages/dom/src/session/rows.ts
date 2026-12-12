// The rows of a table or a class box on the canvas: a click on a row of
// the one selected box selects that row, Alt+Enter goes from the box into
// its first row, the arrows bound for rows go to the row above or below
// across compartments, and Escape or Alt+Shift+Enter goes back to the
// box. The row commands themselves are bound in the keymap and act on the
// selected row (`StoreState.row`). Its cells are typed in by the text
// gesture (`gestures/text.ts`).

import type { Id, Point, Rect, RowRef } from '@drawsmith/core';
import { lockedBy } from '@drawsmith/core/document';
import { type Ability, type DiagramStore, lookup } from '@drawsmith/core/edit';
import { type RowBox, rowAtPoint } from '@drawsmith/core/svg';
import type { Picture } from './picture';
import type { WalkMove } from './walk';

/** What the rows need from the session. */
export interface RowsDeps {
  readonly store: DiagramStore;
  picture(): Picture | null;
  /** Whether the policy lets a person do `ability`. */
  allows(ability: Ability): boolean;
  /** Brings a box into view. */
  reveal(box: Rect): void;
}

/** The session's way with rows. */
export interface SessionRows {
  /** The row of node `id` drawn at canvas point `at` (a cell of it when
   *  `at` is on one), or null: none for a node whose rows may not be
   *  selected (`open`). */
  at(id: Id, at: Point): RowRef | null;
  /** Moves the selection by key among the rows: with a row selected,
   *  `up` and `down` go to the row above or below (staying put at an
   *  end), `outside` goes back to the box and `inside` does nothing;
   *  with one box selected whose rows may be selected, `inside` goes to
   *  its first row. True when the key was the rows'; undefined when it is
   *  not, so the selection walks as it does elsewhere. */
  walk(move: WalkMove): true | undefined;
  /** Escape with a row selected: back to its box alone. False when no
   *  row is selected. */
  leave(): boolean;
}

/** Makes the rows of one session. */
export function createRows(deps: RowsDeps): SessionRows {
  const { store } = deps;

  /** Whether the rows of node `id` may be selected on the canvas: where
   *  the row commands could change them, so text may be edited and the
   *  node is not locked, as the inspector's Rows section is enabled. */
  function open(id: Id): boolean {
    const { doc } = store.getState();
    const found = lookup(doc, id);
    return (
      found?.kind === 'node' &&
      (found.el.compartments?.length ?? 0) > 0 &&
      deps.allows('editText') &&
      lockedBy(doc, id) === undefined
    );
  }

  /** The rows of node `id` as drawn now. */
  function drawn(id: Id): RowBox[] {
    return deps.picture()?.rows(id) ?? [];
  }

  /** `at` in the frame of node `id` before turning. */
  function unturned(id: Id, at: Point): Point {
    const b = deps.picture()?.node(id);
    if (!b?.angle) return at;
    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;
    const r = (-b.angle * Math.PI) / 180;
    const dx = at.x - cx;
    const dy = at.y - cy;
    return {
      x: cx + dx * Math.cos(r) - dy * Math.sin(r),
      y: cy + dx * Math.sin(r) + dy * Math.cos(r),
    };
  }

  /** Selects `row` of its node, and brings it into view. */
  function choose(row: RowRef, box: Rect | undefined): void {
    store.select([row.id], { entered: store.getState().entered, row });
    const node = deps.picture()?.node(row.id);
    // A turned node is brought into view whole.
    if (box && !node?.angle) deps.reveal(box);
    else if (node) deps.reveal(node);
  }

  return {
    at(id, at) {
      if (!open(id)) return null;
      const found = rowAtPoint(drawn(id), unturned(id, at));
      return found ? { id, ...found } : null;
    },
    walk(move) {
      const st = store.getState();
      const row = st.row;
      if (row === null) {
        const [id, more] = st.selection;
        if (move !== 'inside' || id === undefined || more !== undefined)
          return undefined;
        if (!open(id)) return undefined;
        const first = drawn(id)[0];
        if (!first) return undefined;
        choose(
          { id, compartment: first.compartment, row: first.row },
          first.box
        );
        return true;
      }
      if (move === 'inside') return true;
      if (move === 'outside') {
        store.select([row.id], { entered: st.entered });
        return true;
      }
      if (move !== 'up' && move !== 'down') return undefined;
      const rows = drawn(row.id);
      const i = rows.findIndex(
        r => r.compartment === row.compartment && r.row === row.row
      );
      const next = i < 0 ? undefined : rows[move === 'up' ? i - 1 : i + 1];
      if (next)
        choose(
          { id: row.id, compartment: next.compartment, row: next.row },
          next.box
        );
      return true;
    },
    leave() {
      const { row, entered } = store.getState();
      if (row === null) return false;
      store.select([row.id], { entered });
      return true;
    },
  };
}
