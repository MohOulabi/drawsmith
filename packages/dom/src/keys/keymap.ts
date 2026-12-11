// The editor's keyboard map as data: a list of bindings a host can replace,
// extend or trim, and `createKeymap`, which turns the list into the function
// from a key event to what to do that the session calls.

import type { Kind } from '@drawsmith/core';
import { type EditingModel, kindCommandName } from '@drawsmith/core/edit';
import type { EditorAction } from '../session/keymap';
import {
  chordId,
  eventIds,
  formatKeys,
  isEditableTarget,
  type KeyEventFields,
  type Platform,
} from './chord';

/** Runs a command from the registry by name. */
export interface CommandRequest {
  readonly type: 'command';
  readonly name: string;
  readonly args?: unknown;
}

/** What a key asks the editor to do: one of the session's own actions, or
 *  a command by name. */
export type KeyResult = EditorAction | CommandRequest;

interface BindingFields {
  /** The chord, such as `Mod+Z`, `Shift+ArrowLeft` or `Alt+Shift+H`. `Mod`
   *  is Command on Apple platforms and Control elsewhere. */
  readonly keys: string;
  /** `canvas` (the default): not while the person types in a text field.
   *  `always`: in text fields too, as Escape is. `row`: only while a row
   *  of a table or a class box is selected (`StoreState.row`), and not in
   *  a text field; there it wins over a binding without it on the same
   *  chord, as ArrowDown selects the next row rather than moving the
   *  box. */
  readonly when?: 'canvas' | 'always' | 'row';
  /** Whether a held key repeats it. Absent: it runs once per press. */
  readonly repeat?: boolean;
  /** Only on this platform. Absent: on both. */
  readonly platform?: Platform;
  /** Only in diagrams of this kind: `mindmap` for a mind map's own keys
   *  (Tab adds a child there), `sequence`, or the name of a kind or a
   *  layout of the host's own (`custom:timeline`). What decides is where
   *  the selection is: the region it all lies in, or with nothing
   *  selected the document itself. There it wins over a binding for
   *  every diagram on the same chord that comes before it. Absent: in
   *  every diagram. */
  readonly kind?: EditingModel;
}

/** Runs a command in the registry, with `args` when given. */
export interface CommandBinding extends BindingFields {
  readonly command: string;
  readonly args?: unknown;
}

/** Asks the session for one of its own actions. */
export interface ActionBinding extends BindingFields {
  readonly action: EditorAction;
}

/** One key and what it does. */
export type KeyBinding = CommandBinding | ActionBinding;

/** The session's action a kind's key that walks asks for, by its way. */
const WALKS = {
  left: 'selectLeft',
  right: 'selectRight',
  up: 'selectUp',
  down: 'selectDown',
} as const;

/**
 * The keys the kinds `kinds` bring, as bindings: each chord of a kind's
 * `keys`, for that kind alone (`kind`), running the kind's own command of
 * that short name under its full name (`custom:timeline/addAfter`) or
 * else the built-in command named, and a key that walks (`{ walk }`)
 * asking for the session's own action that way. Put them after the
 * bindings they should win over: `defaultBindings(kinds)` is the list an
 * editor given kinds starts from.
 */
export function kindBindings(kinds: readonly Kind[] | undefined): KeyBinding[] {
  const out: KeyBinding[] = [];
  if (!Array.isArray(kinds)) return out;
  for (const kind of kinds as readonly Kind[])
    for (const [keys, value] of Object.entries(kind?.keys ?? {})) {
      const key = typeof value === 'string' ? { command: value } : value;
      if (key && 'walk' in key) {
        const type = WALKS[key.walk];
        const { walk: _walk, ...rest } = key;
        if (type)
          out.push({
            ...rest,
            keys,
            action: { type },
            kind: kind.name as EditingModel,
          });
        continue;
      }
      if (typeof key?.command !== 'string') continue;
      const { command, ...rest } = key;
      out.push({
        ...rest,
        keys,
        command: kind.commands?.[command]
          ? kindCommandName(kind, command)
          : command,
        kind: kind.name as EditingModel,
      });
    }
  return out;
}

/** Options of `createKeymap` and `findConflicts`. */
export interface KeymapOptions {
  readonly platform: Platform;
}

