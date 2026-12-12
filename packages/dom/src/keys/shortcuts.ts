// The keys in force as a list a host can draw: what each does, named in
// the editor's words, its chords written for the platform, the group it
// is shown under, the kind it belongs to, and whether it does anything
// where the selection is now. The groups are read from the bindings
// themselves, so a new key lands in a group with nobody keeping a list.

import type { EditingModel } from '@drawsmith/core';
import {
  ABILITY_COMMANDS,
  type Ability,
  type CommandEntry,
  modelOf,
  type StoreState,
  unitsOf,
} from '@drawsmith/core/edit';
import { kindCommandWord, type Labels, wordsOf } from '../labels';
import { DEFAULT_LABELS } from '../labels/labels';
import { regionModel } from '../session/kind-landing';
import {
  ariaKeys,
  formatKeys,
  type KeyCap,
  type KeyEventFields,
  keyCaps,
  parseKeys,
} from './chord';
import { bindingName, type KeyBinding, type Keymap } from './keymap';

/** The groups shortcuts are shown under, in the order `listShortcuts`
 *  gives them: keys for the whole editor (undo, the command palette, the
 *  context menu), changing what is selected, moving the selection from
 *  thing to thing, moving and sizing, lines, the tools, the view, the
 *  rows of a table or class box, and a diagram kind's own keys. */
export const SHORTCUT_GROUPS = [
  'general',
  'edit',
  'select',
  'arrange',
  'lines',
  'tools',
  'view',
  'rows',
  'kind',
] as const;

/** A group of shortcuts (`SHORTCUT_GROUPS`). */
export type ShortcutGroup = (typeof SHORTCUT_GROUPS)[number];

/** One chord of a shortcut, written for the platform. */
export interface ShownChord {
  /** As bound, such as `Shift+Mod+Z`. */
  readonly keys: string;
  /** What to show a person: `⇧⌘Z`, or `Ctrl+Shift+Z`. */
  readonly label: string;
  /** The value for `aria-keyshortcuts`. */
  readonly aria: string;
  /** Its keys one by one, to draw as key caps. */
  readonly caps: readonly KeyCap[];
}

/** One thing the keys do, with every chord that does it. */
export interface KeyShortcut {
  /** Unique in the list. */
  readonly id: string;
  /** The command it runs or the action it asks for, by `bindingName`
   *  (`duplicate`, `undo`, `tool:place:rect`, a host action's name). */
  readonly name: string;
  /** What it is called: the host's word for its binding when
   *  `ShortcutOptions.label` gives one, else the kind's word for a kind's
   *  command, the command's own label, the dictionary's word for a
   *  built-in command, an action or a tool, or one made from its name.
   *  Bindings with the same name in one group are one shortcut. */
  readonly label: string;
  /** Its chords, in the order they are bound. */
  readonly chords: readonly ShownChord[];
  /** The bindings it was read from, so a host can tell commands with
   *  different arguments apart. */
  readonly bindings: readonly KeyBinding[];
  readonly group: ShortcutGroup;
  /** The kind it belongs to (`mindmap`, `custom:timeline`), for a kind's
   *  own key. */
  readonly kind?: string;
  /** The kind's name in the dictionary's words. */
  readonly kindLabel?: string;
  /** Whether one of its chords does it where the selection is now: false
   *  for a key of a kind the selection is not in, for a row's key while
   *  no row is selected, and for a key a kind takes over there. */
  readonly applies: boolean;
}

/** Where the selection is, as the keys read it, from `shortcutPlace`. */
export interface ShortcutPlace {
  /** The model of editing whose own keys apply to the selection, as the
   *  session reads it. */
  readonly model: EditingModel | null;
  /** Whether a row of a table or class box is selected. */
  readonly row: boolean;
  /** Every model of editing the document holds a unit of: the canvas's
   *  own, each region's and each unit of a host's kind. */
  readonly models: readonly string[];
  /** The three above in one string, which changes only when they do. */
  readonly key: string;
}

/** What `listShortcuts` reads besides the keymap. */
export interface ShortcutOptions {
  /** The words in force. Default `DEFAULT_LABELS`. */
  readonly labels?: Labels;
  /** The command registry's entry of a name, for a host command's label
   *  and the switches it needs, which say its group. */
  command?(name: string): CommandEntry | undefined;
  /** Where the selection is. Absent: nothing selected in a document that
   *  holds no kind, so no kind's keys are listed. */
  readonly place?: ShortcutPlace;
  /** A host's own word for a binding, such as `Align left edges` for
   *  `align` with `{ edge: 'left' }`; undefined to take the editor's. */
  label?(binding: KeyBinding): string | undefined;
}

/** The model of editing whose own keys apply to the selection: the one of
 *  the region it all lies in, or the canvas's with nothing selected. On a
 *  plain canvas with nothing selected it is that of the only unit of a
 *  host's kind the document holds, so the kind's keys reach it as its
 *  commands do. */
export function selectionModel(state: StoreState): EditingModel | null {
  const model = modelOf(state.doc, state.selection, state);
  if (model !== null || state.selection.length > 0) return model;
  const units = unitsOf(state.doc, state.kinds);
  return units.length === 1 && units[0]
    ? (units[0].kind.name as EditingModel)
    : null;
}

/** Where the selection of `state` is, as `listShortcuts` reads it. */
export function shortcutPlace(state: StoreState): ShortcutPlace {
  const { doc } = state;
  const model = selectionModel(state);
  const row = state.row !== null;
  const found = new Set<string>();
  const canvas = modelOf(doc, [], state);
  if (canvas) found.add(canvas);
  for (const g of doc.groups ?? []) {
    const m = g.layout && regionModel(doc, g.id, g.layout.name);
    if (m) found.add(m);
  }
  for (const u of unitsOf(doc, state.kinds)) found.add(u.kind.name);
  const models = [...found];
  return { model, row, models, key: `${model}|${row}|${models.join()}` };
}

