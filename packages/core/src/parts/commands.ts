/* Named commands: the built-ins and a host's own. Editing code: this file
   is reached only through `@drawsmith/core/edit`. */

import {
  addActivation,
  addChild,
  addConnectedNode,
  addFragment,
  addMessage,
  addNode,
  addNote,
  addRow,
  addSection,
  addSibling,
  addWaypoint,
  align,
  alignLifelineTops,
  autoLayout,
  autoLayoutSelection,
  bringForward,
  bringToFront,
  clearWaypoints,
  connect,
  connectSelected,
  deleteElements,
  distribute,
  duplicate,
  flip,
  frameSelection,
  group,
  indent,
  insertTemplate,
  keepDrawnSpacing,
  matchSize,
  mergeEnds,
  moveActivation,
  moveBy,
  moveFragment,
  moveGroup,
  moveLane,
  moveLifeline,
  moveMessage,
  moveNote,
  moveRow,
  moveSection,
  moveSibling,
  moveUnder,
  moveWaypoint,
  outdent,
  paste,
  patch,
  reconnect,
  relabel,
  relabelGroup,
  relabelSection,
  removeRow,
  removeSection,
  removeWaypoint,
  reorderByOne,
  reorderElement,
  resize,
  resizeActivation,
  resizeBy,
  resizeSelection,
  reverseEdge,
  rotate,
  sendBackward,
  sendToBack,
  separateEnds,
  setBackdrop,
  setBackground,
  setCollapsed,
  setCreatedBy,
  setDestroyedBy,
  setDirection,
  setDocIcon,
  setFragmentRange,
  setFrame,
  setGrid,
  setGridSize,
  setGroup,
  setHidden,
  setLabelAt,
  setLayout,
  setLocked,
  setRow,
  setStack,
  setWaypoints,
  spaceLifelines,
  styleSelection,
  tidy,
  tidySelection,
  tidySequence,
  toggleGrid,
  ungroup,
} from '../commands';
import { ABILITIES } from '../commands/policy';
import type { Command, CommandResult } from '../commands/types';
import type { Geometry } from '../geometry/types';
import {
  type KindCommand,
  type KindForm,
  REPLACEABLE_COMMANDS,
} from '../kinds/commands';
import {
  KIND_FIELD_TYPES,
  type Kind,
  type KindMenuAction,
} from '../kinds/kind';
import type { KindDrawn } from '../kinds/moves';
import { isOwnKindName } from '../kinds/problems';
import { kindUnit, unitHolding } from '../kinds/unit';
import { applyOps } from '../ops/apply';
import type { Op } from '../ops/types';
import { definitionsError } from '../shapes/registry';
import type { ApplyResult, DiagramStore, RunOptions } from '../store/store';
import type { CommandEntry } from './command-entry';
import {
  functionsProblem,
  listProblems,
  nameProblem,
  type Registry,
  registryFor,
} from './registry';

export {
  type KindCommand,
  type KindCommandContext,
  type KindCommands,
  type KindForm,
  type KindFormContext,
  type KindTypes,
  REPLACEABLE_COMMANDS,
  type ReplaceableCommand,
} from '../kinds/commands';
export type { CommandEntry } from './command-entry';

/** The built-in commands, by their stable names: the names they are
 *  exported under. */
export const BUILTIN_COMMANDS: Readonly<Record<string, Command<never>>> = {
  addChild,
  addConnectedNode,
  addMessage,
  addNode,
  addRow,
  addSibling,
  addWaypoint,
  align,
  autoLayout,
  autoLayoutSelection,
  bringForward,
  bringToFront,
  clearWaypoints,
  connect,
  connectSelected,
  deleteElements,
  distribute,
  duplicate,
  frameSelection,
  group,
  indent,
  insertTemplate,
  matchSize,
  moveBy,
  moveGroup,
  moveLane,
  moveLifeline,
  moveMessage,
  reorderByOne,
  moveRow,
  moveSibling,
  moveUnder,
  moveWaypoint,
  outdent,
  paste,
  patch,
  reconnect,
  relabel,
  removeRow,
  removeWaypoint,
  relabelGroup,
  reorderElement,
  resize,
  resizeBy,
  rotate,
  flip,
  resizeSelection,
  reverseEdge,
  mergeEnds,
  separateEnds,
  sendBackward,
  sendToBack,
  setBackdrop,
  setBackground,
  setCollapsed,
  setDirection,
  setDocIcon,
  setFrame,
  setGrid,
  setGridSize,
  setGroup,
  setHidden,
  setLabelAt,
  setLayout,
  setLocked,
  setRow,
  setStack,
  setWaypoints,
  styleSelection,
  tidy,
  tidySelection,
  toggleGrid,
  ungroup,
  // The parts of a sequence diagram.
  addActivation,
  addFragment,
  addNote,
  addSection,
  alignLifelineTops,
  moveActivation,
  moveFragment,
  moveNote,
  moveSection,
  relabelSection,
  removeSection,
  resizeActivation,
  setCreatedBy,
  setDestroyedBy,
  setFragmentRange,
  spaceLifelines,
  tidySequence,
  keepDrawnSpacing,
};