/** The function `createKeymap` gives, with what it was made from. */
export interface Keymap {
  /** What to do for a key, or null to leave it alone. */
  (event: KeyEventFields): KeyResult | null;
  readonly bindings: readonly KeyBinding[];
  readonly platform: Platform;
  /** The binding a chord is bound to, whatever the target and repeat. A
   *  session may prevent the browser's default for a key this finds even
   *  when the handler gave null, so a held Mod+D does not reach the
   *  browser's own shortcut. */
  find(event: KeyEventFields): KeyBinding | undefined;
  /** The keys of the binding in force for a command with these arguments
   *  (absent and `{}` are the same), the first in the list when it has
   *  several. */
  shortcut(command: string, args?: unknown): string | undefined;
  /** The keys of the binding in force for one of the session's actions
   *  (`undo`), a host action by its name, or a tool by the name
   *  `toolActionName` gives it (`tool:text`), the first in the list when
   *  it has several. */
  actionShortcut(name: string): string | undefined;
}

/** The command a binding runs, its action's type, the name of a host
 *  action, or a tool's name as `toolActionName` gives it. */
export function bindingName(b: KeyBinding): string {
  if ('command' in b) return b.command;
  const a = b.action;
  if (a.type === 'tool') return toolActionName(a.tool, a.node?.shape);
  return a.type === 'host' ? a.name : a.type;
}

/** The name a binding that chooses a tool goes by, for `actionShortcut`,
 *  `removeBinding` and `rebind`: `tool:<tool>`, or `tool:place:<shape>`
 *  for one that arms a shape for placing (`tool:place:rect`). */
export function toolActionName(tool: string, shape?: string): string {
  return tool === 'place' ? `tool:place:${shape ?? 'rect'}` : `tool:${tool}`;
}

function applies(b: KeyBinding, platform: Platform): boolean {
  return b.platform === undefined || b.platform === platform;
}

/** True when two arguments are equal as JSON, keys in the same order;
 *  absent equals `{}`. */
export function sameArgs(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? {}) === JSON.stringify(b ?? {});
}

function resultOf(b: KeyBinding): KeyResult {
  if (!('command' in b)) return b.action;
  return b.args === undefined
    ? { type: 'command', name: b.command }
    : { type: 'command', name: b.command, args: b.args };
}

/** The binding in force for each chord of `bindings` on `platform`, in
 *  every diagram and in each model of editing a binding names: a later one
 *  wins, and a binding for every diagram is in force in such a diagram
 *  too, until one of its own comes after it. Given a model, the map in
 *  force there. */
function layered(
  bindings: readonly KeyBinding[],
  platform: Platform
): (kind: EditingModel | undefined) => Map<string, KeyBinding> {
  const map = new Map<string, KeyBinding>();
  const own = new Map<EditingModel, Map<string, KeyBinding>>();
  for (const b of bindings)
    if (b.kind !== undefined && applies(b, platform))
      own.set(b.kind, new Map());
  for (const b of bindings) {
    if (!applies(b, platform)) continue;
    const id = chordId(b.keys, platform);
    if (b.kind === undefined) {
      map.set(id, b);
      for (const m of own.values()) m.set(id, b);
    } else own.get(b.kind)?.set(id, b);
  }
  return kind => (kind !== undefined && own.get(kind)) || map;
}

/**
 * The function from a key event to what to do, for the session. A key goes
 * to the binding in force for its chord on `platform` (a later binding for
 * the same chord wins), and is left alone (null) when nothing is bound,
 * when it was typed into a text field and the binding is not `always`, or
 * when it is a held key's repeat and the binding does not `repeat`.
 */
export function createKeymap(
  bindings: readonly KeyBinding[],
  options: KeymapOptions
): Keymap {
  const { platform } = options;
  // The bindings for while a row is selected are kept the same way apart,
  // and looked in first while one is.
  const plain = layered(
    bindings.filter(b => b.when !== 'row'),
    platform
  );
  const rowed = layered(
    bindings.filter(b => b.when === 'row'),
    platform
  );
  const results = new Map(bindings.map(b => [b, resultOf(b)]));
  const lookIn = (
    m: Map<string, KeyBinding>,
    e: KeyEventFields
  ): KeyBinding | undefined => {
    for (const id of eventIds(e)) {
      const b = m.get(id);
      if (b) return b;
    }
    return undefined;
  };
  const find = (e: KeyEventFields): KeyBinding | undefined =>
    (e.row ? lookIn(rowed(e.kind), e) : undefined) ?? lookIn(plain(e.kind), e);
  const handler = (e: KeyEventFields): KeyResult | null => {
    const b = find(e);
    if (!b) return null;
    if (b.when !== 'always' && (e.editable ?? isEditableTarget(e.target)))
      return null;
    if (e.repeat && !b.repeat) return null;
    return results.get(b) ?? null;
  };
  /** Whether `b` is the binding in force for its chord where it applies. */
  const inForce = (b: KeyBinding): boolean =>
    (b.when === 'row' ? rowed : plain)(b.kind).get(
      chordId(b.keys, platform)
    ) === b;
  const shortcut = (command: string, args?: unknown): string | undefined =>
    bindings.find(
      b =>
        'command' in b &&
        b.command === command &&
        sameArgs(b.args, args) &&
        inForce(b)
    )?.keys;
  const actionShortcut = (name: string): string | undefined =>
    bindings.find(
      b =>
        !('command' in b) &&
        bindingName(b) === name &&
        applies(b, platform) &&
        inForce(b)
    )?.keys;
  return Object.assign(handler, {
    bindings,
    platform,
    find,
    shortcut,
    actionShortcut,
  });
}