const NO_PLACE: ShortcutPlace = {
  model: null,
  row: false,
  models: [],
  key: '',
};

/** The switches a built-in command falls under. */
function builtinNeeds(name: string): Ability[] {
  return (Object.keys(ABILITY_COMMANDS) as Ability[]).filter(a =>
    ABILITY_COMMANDS[a].includes(name)
  );
}

/** The group a binding is shown under, from what it is: a kind's or a
 *  row's own key, a command by the switches it falls under (connecting
 *  goes with lines; moving, sizing and turning with arrange; anything
 *  else with edit), an action by what it does. */
function groupOf(
  b: KeyBinding,
  entry: CommandEntry | undefined
): ShortcutGroup {
  if (b.kind !== undefined) return 'kind';
  if (b.when === 'row') return 'rows';
  if ('command' in b) {
    const needs: readonly string[] = entry?.needs?.length
      ? entry.needs
      : builtinNeeds(b.command);
    if (needs.includes('connect')) return 'lines';
    return needs.some(n => n === 'move' || n === 'resize' || n === 'rotate')
      ? 'arrange'
      : 'edit';
  }
  const type = b.action.type;
  if (type === 'tool') return 'tools';
  if (type === 'fit' || type === 'fitSelection') return 'view';
  if (/^(select|extend|follow|next|escape)/.test(type)) return 'select';
  return /Style$/.test(type) ? 'edit' : 'general';
}

/** What a binding is called (see `KeyShortcut.label`). */
function labelOf(
  b: KeyBinding,
  labels: Labels,
  entry: CommandEntry | undefined,
  own: ShortcutOptions['label']
): string {
  const given = own?.(b);
  if (given) return given;
  const words = (list: object, name: string): string | undefined =>
    Object.hasOwn(list, name)
      ? (list as Record<string, string>)[name]
      : undefined;
  if ('command' in b)
    return (
      kindCommandWord(labels, b.command) ??
      entry?.label ??
      words(labels.commands, b.command) ??
      wordsOf(b.command)
    );
  const a = b.action;
  if (a.type === 'tool')
    return a.tool === 'place'
      ? labels.shape(a.node?.shape ?? 'rect')
      : (words(labels.tools, a.tool) ?? wordsOf(a.tool));
  const name = bindingName(b);
  return words(labels.actions, name) ?? wordsOf(name);
}

/** A kind's name in the dictionary's words. */
function kindName(kind: string, labels: Labels): string {
  return (
    labels.kinds[kind]?.label ??
    (kind === 'mindmap'
      ? labels.mindMapRegion
      : kind === 'sequence'
        ? labels.sequenceRegion
        : wordsOf(kind))
  );
}

/**
 * The keys in force in `keymap` as a list to show a person: one entry per
 * thing they do, with every chord that does it written for the keymap's
 * platform, in the order of `SHORTCUT_GROUPS` and, within a group, of the
 * bindings. A binding another one takes over on every diagram is left
 * out, and so is a kind's key while the document holds nothing of that
 * kind (`ShortcutOptions.place`).
 */
export function listShortcuts(
  keymap: Keymap,
  options: ShortcutOptions = {}
): KeyShortcut[] {
  const { platform } = keymap;
  const labels = options.labels ?? DEFAULT_LABELS;
  const place = options.place ?? NO_PLACE;
  /** The binding in force for `b`'s chord, in a diagram of `kind` and
   *  with a row selected or not. */
  const inForce = (b: KeyBinding, kind: string | null, row: boolean) => {
    const c = parseKeys(b.keys, platform);
    const e: KeyEventFields = {
      key: c.key,
      ctrlKey: c.ctrl,
      metaKey: c.meta,
      altKey: c.alt,
      shiftKey: c.shift,
      ...(kind === null ? {} : { kind: kind as EditingModel }),
      ...(row ? { row } : {}),
    };
    return keymap.find(e);
  };
  const out = new Map<string, KeyShortcut & { chords: ShownChord[] }>();
  for (const b of keymap.bindings) {
    if (b.platform !== undefined && b.platform !== platform) continue;
    if (inForce(b, b.kind ?? null, b.when === 'row') !== b) continue;
    if (b.kind !== undefined && !place.models.includes(b.kind)) continue;
    const entry = 'command' in b ? options.command?.(b.command) : undefined;
    const group = groupOf(b, entry);
    const label = labelOf(b, labels, entry, options.label);
    const id = `${group}|${b.kind ?? ''}|${label}`;
    const applies = inForce(b, place.model, place.row) === b;
    const chord = {
      keys: b.keys,
      label: formatKeys(b.keys, { platform }),
      aria: ariaKeys(b.keys, { platform }),
      caps: keyCaps(b.keys, { platform }),
    };
    const had = out.get(id);
    if (had) {
      if (!had.chords.some(c => c.label === chord.label))
        had.chords.push(chord);
      out.set(id, {
        ...had,
        bindings: [...had.bindings, b],
        applies: had.applies || applies,
      });
      continue;
    }
    out.set(id, {
      id,
      name: bindingName(b),
      label,
      chords: [chord],
      bindings: [b],
      group,
      ...(b.kind !== undefined
        ? { kind: b.kind, kindLabel: kindName(b.kind, labels) }
        : {}),
      applies,
    });
  }
  return [...out.values()].sort(
    (a, b) =>
      SHORTCUT_GROUPS.indexOf(a.group) - SHORTCUT_GROUPS.indexOf(b.group)
  );
}