/** The built-in commands and those a host gave, by name. */
export type CommandRegistry = Registry<CommandEntry>;

/** Why a host's command cannot be used, or undefined when it can. */
export function commandProblem(entry: CommandEntry): string | undefined {
  const name = (entry as { name?: unknown } | undefined)?.name;
  if (typeof name === 'string' && Object.hasOwn(BUILTIN_COMMANDS, name))
    return `${name} is a built-in command; host commands are named custom:<name>`;
  // A kind's command is named by its kind (`mindmap/<short>` for the
  // library's own names), which `kindCommandProblems` has checked.
  const named = isKindCommand(entry?.run)
    ? { ...entry, name: 'custom:x' }
    : entry;
  return (
    functionsProblem(named, ['run']) ??
    (entry.label !== undefined && typeof entry.label !== 'string'
      ? 'label must be a string'
      : entry.takesArgs !== undefined && typeof entry.takesArgs !== 'boolean'
        ? 'takesArgs must be true or false'
        : entry.needs !== undefined && !isAbilityList(entry.needs)
          ? `needs must be a list of ${ABILITIES.slice(0, -1).join(', ')} and ${ABILITIES.at(-1)}`
          : undefined)
  );
}

function isAbilityList(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.every(a => (ABILITIES as readonly unknown[]).includes(a))
  );
}

/** Every problem that keeps a list of commands from being used.
 *  @internal */
export function commandListProblems(list: unknown): string[] {
  return listProblems('commands', list, commandProblem);
}

type Rec = Record<string, unknown>;

const isRecord = (v: unknown): v is Rec =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** A command's short name: letters and digits, then also `.`, `_` and
 *  `-`. */
const SHORT_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/** The actions a kind's menu row may do (`KindMenuAction`). */
const MENU_ACTIONS: readonly KindMenuAction[] = [
  'selectConnected',
  'selectReachable',
  'selectFollowing',
  'selectContents',
];

const isReplaceable = (name: string): boolean =>
  (REPLACEABLE_COMMANDS as readonly string[]).includes(name);

/** The words for the commands a kind may give its own form of. */
const REPLACEABLE_WORDS = `${REPLACEABLE_COMMANDS.slice(0, -1).join(', ')} and ${REPLACEABLE_COMMANDS.at(-1)}`;

/**
 * Everything that keeps what only an editor reads of `kind` (its
 * `commands`, `nodes`, `menu`, `panel`, `keys` and `canConnect`) from
 * being used, each
 * as a sentence naming its place (`keys["Enter"]: no command is named
 * addAfer`): a command that is not an object with `run` or carries a
 * `label` (its name is the kind's word), a short name that is a built-in
 * command's and not one of `REPLACEABLE_COMMANDS`, a node type with no
 * shape, a panel row of a type not in `KindFieldType` or with an `args`,
 * `isSet`, `min`, `needs` or `section` of the wrong sort, a key, menu row or
 * panel row that names neither one of the kind's own commands nor a
 * built-in one, a menu row whose action is not a `KindMenuAction` or
 * that names a command too, a `canConnect` that is not a function. Empty when they
 * can be used.
 * It never throws, whatever it is given. `kindProblems` says the rest.
 */
