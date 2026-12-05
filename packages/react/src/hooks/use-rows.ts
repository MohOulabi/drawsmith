/* The rows of the one selected class or entity box, as a panel shows them:
   each compartment read as cells, the stereotype, and the selected row,
   with setters that run the row commands (one undo step each). It reads
   the store alone and needs no canvas, so a host builds the same panel the
   inspector has. */

import type { DiagramNode, Id, KindName } from '@drawsmith/core';
import {
  abilitiesOf,
  addRow,
  lookup,
  moveRow,
  patch,
  type RunOptions,
  removeRow,
  setRow,
} from '@drawsmith/core/edit';
import {
  lockedBy,
  type RowRef,
  type Rows,
  readRows,
} from '@drawsmith/core/svg';
import { useMemo } from 'react';
import { useRootContext, useStoreSelector } from './context';

/** A row or a cell of the selected node: which compartment, which row,
 *  and with `column` which cell. */
export type RowTarget = Omit<RowRef, 'id'>;

/** One compartment as `useRows` gives it: its rows read as cells, with
 *  each row's stored text. */
export type RowsCompartment = Rows & {
  /** Each row as the document stores it. */
  readonly rows: readonly string[];
};

/** What `useRows` returns. */
export interface RowsValue {
  /** The one selected node that has compartments, else null (and the rest
   *  says nothing). */
  readonly id: Id | null;
  /** Whether rows can be changed now: the node is not locked and the
   *  store's policy lets a person edit text. */
  readonly enabled: boolean;
  /** The words drawn above the title, `''` for none. */
  readonly stereotype: string;
  /** One per compartment, in order. */
  readonly compartments: readonly RowsCompartment[];
  /** The selected row of the node, or null. */
  readonly selected: RowRef | null;
  /** Selects a row or a cell of the node, or with null the node alone. Not
   *  an undo step. */
  select(target: RowTarget | null): void;
  /** Sets one cell (`target.column`, the first when absent) to `text`. */
  setCell(target: RowTarget, text: string, options?: RunOptions): void;
  /** Adds an empty row after `target`. A `row` of -1 adds at the top, and a
   *  `compartment` one past the last starts a new one. */
  add(target: RowTarget, options?: RunOptions): void;
  /** Removes the row. The last row may go; a compartment it empties goes
   *  unless it is the only one. */
  remove(target: RowTarget, options?: RunOptions): void;
  /** Moves the row one place earlier or later, crossing into the next
   *  compartment at an end, or to `index` among the rows of `compartment`
   *  (its own when absent), counted without it. A compartment it leaves
   *  empty stays. */
  move(
    target: RowTarget,
    to: 'before' | 'after' | { index: number; compartment?: number },
    options?: RunOptions
  ): void;
  /** Sets the stereotype; `''` takes it away. */
  setStereotype(text: string, options?: RunOptions): void;
}

interface Slice {
  node: DiagramNode | null;
  kind: KindName | undefined;
  locked: boolean;
  editText: boolean;
  row: RowRef | null;
}

const NO_COMPARTMENTS: readonly RowsCompartment[] = [];

/**
 * The rows of the one selected node that has compartments (a table, a
 * class, a requirement), with setters. Re-renders when that node, the
 * document's kind, the selected row or the policy change. Each setter is
 * one row command (`setRow`, `addRow`, `removeRow`, `moveRow`), or
 * `patch` for the stereotype; give `options` from `useUndoStep` to join a
 * run of changes into one step.
 */
export function useRows(): RowsValue {
  const { store } = useRootContext('useRows');
  const slice = useStoreSelector(
    store,
    (s): Slice => {
      const one = s.selection.length === 1 ? s.selection[0] : undefined;
      const found = one !== undefined ? lookup(s.doc, one) : undefined;
      const node =
        found?.kind === 'node' && found.el.compartments !== undefined
          ? found.el
          : null;
      return {
        node,
        kind: s.doc.kind,
        locked: node !== null && lockedBy(s.doc, node.id) !== undefined,
        editText: abilitiesOf(s.policy).editText,
        row: s.row,
      };
    },
    [],
    (a, b) =>
      a.node === b.node &&
      a.kind === b.kind &&
      a.locked === b.locked &&
      a.editText === b.editText &&
      a.row === b.row
  );
  const compartments = useMemo(
    (): readonly RowsCompartment[] =>
      slice.node?.compartments?.map(rows => ({
        ...readRows(rows, slice.kind),
        rows,
      })) ?? NO_COMPARTMENTS,
    [slice.node, slice.kind]
  );
  return useMemo((): RowsValue => {
    const { node, row } = slice;
    const id = node?.id ?? null;
    const at = (t: RowTarget) => ({
      ...(id !== null ? { id } : {}),
      compartment: t.compartment,
      row: t.row,
    });
    return {
      id,
      enabled: node !== null && !slice.locked && slice.editText,
      stereotype: node?.stereotype ?? '',
      compartments,
      selected: row !== null && row.id === id ? row : null,
      select(target) {
        if (id === null) return;
        store.select([id], { row: target ? { id, ...target } : null });
      },
      setCell(target, text, options) {
        const comp = compartments[target.compartment];
        const cells = comp?.cells[target.row];
        if (id === null || !comp || !cells) return;
        const next = [...cells];
        while (next.length < comp.columns.length) next.push('');
        next[target.column ?? 0] = text;
        store.run(setRow, { ...at(target), cells: next }, options);
      },
      add(target, options) {
        if (id === null) return;
        store.run(addRow, { ...at(target), cells: [] }, options);
      },
      remove(target, options) {
        if (id === null) return;
        store.run(removeRow, at(target), options);
      },
      move(target, to, options) {
        if (id === null) return;
        store.run(
          moveRow,
          typeof to === 'string'
            ? { ...at(target), dir: to }
            : {
                ...at(target),
                index: to.index,
                ...(to.compartment !== undefined
                  ? { toCompartment: to.compartment }
                  : {}),
              },
          options
        );
      },
      setStereotype(text, options) {
        if (id === null) return;
        const value = text.trim();
        if (value === (node?.stereotype ?? '')) return;
        store.run(
          patch,
          { id, set: { stereotype: value === '' ? null : value } },
          options
        );
      },
    };
  }, [slice, compartments, store]);
}
