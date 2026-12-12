/* What a host's kind adds to an editor's menus and panels: the rows of
   its context menu, the fields of its inspector and the nodes its tool
   rail offers, for the unit of the kind the selection lies in. Each is
   data from the kind object in the dictionary's words, and a design
   system draws it. */

import type {
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  Geometry,
  Id,
  Kind,
  KindDrawn,
  KindFieldType,
  KindFieldValue,
  KindMenuAction,
  KindPanelRow,
  KindSize,
  KindUnit,
} from '@drawsmith/core';
import { lockedBy } from '@drawsmith/core/document';
import {
  abilitiesOf,
  kindCommandName,
  kindUnitOf,
  type RunOptions,
  type StoreState,
} from '@drawsmith/core/edit';
import { mindMap, sequence } from '@drawsmith/core/kinds';
import {
  kindWord,
  type Labels,
  type NodeSpec,
  wordsOf,
} from '@drawsmith/dom/edit';
import { useMemo, useSyncExternalStore } from 'react';
import { useRootContext, useStoreSelector } from './context';
import { useSessionOf } from './use-editor';
import { MIXED, type Mixed } from './use-style';

/** A row a kind adds to the context menu, as `useKindMenu` gives it. */
export interface KindMenuItem {
  /** The command it runs, by its full name (`custom:timeline/addAfter`,
   *  or a built-in command's name), or undefined for a row that does an
   *  `action`. */
  readonly command: string | undefined;
  /** The arguments to run it with, as the kind gives them. */
  readonly args: unknown;
  /** The editor's own action it does in place of a command, which
   *  `useAction` runs, or undefined. */
  readonly action: KindMenuAction | undefined;
  /** The words the row shows when the kind names a word for it, else
   *  undefined: the command's own name in words. */
  readonly label: string | undefined;
}

/** A field a kind adds to the inspector, as `useKindPanel` gives it. */
export interface KindPanelField {
  /** Its name, as the kind gives it (`KindPanelRow.field`). */
  readonly field: string;
  readonly type: KindFieldType;
  /** Its name in words, in the dictionary's language. */
  readonly label: string;
  /** Its value on the selection, or `MIXED` when the selected elements
   *  differ. */
  readonly value: KindFieldValue | Mixed;
  /** For a `choice`, each value with its words. Empty otherwise. */
  readonly choices: readonly { value: string; label: string }[];
  /** The command that writes it, by its full name. */
  readonly command: string;
  /** For a `number` or a `size`, the least value it takes. */
  readonly min: number | undefined;
  /** Whether it was set by hand on any element selected, for a row that
   *  says (`KindPanelRow.isSet`); undefined for one that does not. */
  readonly isSet: boolean | undefined;
  /** The words of its Reset, for a row that says whether it is set. */
  readonly resetLabel: string;
  /** Whether it cannot be changed now: a switch it needs is off, or a
   *  selected element is locked. */
  readonly disabled: boolean;
  /** The key of the section it stands in (`KindPanelRow.section`), or
   *  undefined for the kind's own. */
  readonly section: string | undefined;
  /** The section's heading in words, or undefined for the kind's own. */
  readonly sectionLabel: string | undefined;
  /**
   * Writes `value` on the selection through the command, as one undo
   * step, through the canvas's session when there is one and no
   * `options` are given. For a `size`, a width or a height alone keeps
   * each element's other side. `options` are the store's, as
   * `useUndoStep` gives them, so a run of arrow keys is one step.
   */
  set(value: KindFieldValue | Partial<KindSize>, options?: RunOptions): void;
  /** Gives the value back to the layout on the selection, writing null
   *  through the row's `args`. */
  reset(): void;
}

/** A node a kind offers, as `useKindNodes` gives it. */
export interface KindNodeOption {
  /** Its type's name, as the kind gives it. */
  readonly type: string;
  /** Its type's name in words, in the dictionary's language. */
  readonly label: string;
  /** The node to add: what a rail item places. */
  readonly spec: NodeSpec;
  /** The icon the kind gives it, by its name in the editor's icon sets,
   *  which a rail item shows. Absent: none. */
  readonly icon?: string;
}

const NONE: readonly never[] = Object.freeze([]);

/** The library's own kinds, which the editor edits by when the host gives
 *  none of their names. */
const OWN_KINDS: readonly Kind[] = [mindMap, sequence];

/** The host's kinds, then each of the library's own the host gives none
 *  of the name of, made once per list. */
const IN_FORCE = new WeakMap<readonly Kind[], readonly Kind[]>();
function kindsInForce(kinds: readonly Kind[] | undefined): readonly Kind[] {
  if (!Array.isArray(kinds)) return OWN_KINDS;
  let out = IN_FORCE.get(kinds);
  if (!out) {
    const named = new Set(kinds.map(k => k?.name));
    out = [...kinds, ...OWN_KINDS.filter(k => !named.has(k.name))];
    IN_FORCE.set(kinds, out);
  }
  return out;
}

/** The full name `kind`'s command `short` runs under: its own, or a
 *  built-in's when the kind has none of that name. */