export function kindCommandProblems(kind: Kind): string[] {
  if (!isRecord(kind)) return [];
  const out: string[] = [];
  if (kind.canConnect !== undefined && typeof kind.canConnect !== 'function')
    out.push(
      'canConnect must be a function from a line to whether it may be made'
    );
  const commands = kind.commands as unknown;
  const own = new Set<string>();
  if (commands !== undefined && !isRecord(commands))
    out.push('commands must be an object');
  else if (commands)
    for (const [short, entry] of Object.entries(commands)) {
      const at = `commands.${short}`;
      own.add(short);
      if (Object.hasOwn(BUILTIN_COMMANDS, short) && !isReplaceable(short))
        out.push(
          `${at}: ${short} is a built-in command a kind cannot give its own form of (only ${REPLACEABLE_WORDS}); give the command another name`
        );
      else if (
        !SHORT_NAME_RE.test(short) ||
        // The library's own names have no `custom:`; their commands are
        // named `mindmap/<short>`, held to the same length.
        nameProblem(
          `${isOwnKindName(kind.name) ? 'custom:' : ''}${kind.name}/${short}`
        ) !== undefined
      )
        out.push(
          `${at}: a command's name is letters, digits, ., _ or -, and ${kind.name}/${short} must be no longer than a name may be`
        );
      if (!isRecord(entry)) {
        out.push(`${at} must be an object with run`);
        continue;
      }
      if (entry.label !== undefined)
        out.push(
          `${at}.label: a kind's command is named in the kind's words, under ${short}`
        );
      const { label: _label, ...checked } = entry;
      const p = commandProblem({
        ...checked,
        name: 'custom:x',
      } as unknown as CommandEntry);
      if (p) out.push(`${at}.${p}`);
    }
  const known = (command: unknown) =>
    typeof command === 'string' &&
    (own.has(command) || Object.hasOwn(BUILTIN_COMMANDS, command));
  const nodes = kind.nodes as unknown;
  if (nodes !== undefined && !isRecord(nodes))
    out.push('nodes must be an object of node types by name');
  else if (nodes)
    for (const [type, node] of Object.entries(nodes)) {
      const at = `nodes.${type}`;
      if (!isRecord(node) || typeof node.shape !== 'string')
        out.push(`${at} must be an object with shape`);
      else {
        if (node.label !== undefined && typeof node.label !== 'string')
          out.push(`${at}.label must be a string`);
        for (const side of ['w', 'h'] as const)
          if (
            node[side] !== undefined &&
            !(typeof node[side] === 'number' && (node[side] as number) > 0)
          )
            out.push(`${at}.${side} must be a number above 0`);
      }
    }
  const editing = kind.editing as unknown;
  if (isRecord(editing)) {
    const moves = editing.moves;
    if (moves !== undefined && !isRecord(moves))
      out.push('editing.moves must be an object of moves by name');
    else if (moves)
      for (const [name, move] of Object.entries(moves)) {
        const at = `editing.moves.${name}`;
        if (!isRecord(move) || typeof move.land !== 'function')
          out.push(`${at} must be an object with land`);
        else
          for (const f of ['of', 'step'] as const)
            if (move[f] !== undefined && typeof move[f] !== 'function')
              out.push(`${at}.${f} must be a function`);
      }
    for (const f of ['add', 'connect'] as const)
      if (editing[f] !== undefined && typeof editing[f] !== 'function')
        out.push(
          `editing.${f} must be a function that gives a landing or null`
        );
  }
  const menu = kind.menu as unknown;
  if (menu !== undefined && !Array.isArray(menu))
    out.push('menu must be a list of rows');
  else if (menu)
    menu.forEach((row: unknown, i) => {
      const at = `menu[${i}]`;
      if (isRecord(row) && row.action !== undefined) {
        if (row.command !== undefined || row.args !== undefined)
          out.push(`${at}: a row with an action takes no command or args`);
        else if (!MENU_ACTIONS.includes(row.action as KindMenuAction))
          out.push(`${at}.action must be one of ${MENU_ACTIONS.join(', ')}`);
      } else if (!isRecord(row) || !known(row.command))
        out.push(
          `${at}: command must name one of the kind's own commands or a built-in one`
        );
      if (
        isRecord(row) &&
        row.label !== undefined &&
        typeof row.label !== 'string'
      )
        out.push(`${at}.label must be the key of one of the kind's words`);
    });
  const panel = kind.panel as unknown;
  if (panel !== undefined && !Array.isArray(panel))
    out.push('panel must be a list of rows');
  else if (panel)
    panel.forEach((row: unknown, i) => {
      const at = `panel[${i}]`;
      if (!isRecord(row)) {
        out.push(`${at} must be an object with field, type, read and command`);
        return;
      }
      if (typeof row.field !== 'string' || row.field === '')
        out.push(`${at}.field must name the field`);
      if (!(KIND_FIELD_TYPES as readonly unknown[]).includes(row.type))
        out.push(`${at}.type must be one of ${KIND_FIELD_TYPES.join(', ')}`);
      if (typeof row.read !== 'function')
        out.push(`${at}.read must be a function from an element to its value`);
      if (!known(row.command))
        out.push(
          `${at}: command must name one of the kind's own commands or a built-in one`
        );
      if (
        row.type === 'choice' &&
        !(
          Array.isArray(row.choices) &&
          row.choices.length > 0 &&
          row.choices.every(c => typeof c === 'string')
        )
      )
        out.push(`${at}.choices must be a list of strings for a choice`);
      for (const key of ['args', 'isSet'] as const)
        if (row[key] !== undefined && typeof row[key] !== 'function')
          out.push(`${at}.${key} must be a function of an element`);
      if (
        row.min !== undefined &&
        (typeof row.min !== 'number' || !Number.isFinite(row.min))
      )
        out.push(`${at}.min must be a number`);
      if (row.needs !== undefined && !isAbilityList(row.needs))
        out.push(
          `${at}.needs must be a list of ${ABILITIES.slice(0, -1).join(', ')} and ${ABILITIES.at(-1)}`
        );
      if (
        row.section !== undefined &&
        (typeof row.section !== 'string' || row.section === '')
      )
        out.push(`${at}.section must be the key of one of the kind's words`);
    });
  const keys = kind.keys as unknown;
  if (keys !== undefined && !isRecord(keys)) out.push('keys must be an object');
  else if (keys)
    for (const [chord, value] of Object.entries(keys)) {
      const at = `keys[${JSON.stringify(chord)}]`;
      if (chord.trim() === '') out.push(`${at}: a chord must name a key`);
      const command = isRecord(value) ? value.command : value;
      if (isRecord(value) && value.walk !== undefined) {
        if (!['left', 'right', 'up', 'down'].includes(value.walk as string))
          out.push(`${at}.walk must be left, right, up or down`);
        if (command !== undefined)
          out.push(`${at} must have a command or a walk, not both`);
      } else if (typeof command !== 'string' || command === '')
        out.push(`${at} must be a command's name, or an object with command`);
      else if (!own.has(command) && !Object.hasOwn(BUILTIN_COMMANDS, command))
        out.push(
          `${at}: no command is named ${command}, among the kind's own or the built-in ones`
        );
      if (!isRecord(value)) continue;
      if (value.repeat !== undefined && typeof value.repeat !== 'boolean')
        out.push(`${at}.repeat must be true or false`);
      if (
        value.when !== undefined &&
        value.when !== 'canvas' &&
        value.when !== 'always'
      )
        out.push(`${at}.when must be canvas or always`);
      if (
        value.platform !== undefined &&
        value.platform !== 'apple' &&
        value.platform !== 'other'
      )
        out.push(`${at}.platform must be apple or other`);
    }
  return out;
}

