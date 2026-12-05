/* What a kind brings, said as plain data: for a page of docs about it, a
   prompt that asks a model for its diagrams, or a host's own tooling. It
   reads the kind object and runs none of its functions. */

import type { Kind, KindKey, KindWalkKey } from '../kinds/kind';
import type { Way } from '../kinds/moves';

/** One of a kind's moves, as `describeKind` tells it. */
export interface MoveDescription {
  /** The move's name in `editing.moves`. */
  readonly name: string;
  /** What is pressed to start it: `body`, a part, or a handle's grip. */
  readonly grip: string;
  /** Whether each frame runs as the pointer moves: `asked` when the move
   *  decides at each press. */
  readonly live: boolean | 'asked';
  /** Whether arrow keys step it, and which of the editor's two chords:
   *  `move` or `resize`. Absent: no keys. */
  readonly keys?: 'move' | 'resize';
  /** Whether Alt with a drag lands copies. */
  readonly copies: boolean;
  /** The editor's switches it needs on. */
  readonly needs: readonly string[];
}

/** One of a kind's commands. */
export interface CommandDescription {
  /** Its short name, as the kind's keys, menu and landings name it. */
  readonly name: string;
  /** The name it is run by in an editor: `<kind>/<short>`, or for the
   *  kind's own form of a built-in, the built-in's name. */
  readonly runAs: string;
  /** Its name in words. */
  readonly word: string;
  /** The editor's switches it needs on. */
  readonly needs: readonly string[];
  /** True for the kind's own form of a built-in command (`deleteElements`,
   *  `duplicate`, `paste`), which runs in the built-in's place inside the
   *  kind's units. */
  readonly replaces: boolean;
}

/** One of a kind's keys. */
export interface KeyDescription {
  /** The chord, as the kind writes it (`Enter`, `Alt+ArrowUp`). */
  readonly chord: string;
  /** The command it runs, by the name the kind gives it. Absent for a key
   *  that walks. */
  readonly command?: string;
  /** The arguments it runs the command with. Absent: none. */
  readonly args?: unknown;
  /** For a key that walks, the way it goes. */
  readonly walk?: Way;
}

/** A node a kind offers to add. */
export interface NodeDescription {
  /** Its type's name. */
  readonly type: string;
  /** Its shape. */
  readonly shape: string;
  /** Its name in words. */
  readonly word: string;
}

/** What a kind brings, as `describeKind` gives it. Plain data, which
 *  `JSON.stringify` writes whole. */
export interface KindDescription {
  readonly name: string;
  /** Its name in words. */
  readonly label: string;
  /** How its things are placed: a built-in layout's name, `own` for a
   *  layout of its own, or `none` for a document's own layout. */
  readonly layout: string;
  /** True when its own layout can also answer at once (`runNow`), so its
   *  moves can be live. */
  readonly laidOutAtOnce: boolean;
  /** `branches` when its lines are drawn as a tree's. */
  readonly lines?: 'branches';
  /** Whether its things on a free canvas are one unit. */
  readonly grouped?: 'always' | 'never';
  /** What its `editing` says, each facet as given (absent when not). */
  readonly editing: {
    readonly byPosition?: boolean;
    readonly bends?: boolean;
    readonly ends?: boolean;
  };
  /** Which of the kind's answers it gives, by field name, in the order
   *  `Kind` lists them: `editing.add`, `look`, `read` and the rest. */
  readonly answers: readonly string[];
  readonly moves: readonly MoveDescription[];
  readonly commands: readonly CommandDescription[];
  readonly keys: readonly KeyDescription[];
  readonly nodes: readonly NodeDescription[];
  /** Its context menu rows, each a command, or the action a row does in
   *  its place, and its word. */
  readonly menu: readonly { readonly command: string; readonly word: string }[];
  /** Its inspector fields, each with its type and the command that
   *  writes it. */
  readonly panel: readonly {
    readonly field: string;
    readonly type: string;
    readonly choices?: readonly string[];
    readonly command: string;
    readonly word: string;
  }[];
  /** Its rules, by the name a finding gives (`<kind>/<rule>`). */
  readonly rules: readonly string[];
  /** Its words, by key. */
  readonly words: Readonly<Record<string, string>>;
}

/** The built-in commands a kind may give its own form of. */
const REPLACES: readonly string[] = ['deleteElements', 'duplicate', 'paste'];