function fullName(kind: Kind, short: string): string {
  return kind.commands && Object.hasOwn(kind.commands, short)
    ? kindCommandName(kind, short)
    : short;
}

/** The word of `kind` under `key`: the dictionary's, else the kind's own
 *  (the library's own kinds are not laid into the dictionary), else made
 *  from the key. */
function wordOf(labels: Labels, kind: Kind, key: string): string {
  const own = kind.words && Object.hasOwn(kind.words, key);
  return (
    kindWord(labels, kind.name, key) ??
    (own ? kind.words?.[key] : undefined) ??
    wordsOf(key)
  );
}

/** The kind of the unit `ids` lie in, read from the store. */
function useKindOf(ids: readonly Id[] | undefined): Kind | undefined {
  const { store } = useRootContext('useKindOf');
  return useStoreSelector(
    store,
    s => kindUnitOf(s.doc, kindsInForce(s.kinds), ids ?? s.selection)?.kind,
    [ids]
  );
}

/**
 * The rows the kind adds to the context menu (`Kind.menu`) for what `ids`
 * name (absent: the selection), when they all lie in one unit of a kind,
 * in the kind's order; none otherwise, and none with nothing named. A
 * row whose command no registry holds is left out. Re-renders when the
 * kind in question or the dictionary changes.
 */
export function useKindMenu(ids?: readonly Id[]): readonly KindMenuItem[] {
  const { store, commands, labels } = useRootContext('useKindMenu');
  const named = useStoreSelector(store, s => (ids ?? s.selection).length > 0, [
    ids,
  ]);
  const kind = useKindOf(ids);
  return useMemo(() => {
    if (!named || !kind?.menu) return NONE;
    return kind.menu.flatMap(row => {
      const command =
        row.command === undefined ? undefined : fullName(kind, row.command);
      if (command === undefined ? !row.action : !commands.get(command))
        return [];
      return [
        {
          command,
          args: row.args,
          action: command === undefined ? row.action : undefined,
          label:
            row.label === undefined
              ? undefined
              : wordOf(labels, kind, row.label),
        },
      ];
    });
  }, [named, kind, commands, labels]);
}

/** An element of `unit`, of any type, by its id. */
function elementOf(
  unit: KindUnit,
  id: Id
): DiagramNode | DiagramEdge | DiagramGroup | undefined {
  return (
    unit.node(id) ?? unit.edge(id) ?? unit.doc.groups?.find(g => g.id === id)
  );
}

const NO_SUBSCRIBE = (): (() => void) => () => {};

/** The geometry the canvas's session last drew, or null. */
function useGeometry(): Geometry | null {
  const editor = useSessionOf('useKindPanel');
  return useSyncExternalStore(
    editor?.subscribe ?? NO_SUBSCRIBE,
    () => editor?.getGeometry() ?? null,
    () => null
  );
}

/** Whether two values of a field are the same. */
function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  const x = a as KindSize;
  const y = b as KindSize;
  return x.w === y.w && x.h === y.h;
}

/** A value `read` may give: a field's value of its own sort. */
function isValue(type: KindFieldType, value: unknown): value is KindFieldValue {
  if (type === 'size')
    return (
      typeof value === 'object' &&
      value !== null &&
      typeof (value as KindSize).w === 'number' &&
      typeof (value as KindSize).h === 'number'
    );
  return (
    typeof value === 'boolean' ||
    typeof value === 'number' ||
    typeof value === 'string'
  );
}

/** What one row shows on the selection. */
interface RowSlice {
  readonly value: KindFieldValue | Mixed;
  readonly isSet: boolean | undefined;
  readonly disabled: boolean;
}

/** What one row shows on the selection, or undefined where it is not
 *  about every element selected. */
function rowSlice(
  row: KindPanelRow,
  unit: KindDrawn,
  s: StoreState
): RowSlice | undefined {
  let value: KindFieldValue | Mixed | undefined;
  let isSet: boolean | undefined;
  let locked = false;
  for (const id of unit.selection) {
    const el = elementOf(unit, id);
    let read: unknown;
    let set: unknown;
    try {
      read = el ? row.read(el, unit) : undefined;
      set = el && row.isSet ? row.isSet(el, unit) : undefined;
    } catch {
      read = undefined;
    }
    if (!isValue(row.type, read)) return undefined;
    value = value === undefined || sameValue(value, read) ? read : MIXED;
    if (row.isSet) isSet = isSet === true || set === true;
    if (lockedBy(s.doc, id) !== undefined) locked = true;
  }
  if (value === undefined) return undefined;
  const can = abilitiesOf(s.policy) as unknown as Record<string, boolean>;
  const off = (row.needs ?? []).some(a => can[a] !== true) || can.readOnly;
  return { value, isSet, disabled: locked || off === true };
}

/** What the panel shows, compared by its parts. */
interface PanelSlice {
  readonly kind: Kind | undefined;
  readonly unit: KindDrawn | undefined;
  readonly rows: readonly (RowSlice | undefined)[];
}