const NOTHING: CommandResult = { ops: [] };

/** The name a kind's command is run under: `<kind>/<short>`. A short name
 *  that is one of `REPLACEABLE_COMMANDS` is the built-in's own. */
export function kindCommandName(kind: Kind, short: string): string {
  return isReplaceable(short) ? short : `${kind.name}/${short}`;
}

/** A kind's command as the store runs one: in the unit of the kind the
 *  selection lies in, and doing nothing where it lies in none. */
function kindRun(kind: Kind, command: KindCommand<never>): Command<never> {
  const run: Command<never> = (ctx, args) => {
    const place = unitHolding(ctx.doc, ctx.kinds, kind, ctx.selection);
    const unit =
      place &&
      kindUnit(ctx.doc, place.region, {
        selection: ctx.selection,
        newId: ctx.newId,
      });
    return unit ? command.run({ ...ctx, unit }, args) : NOTHING;
  };
  KIND_RUNS.add(run);
  return run;
}

/** Every kind's command as the store runs one. */
const KIND_RUNS = /* @__PURE__ */ new WeakSet<object>();

/** Whether `command` is a kind's own command, which may give a selection
 *  with no ops: the store then only selects (a walk between its things).
 *  @internal */
export function isKindCommand(command: unknown): boolean {
  return typeof command === 'function' && KIND_RUNS.has(command);
}