/** The functions a kind may give, under the names `answers` lists. */
const ANSWERS = [
  'editing.needs',
  'editing.add',
  'editing.connect',
  'editing.connectsFrom',
  'editing.order',
  'editing.walk',
  'describe',
  'canConnect',
  'look',
  'handles',
  'read',
  'write',
] as const;

/** A key's words made from it, as an editor shows a key with no word:
 *  `addAfter` reads `Add after`. */
function fromKey(key: string): string {
  const text = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[\s\-_.:/]+/)
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * What `kind` brings, as plain data: its name and words, how it is laid
 * out and edited, its moves, commands, keys, nodes, menu rows, inspector
 * fields and rules, and which of its answers it gives. For a page that
 * documents a kind, a prompt that teaches a model to write its diagrams,
 * or a check of a host's own. It reads the object alone and runs none of
 * its functions, so it is the same on a server and in a page.
 */
export function describeKind(kind: Kind): KindDescription {
  const words: Record<string, string> = { ...kind.words };
  const word = (key: string) => words[key] ?? fromKey(key);
  const label =
    typeof kind.label === 'string' && kind.label.trim() !== ''
      ? kind.label
      : fromKey(String(kind.name).replace(/^custom:/, ''));
  const layout =
    typeof kind.layout === 'string'
      ? kind.layout
      : kind.layout
        ? 'own'
        : 'none';
  const editing = kind.editing ?? {};
  const has = (path: (typeof ANSWERS)[number]) => {
    const [head, tail] = path.split('.') as [string, string | undefined];
    const field = tail
      ? (editing as Record<string, unknown>)[tail]
      : (kind as unknown as Record<string, unknown>)[head];
    return typeof field === 'function';
  };
  const moves = Object.entries(editing.moves ?? {}).map(
    ([name, move]): MoveDescription => ({
      name,
      grip: move.grip ?? 'body',
      live: typeof move.live === 'function' ? 'asked' : move.live === true,
      ...(move.step
        ? {
            keys:
              move.keys ??
              ((move.grip ?? 'body') === 'body' ? 'move' : 'resize'),
          }
        : {}),
      copies: move.copies === true,
      needs: [...(move.needs ?? [])],
    })
  );
  const commands = Object.entries(kind.commands ?? {}).flatMap(
    ([name, entry]): CommandDescription[] =>
      entry
        ? [
            {
              name,
              runAs: REPLACES.includes(name) ? name : `${kind.name}/${name}`,
              word: word(name),
              needs: [...(entry.needs ?? [])],
              replaces: REPLACES.includes(name),
            },
          ]
        : []
  );
  const keys = Object.entries(kind.keys ?? {}).map(
    ([chord, key]): KeyDescription => {
      if (typeof key === 'string') return { chord, command: key };
      if ('walk' in key) return { chord, walk: (key as KindWalkKey).walk };
      const k = key as KindKey;
      return {
        chord,
        command: k.command,
        ...(k.args !== undefined ? { args: k.args } : {}),
      };
    }
  );
  const nodes = Object.entries(kind.nodes ?? {}).map(
    ([type, node]): NodeDescription => ({
      type,
      shape: node.shape,
      word: word(type),
    })
  );
  return {
    name: kind.name,
    label,
    layout,
    laidOutAtOnce:
      typeof kind.layout === 'object' &&
      typeof kind.layout.runNow === 'function',
    ...(kind.lines ? { lines: kind.lines } : {}),
    ...(kind.grouped ? { grouped: kind.grouped } : {}),
    editing: {
      ...(editing.byPosition !== undefined
        ? { byPosition: editing.byPosition }
        : {}),
      ...(editing.bends !== undefined ? { bends: editing.bends } : {}),
      ...(editing.ends !== undefined ? { ends: editing.ends } : {}),
    },
    answers: ANSWERS.filter(has),
    moves,
    commands,
    keys,
    nodes,
    menu: (kind.menu ?? []).map(row => ({
      command: row.command ?? row.action ?? '',
      word: word(row.label ?? row.command ?? row.action ?? ''),
    })),
    panel: (kind.panel ?? []).map(row => ({
      field: row.field,
      type: row.type,
      ...(row.choices ? { choices: [...row.choices] } : {}),
      command: row.command,
      word: word(row.field),
    })),
    rules: Object.keys(kind.rules ?? {}).map(rule => `${kind.name}/${rule}`),
    words,
  };
}