/** The list with `binding` added at the end, so it wins any chord it
 *  shares. */
export function addBinding(
  bindings: readonly KeyBinding[],
  binding: KeyBinding
): KeyBinding[] {
  return [...bindings, binding];
}

/** The list without the bindings of a command or action (`duplicate`,
 *  `undo`). */
export function removeBinding(
  bindings: readonly KeyBinding[],
  name: string
): KeyBinding[] {
  return bindings.filter(b => bindingName(b) !== name);
}

/**
 * The list with a command or action on new keys: its bindings (only those
 * with these `args` when given) are replaced, where the first of them
 * stood, by one for each of `keys`, with the first one's other fields.
 * Throws when nothing is bound to the name, since a misspelt name would
 * otherwise do nothing.
 */
export function rebind(
  bindings: readonly KeyBinding[],
  name: string,
  keys: string | readonly string[],
  args?: unknown
): KeyBinding[] {
  const hit = (b: KeyBinding) =>
    bindingName(b) === name &&
    (args === undefined || ('command' in b && sameArgs(b.args, args)));
  const at = bindings.findIndex(hit);
  const first = bindings[at];
  if (!first) throw new Error(`rebind: nothing is bound to ${name}`);
  const list = typeof keys === 'string' ? [keys] : keys;
  const { platform: _, ...rest } = first;
  const fresh = list.map(k => ({ ...rest, keys: k }) as KeyBinding);
  const out = bindings.filter(b => !hit(b));
  out.splice(at, 0, ...fresh);
  return out;
}

/** The list without whatever is bound to a chord on `platform` (on either
 *  platform when absent), to turn a default off. A binding for both
 *  platforms that `platform` takes off stays for the other one. */
export function unbindKeys(
  bindings: readonly KeyBinding[],
  keys: string,
  platform?: Platform
): KeyBinding[] {
  const hits = (b: KeyBinding, p: Platform) =>
    applies(b, p) && chordId(b.keys, p) === chordId(keys, p);
  return bindings.flatMap((b): KeyBinding[] => {
    if (!platform) return hits(b, 'apple') || hits(b, 'other') ? [] : [b];
    if (!hits(b, platform)) return [b];
    const other: Platform = platform === 'apple' ? 'other' : 'apple';
    return b.platform ? [] : [{ ...b, platform: other }];
  });
}

/** Two or more bindings for one chord. The last one is in force. */
export interface KeyConflict {
  /** The chord as the platform shows it, such as `⌘D`. */
  readonly label: string;
  readonly bindings: readonly KeyBinding[];
}

/** The chords bound more than once on a platform, for a host that wants to
 *  warn. */
export function findConflicts(
  bindings: readonly KeyBinding[],
  options: KeymapOptions
): KeyConflict[] {
  const { platform } = options;
  const groups = new Map<string, KeyBinding[]>();
  for (const b of bindings) {
    if (!applies(b, platform)) continue;
    // A binding for one model of editing meets only the others for it,
    // and one for while a row is selected only the others for that.
    const row = b.when === 'row' ? 'row' : '';
    const id = `${b.kind ?? ''}|${row}|${chordId(b.keys, platform)}`;
    groups.set(id, [...(groups.get(id) ?? []), b]);
  }
  return [...groups.values()]
    .filter(g => g.length > 1)
    .map(g => ({
      label: formatKeys((g[0] as KeyBinding).keys, { platform }),
      bindings: g,
    }));
}