/** The commands each list of kinds brings, made once per list. */
const KIND_ENTRIES = new WeakMap<object, readonly CommandEntry[]>();

/**
 * The commands the kinds `kinds` bring, each under its full name
 * (`custom:timeline/addAfter`), in the order of the kinds and of each
 * one's `commands`. A kind's own form of a built-in command is not
 * among them: it has no name of its own. Throws an error naming every
 * problem in a kind's `commands` and `keys` (`kindCommandProblems`).
 * @internal
 */
export function kindCommandEntries(
  kinds: readonly Kind[] | undefined
): readonly CommandEntry[] {
  // A list that is no list, and a kind that is no object, are for
  // whatever checks the kinds themselves to say (`kindProblems`).
  if (!Array.isArray(kinds)) return [];
  const known = KIND_ENTRIES.get(kinds);
  if (known) return known;
  const problems: string[] = [];
  kinds.forEach((kind: Kind, i) => {
    for (const p of kindCommandProblems(kind))
      problems.push(`kinds[${i}]: ${p}`);
  });
  if (problems.length > 0) throw definitionsError(problems);
  const out: CommandEntry[] = [];
  for (const kind of kinds as readonly Kind[])
    for (const [short, command] of Object.entries(kind?.commands ?? {})) {
      if (!command || isReplaceable(short)) continue;
      const { run: _run, ...rest } = command as KindCommand<never>;
      const word = kind.words?.[short];
      out.push({
        ...rest,
        ...(word === undefined ? {} : { label: word }),
        name: kindCommandName(kind, short),
        run: kindRun(kind, command as KindCommand<never>),
      });
    }
  KIND_ENTRIES.set(kinds, out);
  return out;
}

/** A kind's own form of the built-in command `name`, to run in its
 *  place: the form of the kind in one unit of which every one of `ids`
 *  lies, when that kind gives one. Undefined otherwise.
 *  @internal */
export function kindFormOf(
  kinds: readonly Kind[] | undefined,
  name: string,
  doc: Parameters<typeof unitHolding>[0],
  ids: readonly string[]
): { run: Command<never>; needs: KindCommand['needs'] } | undefined {
  if (!Array.isArray(kinds) || !isReplaceable(name)) return undefined;
  for (const kind of kinds) {
    const command = kind?.commands?.[name] as KindCommand<never> | undefined;
    if (!command || typeof command.run !== 'function') continue;
    const place = unitHolding(doc, kinds, kind, ids);
    if (!place) continue;
    const own = BUILTIN_COMMANDS[name] as Command<unknown>;
    return {
      needs: command.needs,
      run: (ctx, args) => {
        const unit = kindUnit(ctx.doc, place.region, {
          selection: ctx.selection,
          newId: ctx.newId,
        });
        if (!unit) return NOTHING;
        const builtin = (
          given: unknown,
          around?: { before?: readonly Op[]; after?: readonly Op[] }
        ): CommandResult => {
          const before = around?.before ?? [];
          const after = around?.after ?? [];
          let doc = ctx.doc;
          if (before.length > 0) {
            const applied = applyOps(doc, before);
            if (!applied.ok) return NOTHING;
            doc = applied.doc;
          }
          const out = own({ ...ctx, doc }, given);
          return { ...out, ops: [...before, ...out.ops, ...after] };
        };
        return (command as KindForm<unknown>).run(
          { ...ctx, unit, builtin },
          args as never
        );
      },
    };
  }
  return undefined;
}

/** Where things are drawn, read once per geometry. */
const DRAWN = new WeakMap<
  Pick<Geometry, 'nodes' | 'edges'>,
  Pick<KindDrawn, 'boxes' | 'lines'>