function samePanel(a: PanelSlice, b: PanelSlice): boolean {
  return (
    a.kind === b.kind &&
    a.rows.length === b.rows.length &&
    a.rows.every((r, i) => {
      const o = b.rows[i];
      return r === o
        ? true
        : r !== undefined &&
            o !== undefined &&
            sameValue(r.value, o.value) &&
            r.isSet === o.isSet &&
            r.disabled === o.disabled;
    })
  );
}

const NO_PANEL: PanelSlice = { kind: undefined, unit: undefined, rows: NONE };

/**
 * The fields the kind adds to the inspector (`Kind.panel`) for the
 * selection, when it lies in one unit of a kind (the library's own
 * sequence kind among them): each row whose `read` gives a value for
 * every element selected, with that value (`MIXED` when they differ),
 * where it is set by hand, its section, and `set` and `reset`, which run
 * the row's command as one undo step, through the canvas's session when
 * there is one. None with nothing selected, and none for a row whose
 * command no registry holds. Re-renders when a value, the kind, what is
 * drawn or the dictionary changes.
 */
export function useKindPanel(): readonly KindPanelField[] {
  const { store, commands, labels, editors } = useRootContext('useKindPanel');
  const drawn = useGeometry();
  const slice = useStoreSelector(
    store,
    s => {
      if (s.selection.length === 0) return NO_PANEL;
      const found = kindUnitOf(
        s.doc,
        kindsInForce(s.kinds),
        s.selection,
        drawn
      );
      if (!found?.kind.panel) return NO_PANEL;
      const { unit } = found;
      return {
        kind: found.kind,
        unit,
        rows: found.kind.panel.map(row => rowSlice(row, unit, s)),
      };
    },
    [drawn],
    samePanel
  );
  return useMemo(() => {
    const { kind, unit, rows } = slice;
    if (!kind?.panel || !unit) return NONE;
    return kind.panel.flatMap((row, i) => {
      const shown = rows[i];
      const command = fullName(kind, row.command);
      const entry = commands.get(command);
      if (shown === undefined || !entry) return [];
      /** Runs the command for `value` on the selection as it stands. */
      const write = (
        value: KindFieldValue | Partial<KindSize> | null,
        options?: RunOptions
      ) => {
        const state = store.getState();
        const found = kindUnitOf(
          state.doc,
          kindsInForce(state.kinds),
          state.selection,
          drawn
        );
        if (!found || found.kind !== kind) return;
        const now = found.unit;
        const runs: unknown[] = [];
        if (!row.args) {
          if (value === null) return;
          runs.push({ value });
        } else
          for (const id of now.selection) {
            const el = elementOf(now, id);
            if (!el) continue;
            let given = value;
            // A width or a height alone keeps the element's other side.
            if (row.type === 'size' && value !== null)
              given = {
                ...(row.read(el, now) as KindSize),
                ...(value as Partial<KindSize>),
              };
            runs.push(row.args(given as KindFieldValue | null, el, now));
          }
        const editor = editors.get();
        if (editor && !options && runs.length === 1) {
          editor.perform({ type: 'command', name: command, args: runs[0] });
          return;
        }
        runs.forEach((args, k) => {
          store.run(entry.run, args as never, {
            command,
            needs: entry.needs,
            ...(k === 0
              ? options
              : { merge: true, ifVersion: store.getState().version }),
          });
        });
      };
      return [
        {
          field: row.field,
          type: row.type,
          label: wordOf(labels, kind, row.field),
          value: shown.value,
          choices: (row.choices ?? []).map(c => ({
            value: c,
            label: wordOf(labels, kind, c),
          })),
          command,
          min: row.min,
          isSet: shown.isSet,
          resetLabel: wordOf(labels, kind, `reset-${row.field}`),
          disabled: shown.disabled,
          section: row.section,
          sectionLabel:
            row.section === undefined
              ? undefined
              : wordOf(labels, kind, row.section),
          set: (value, options) => write(value, options),
          reset: () => write(null),
        },
      ];
    });
  }, [slice, commands, labels, store, editors, drawn]);
}

/**
 * The nodes the kind offers (`Kind.nodes`), in its order, while the
 * selection lies in one unit of a kind or, with nothing selected, the
 * document is of a kind (or holds one unit of a kind only); none
 * otherwise. Each with its name in the dictionary's words and the node a
 * rail item places.
 */
export function useKindNodes(): readonly KindNodeOption[] {
  const { labels } = useRootContext('useKindNodes');
  const kind = useKindOf(undefined);
  return useMemo(() => {
    if (!kind?.nodes) return NONE;
    return Object.entries(kind.nodes).flatMap(([type, node]) =>
      node
        ? [
            {
              type,
              label: wordOf(labels, kind, type),
              spec: {
                shape: node.shape,
                ...(node.label === undefined ? {} : { label: node.label }),
                ...(node.w === undefined ? {} : { w: node.w }),
                ...(node.h === undefined ? {} : { h: node.h }),
                ...(node.style === undefined ? {} : { style: node.style }),
                ...(node.icon === undefined ? {} : { icon: node.icon }),
              },
              ...(node.icon === undefined ? {} : { icon: node.icon }),
            },
          ]
        : []
    );
  }, [kind, labels]);
}