>();
const NOTHING_DRAWN: Pick<KindDrawn, 'boxes' | 'lines'> = {
  boxes: new Map(),
  lines: new Map(),
};

function drawnOf(
  g: Pick<Geometry, 'nodes' | 'edges'> | null | undefined
): Pick<KindDrawn, 'boxes' | 'lines'> {
  if (!g) return NOTHING_DRAWN;
  let out = DRAWN.get(g);
  if (!out) {
    out = {
      boxes: new Map(g.nodes.map(n => [n.id, n])),
      lines: new Map(g.edges.map(e => [e.id, e.points])),
    };
    DRAWN.set(g, out);
  }
  return out;
}

/**
 * The kind of the one unit every element of `ids` lies in, with that unit
 * as the kind's functions read it: what a context menu, an inspector or a
 * tool rail shows a kind's rows for. With no ids, the document when it is
 * of a kind, else the only unit of a kind it holds. Undefined where there
 * is none. The unit holds where things are drawn in `drawn` (an editor's
 * `getGeometry()`), empty without it, which a kind's panel rows read. A
 * page with no framework reads a kind's panel rows with it, as
 * `useKindPanel` does.
 */
export function kindUnitOf(
  doc: Parameters<typeof unitHolding>[0],
  kinds: readonly Kind[] | undefined,
  ids: readonly string[],
  drawn?: Pick<Geometry, 'nodes' | 'edges'> | null
): { kind: Kind; unit: KindDrawn } | undefined {
  if (!Array.isArray(kinds)) return undefined;
  for (const kind of kinds) {
    if (!kind) continue;
    const place = unitHolding(doc, kinds, kind, ids);
    const unit = place && kindUnit(doc, place.region, { selection: ids });
    if (unit) return { kind, unit: { ...unit, ...drawnOf(drawn) } };
  }
  return undefined;
}

/** The lists joined for each pair given, made once per pair. */
const JOINED = new WeakMap<object, WeakMap<object, readonly CommandEntry[]>>();
const NO_COMMANDS: readonly CommandEntry[] = Object.freeze([]);

/** A host's commands followed by those its kinds bring, as one list that
 *  is the same array for the same two lists. */
function joined(
  commands: readonly CommandEntry[] | undefined,
  kinds: readonly Kind[]
): readonly CommandEntry[] | undefined {
  const own = kindCommandEntries(kinds);
  if (own.length === 0 || !Array.isArray(commands ?? NO_COMMANDS))
    return commands;
  const first = commands ?? NO_COMMANDS;
  let byKinds = JOINED.get(first);
  if (!byKinds) {
    byKinds = new WeakMap();
    JOINED.set(first, byKinds);
  }
  let list = byKinds.get(kinds);
  if (!list) {
    list = [...first, ...own];
    byKinds.set(kinds, list);
  }
  return list;
}

/** The registry of built-in commands and a host's own. */
const hostRegistry: (list?: readonly CommandEntry[]) => CommandRegistry =
  /* @__PURE__ */ registryFor(
    'commands',
    commandProblem,
    Object.entries(BUILTIN_COMMANDS).map(([name, run]) => ({ name, run }))
  );

/**
 * The registry for a host's list of commands and its kinds: the
 * built-ins, then the list, then the commands each kind brings under
 * `<kind>/<short>`; see `registryFor`. The same lists give the same
 * registry. It throws an error naming every problem when a list cannot
 * be used.
 * @internal
 */
export function commandRegistry(
  list?: readonly CommandEntry[],
  kinds?: readonly Kind[]
): CommandRegistry {
  return hostRegistry(kinds === undefined ? list : joined(list, kinds));
}

/** Runs the command named `name`, a built-in, one of `commands` or one a
 *  kind the store holds brings (`custom:timeline/addAfter`), on `store`.
 *  Throws when no command has that name, or when the list cannot
 *  be used. */
export function runCommand(
  store: DiagramStore,
  commands: readonly CommandEntry[] | undefined,
  name: string,
  args?: unknown,
  options?: RunOptions
): ApplyResult {
  const entry = commandRegistry(commands, store.getState().kinds).get(name);
  if (!entry) throw new Error(`runCommand: no command is named ${name}`);
  return store.run(entry.run as Command<unknown>, args, {
    command: name,
    needs: entry.needs,
    ...options,
  });
}
