/*
 * `@drawsmith/core/kind-kit/test`: a kind checked with no browser. A kind
 * never sees an event, so everything a person does to its things is a
 * question asked of plain functions: where a drag would land, what a key
 * runs, what is read next, which handles show. `testKind` asks them the
 * way an editor does, over a document of the kind laid out by the kind's
 * own layout, and gives back plain values. It loads no test runner:
 * `checks()` throws a plain `Error` naming every check that failed, so it
 * works under any runner, or none.
 */

import type { Command } from '../commands/types';
import type {
  EdgePath,
  Geometry,
  NodeBox,
  Rect,
  Sizes,
} from '../geometry/types';
import type { Kind, KindKey, KindUnit, KindWalkKey } from '../kinds/kind';
import type { KindHandle } from '../kinds/look';
import type {
  KindContext,
  KindDrawn,
  KindStart,
  Landing,
  Move,
  Pointer,
  Way,
} from '../kinds/moves';
import { kindProblems } from '../kinds/problems';
import { shapesWithKinds } from '../kinds/shapes';
import { kindUnit, unmetNeeds } from '../kinds/unit';
import { wordsWithNumbers } from '../kinds/words';
import type {
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  Id,
  KindName,
  Point,
} from '../model/types';
import type { CommandEntry } from '../parts/command-entry';
import { commandRegistry, kindCommandProblems } from '../parts/commands';
import { shapeRegistry } from '../shapes/registry';
import { createDiagramStore } from '../store/store';

/** What `testKind` is given. */
export interface TestKindOptions {
  /** The document to test on, of the kind. Absent: an empty document of
   *  the kind. */
  readonly doc?: DiagramDoc;
  /** The ids selected. Absent: nothing. */
  readonly selection?: readonly Id[];
  /** Where each node is drawn, for a kind whose layout cannot answer at
   *  once (a built-in layout, or one with no `runNow`). Absent: worked out
   *  by the kind's `layout.runNow`, else read from the nodes' own `x`, `y`,
   *  `w` and `h`. */
  readonly boxes?: Readonly<Record<Id, Rect>>;
  /** The points each line is drawn through. Absent: as the kind's layout
   *  draws them, else a straight line between the middles of its ends. */
  readonly lines?: Readonly<Record<Id, readonly Point[]>>;
  /** How the page reads, which the kind's layout is told
   *  (`LayoutOptions.reading`). Absent: left to right. */
  readonly reading?: 'ltr' | 'rtl';
  /** The size a node is laid out at, since nothing is measured here.
   *  Absent: its own `w` and `h`, else 120 by 40. */
  size?(node: DiagramNode): { w: number; h: number };
}

/** Where the pointer goes in `land`: a point, or a point with more of a
 *  `Pointer` (where the press was, Alt held). */
export type TestPointer =
  | Point
  | {
      readonly at: Point;
      /** Where the press was. Absent: the middle of the first thing
       *  moved. */
      readonly from?: Point;
      /** Alt held, for a move that lands copies. */
      readonly copy?: boolean;
      /** Whether places pull, and how near. Absent: they pull from 6
       *  units. */
      readonly reach?: number;
      /** The name of the handle the drag began from, for a move started
       *  from one of the kind's handles. Absent: none. */
      readonly handle?: string;
    };

/** One check `checks()` ran: its name and, when it failed, why. */
export interface KindCheck {
  readonly name: string;
  readonly ok: boolean;
  /** What was found, for one that failed. */
  readonly detail?: string;
}

/** A kind under test over one document; see `testKind`. Every answer is a
 *  plain value, and what changes the document gives a new `KindTest` over
 *  the changed one. */
export interface KindTest {
  /** The kind. */
  readonly kind: Kind;
  /** The document, as the kind's commands have left it. */
  readonly doc: DiagramDoc;
  /** The ids selected. */
  readonly selection: readonly Id[];
  /** What keeps the kind from being drawn or edited, each a sentence:
   *  `kindProblems` and `kindCommandProblems` together. */
  problems(): string[];
  /** Where each node and line is drawn, as the moves read it. */
  drawn(): {
    readonly boxes: ReadonlyMap<Id, Rect>;
    readonly lines: ReadonlyMap<Id, readonly Point[]>;
  };
  /** What a move of the kind's reads here: the unit with its boxes and
   *  lines, as an editor makes it. Nothing is measured: `least` gives the
   *  node's own height. */
  context(): KindContext;
  /** The same document with `ids` selected. */
  select(ids: readonly Id[]): KindTest;
  /** Where the move named `move` would land `ids` (the selection when
   *  absent) with the pointer at `pointer`: one frame of a drag, asked
   *  with nothing changed. */
  land(move: string, pointer: TestPointer, ids?: readonly Id[]): Landing | null;
  /** What one press of an arrow key does with the move named `move`. */
  step(
    move: string,
    way: Way,
    ids?: readonly Id[],
    far?: boolean,
    handle?: string
  ): Landing | null;
  /** The document after a drop: what `land` gives, run as an editor runs
   *  it. Unchanged when it lands nowhere or runs nothing. */
  drop(move: string, pointer: TestPointer, ids?: readonly Id[]): KindTest;
  /** The document after a command, the kind's by its short name or a
   *  built-in, run on the selection as one undo step. Throws when no
   *  command has that name. */
  run(command: string, args?: unknown): KindTest;
  /** The document after a key of the kind's, by its chord as the kind
   *  writes it. A key that walks gives the document with the selection
   *  moved. Throws when the kind has no such key. */
  key(chord: string): KindTest;
  /** Where a node and a line added here would land: `editing.add` and
   *  `editing.connect`, asked as an editor asks them. Null when the kind
   *  gives none. */
  add(node: { readonly [field: string]: unknown }, at: Point): Landing | null;
  /** What a line drawn from `from` would do with the pointer at `at`. */
  connect(from: Id, at: Point): Landing | null;
  /** The unit's things in the order they are read, with what is drawn. */
  order(): readonly Id[];
  /** Where an arrow that walks goes from `from`. */
  walk(from: Id, way: Way): Id | undefined;
  /** The handles shown by `id`, as when it is selected, or only hovered. */
  handles(id: Id, how?: 'selected' | 'hovered'): readonly KindHandle[];
  /** The elements that lack something `editing.needs` says they need. */
  unmet(): readonly Id[];
  /** The kind's text for the document, and the document read back from
   *  it. Null when the kind does not both read and write. */
  roundTrip(): {
    text: string;
    doc: DiagramDoc | null;
    again: string | null;
  } | null;
  /** The sentences the kind adds to a description of the document. */
  describe(): readonly string[];
  /**
   * The standard checks, each in turn: no problems, a place for every
   * node, no two nodes on top of each other, an order that names each
   * thing once, every move and step answering for every thing it is for
   * with commands that exist, every key, menu row, panel row and handle
   * running a command that runs, every handle with a word, nothing
   * lacking what it needs, the text read back the same, every prefix of
   * it read without a throw and with the ids it had, and the rules run.
   * Gives the list when all pass, and throws an `Error` naming each one
   * that failed otherwise.
   */
  checks(): readonly KindCheck[];
}

const DEFAULT_SIZE = { w: 120, h: 40 };
/** How near a line a point counts as on it, in the diagram's units. */
const LINE_REACH = 4;

/** The commands of the kind, and the built-ins, by the name a kind's
 *  key, row or landing gives: the kind's own under `<kind>/<short>`. */
function commandNamed(
  kind: Kind,
  short: string
): { name: string; entry: CommandEntry } | undefined {
  const registry = commandRegistry(undefined, [kind]);
  const own = `${kind.name}/${short}`;
  const name = registry.get(own) ? own : short;
  const entry = registry.get(name);
  return entry ? { name, entry } : undefined;
}

/** The steps a landing's `run` names, each a command and its arguments,
 *  or undefined when any names no command. */
function stepsOf(
  kind: Kind,
  run: Landing['run'],
  ids: readonly Id[]
): { name: string; args: unknown }[] | undefined {
  if (run === undefined) return [];
  const list = (Array.isArray(run) ? run : [run]) as readonly (
    | string
    | { command: string; args?: unknown }
  )[];
  const out: { name: string; args: unknown }[] = [];
  for (const one of list) {
    const short = typeof one === 'string' ? one : one.command;
    const found = commandNamed(kind, short);
    if (!found) return undefined;
    out.push({
      name: found.name,
      args: typeof one === 'string' ? { ids } : one.args,
    });
  }
  return out;
}

/** The middle of a box. */
function middle(b: Rect): Point {
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
}

/** How far `p` is from the stretch from `a` to `b`. */
function away(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = dx * dx + dy * dy;
  const t =
    len === 0
      ? 0
      : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len));
  return Math.hypot(a.x + t * dx - p.x, a.y + t * dy - p.y);
}

/** The element of `doc` with this id. */
function elementOf(
  doc: DiagramDoc,
  id: Id
): DiagramNode | DiagramEdge | DiagramGroup | undefined {
  return (
    doc.nodes.find(n => n.id === id) ??
    doc.edges.find(e => e.id === id) ??
    doc.groups?.find(g => g.id === id)
  );
}

/** The sizes a layout is given, from the nodes' own sizes. */
function sizesOf(doc: DiagramDoc, options: TestKindOptions): Sizes {
  return {
    nodes: doc.nodes
      .filter(n => !n.hidden)
      .map(n => {
        const s = options.size?.(n) ?? {
          w: n.w ?? DEFAULT_SIZE.w,
          h: n.h ?? DEFAULT_SIZE.h,
        };
        return { id: n.id, w: s.w, h: s.h };
      }),
    groupTitles: [],
    edgeLabels: [],
  };
}

/** What the kind's layout gives for `doc` at once, or undefined. */
function laidOut(
  kind: Kind,
  doc: DiagramDoc,
  options: TestKindOptions
): { doc: DiagramDoc; edges?: readonly EdgePath[] } | undefined {
  const layout = kind.layout;
  if (!layout || typeof layout === 'string' || !layout.runNow) return undefined;
  return layout.runNow(JSON.parse(JSON.stringify(doc)) as DiagramDoc, {
    shapes: shapeRegistry(shapesWithKinds(undefined, [kind])),
    sizes: sizesOf(doc, options),
    ...(options.reading === 'rtl' ? { reading: 'rtl' as const } : {}),
  });
}

/** Where the nodes and lines of `doc` are drawn. */
function drawnOf(
  kind: Kind,
  doc: DiagramDoc,
  options: TestKindOptions,
  given: boolean
): { boxes: Map<Id, Rect>; lines: Map<Id, readonly Point[]> } {
  const boxes = new Map<Id, Rect>();
  const lines = new Map<Id, readonly Point[]>();
  const sizes = new Map(sizesOf(doc, options).nodes.map(s => [s.id, s]));
  const laid = given && options.boxes ? undefined : laidOut(kind, doc, options);
  const placedDoc = laid?.doc ?? doc;
  for (const n of placedDoc.nodes) {
    if (n.hidden) continue;
    const box = given ? options.boxes?.[n.id] : undefined;
    if (box) {
      boxes.set(n.id, box);
      continue;
    }
    if (n.x === undefined || n.y === undefined) continue;
    const s = sizes.get(n.id) ?? DEFAULT_SIZE;
    boxes.set(n.id, { x: n.x, y: n.y, w: n.w ?? s.w, h: n.h ?? s.h });
  }
  for (const path of laid?.edges ?? []) lines.set(path.id, path.points);
  for (const e of doc.edges) {
    if (e.hidden || lines.has(e.id)) continue;
    const points = given ? options.lines?.[e.id] : undefined;
    if (points) {
      lines.set(e.id, points);
      continue;
    }
    const a = boxes.get(e.from);
    const b = boxes.get(e.to);
    if (a && b) lines.set(e.id, [middle(a), middle(b)]);
  }
  return { boxes, lines };
}

/** Whether two boxes overlap by more than a hair. */
function overlap(a: Rect, b: Rect): boolean {
  return (
    a.x + 0.5 < b.x + b.w &&
    b.x + 0.5 < a.x + a.w &&
    a.y + 0.5 < b.y + b.h &&
    b.y + 0.5 < a.y + a.h
  );
}

/**
 * A kind under test, over `options.doc`: everything a person does to its
 * things asked as an editor asks it, with no browser. Boxes come from the
 * kind's own `layout.runNow` when it has one, else from `options.boxes`
 * or the nodes' own places. The document is one unit of the kind: a
 * region of the kind on a larger canvas is tested as a document of its
 * own.
 *
 * ```ts
 * const t = testKind(timeline, { doc })
 * t.land('event', { x: 420, y: 20 }, ['a'])   // where a drag would land
 * t.select(['a']).key('Enter').doc            // what Enter makes
 * t.checks()                                  // the standard set
 * ```
 */
export function testKind(kind: Kind, options: TestKindOptions = {}): KindTest {
  const doc: DiagramDoc = options.doc ?? {
    version: 1,
    kind: kind.name as KindName,
    nodes: [],
    edges: [],
  };
  return tested(kind, doc, options.selection ?? [], options, true);
}

function tested(
  kind: Kind,
  doc: DiagramDoc,
  selection: readonly Id[],
  options: TestKindOptions,
  given: boolean
): KindTest {
  let drawnNow:
    | { boxes: Map<Id, Rect>; lines: Map<Id, readonly Point[]> }
    | undefined;
  const drawn = () => {
    drawnNow ??= drawnOf(kind, doc, options, given);
    return drawnNow;
  };
  const unit = (): KindUnit => {
    const u = kindUnit(doc, null, { selection });
    if (!u) throw new Error('testKind: the document has no unit');
    return u;
  };
  // The boxes and lines given hold while the document is the same one,
  // as when only the selection changes.
  const next = (after: DiagramDoc, select: readonly Id[]): KindTest =>
    tested(kind, after, select, options, given && after === doc);

  const context = (
    start?: KindStart,
    memo: Record<string, unknown> = {},
    handle?: string
  ): KindContext => {
    const u = unit();
    const now = drawn();
    return {
      ...u,
      boxes: now.boxes,
      lines: now.lines,
      start: start ?? { doc: u.doc, boxes: now.boxes, lines: now.lines },
      memo,
      ...(handle !== undefined ? { handle } : {}),
      words: wordsWithNumbers({ ...kind.words }, String),
      number: n => String(n),
      origin: null,
      hit(at) {
        const nodes = [...u.doc.nodes].reverse();
        for (const n of nodes) {
          const b = now.boxes.get(n.id);
          if (
            b &&
            at.x >= b.x &&
            at.x <= b.x + b.w &&
            at.y >= b.y &&
            at.y <= b.y + b.h
          )
            return n.id;
        }
        for (const e of u.doc.edges) {
          const p = now.lines.get(e.id) ?? [];
          for (let i = 0; i + 1 < p.length; i++)
            if (away(at, p[i] as Point, p[i + 1] as Point) <= LINE_REACH)
              return e.id;
        }
        return undefined;
      },
      locked: id => elementOf(doc, id)?.locked === true,
      layout(inner) {
        const laid = laidOut(kind, inner, options);
        if (!laid) return undefined;
        const sizes = new Map(
          sizesOf(inner, options).nodes.map(s => [s.id, s])
        );
        const nodes: NodeBox[] = [];
        for (const n of laid.doc.nodes) {
          if (n.hidden || n.x === undefined || n.y === undefined) continue;
          const s = sizes.get(n.id) ?? DEFAULT_SIZE;
          nodes.push({
            id: n.id,
            x: n.x,
            y: n.y,
            w: n.w ?? s.w,
            h: n.h ?? s.h,
          });
        }
        const edges = [...(laid.edges ?? [])];
        const xs = nodes.flatMap(b => [b.x, b.x + b.w]);
        const ys = nodes.flatMap(b => [b.y, b.y + b.h]);
        const geometry: Geometry = {
          nodes,
          groups: [],
          edges,
          bounds:
            nodes.length > 0
              ? {
                  x: Math.min(...xs),
                  y: Math.min(...ys),
                  w: Math.max(...xs) - Math.min(...xs),
                  h: Math.max(...ys) - Math.min(...ys),
                }
              : { x: 0, y: 0, w: 0, h: 0 },
        };
        return geometry;
      },
      after(run) {
        const steps = stepsOf(kind, run, selection);
        if (!steps || steps.length === 0) return undefined;
        const after = runSteps(doc, selection, steps);
        return after ? kindUnit(after.doc, null)?.doc : undefined;
      },
      least: (node, w) => ({ w, h: node.h ?? DEFAULT_SIZE.h }),
    };
  };

  /** Runs `steps` on a store over `from`, as one change each. */
  const runSteps = (
    from: DiagramDoc,
    select: readonly Id[],
    steps: readonly { name: string; args: unknown }[]
  ): { doc: DiagramDoc; selection: readonly Id[] } | undefined => {
    const store = createDiagramStore({ doc: from, kinds: [kind] });
    store.select(select);
    for (const s of steps) {
      const found = commandNamed(kind, s.name.replace(`${kind.name}/`, ''));
      if (!found) return undefined;
      const out = store.run(found.entry.run as Command<unknown>, s.args, {
        command: found.name,
        needs: found.entry.needs,
      });
      if (!out.ok) return undefined;
    }
    const st = store.getState();
    return { doc: st.doc, selection: st.selection };
  };

  const moveNamed = (name: string): Move => {
    const move = kind.editing?.moves?.[name];
    if (!move) throw new Error(`testKind: ${kind.name} has no move ${name}`);
    return move;
  };

  const pointerOf = (p: TestPointer, ids: readonly Id[]): Pointer => {
    const at = 'at' in p ? p.at : p;
    const first = drawn().boxes.get(ids[0] as Id);
    const from =
      ('at' in p ? p.from : undefined) ?? (first ? middle(first) : at);
    const reach = ('at' in p ? p.reach : undefined) ?? 6;
    return {
      at,
      by: { x: at.x - from.x, y: at.y - from.y },
      pull: reach > 0,
      reach,
      px: 1,
      ...('at' in p && p.copy ? { copy: true } : {}),
    };
  };

  const land = (
    name: string,
    p: TestPointer,
    ids: readonly Id[] = selection
  ): Landing | null =>
    moveNamed(name).land(
      context(undefined, {}, 'at' in p ? p.handle : undefined),
      ids,
      pointerOf(p, ids)
    );

  const step = (
    name: string,
    way: Way,
    ids: readonly Id[] = selection,
    far = false,
    handle?: string
  ): Landing | null =>
    moveNamed(name).step?.(context(undefined, {}, handle), ids, way, far, 10) ??
    null;

  const landed = (landing: Landing | null, ids: readonly Id[]): KindTest => {
    if (!landing?.run) return next(doc, selection);
    const steps = stepsOf(kind, landing.run, ids);
    if (!steps)
      throw new Error(
        `testKind: the landing names a command ${kind.name} does not have`
      );
    const after = runSteps(doc, ids, steps);
    if (!after) throw new Error('testKind: the landing could not be run');
    return next(after.doc, after.selection);
  };

  const run = (command: string, args?: unknown): KindTest => {
    const found = commandNamed(kind, command);
    if (!found) throw new Error(`testKind: no command is named ${command}`);
    const after = runSteps(doc, selection, [
      { name: found.name, args: args ?? {} },
    ]);
    if (!after) throw new Error(`testKind: ${command} could not be run`);
    return next(after.doc, after.selection);
  };

  const walk = (from: Id, way: Way): Id | undefined => {
    const w = kind.editing?.walk;
    if (!w) return undefined;
    const u = unit();
    const now = drawn();
    const at: KindDrawn = { ...u, boxes: now.boxes, lines: now.lines };
    return w(at, from, way);
  };

  const key = (chord: string): KindTest => {
    const bound = kind.keys?.[chord];
    if (bound === undefined)
      throw new Error(`testKind: ${kind.name} has no key ${chord}`);
    if (typeof bound === 'object' && 'walk' in bound) {
      const from = selection[0];
      const to =
        from === undefined
          ? undefined
          : walk(from, (bound as KindWalkKey).walk);
      return next(doc, to === undefined ? selection : [to]);
    }
    const k: KindKey =
      typeof bound === 'string' ? { command: bound } : (bound as KindKey);
    return run(k.command, k.args);
  };

  const order = (): readonly Id[] => {
    const o = kind.editing?.order;
    const u = unit();
    if (!o) return [...u.nodes.map(n => n.id), ...u.edges.map(e => e.id)];
    const now = drawn();
    return o(u.doc, { boxes: now.boxes, lines: now.lines });
  };

  const handles = (
    id: Id,
    how: 'selected' | 'hovered' = 'selected'
  ): readonly KindHandle[] => {
    if (!kind.handles) return [];
    const ctx =
      how === 'selected' && !selection.includes(id)
        ? next(doc, [id]).context()
        : context();
    const box = ctx.boxes.get(id);
    const points = ctx.lines.get(id);
    const xs = points?.map(p => p.x) ?? [];
    const ys = points?.map(p => p.y) ?? [];
    const around =
      box ??
      (points && points.length > 0
        ? {
            x: Math.min(...xs),
            y: Math.min(...ys),
            w: Math.max(...xs) - Math.min(...xs),
            h: Math.max(...ys) - Math.min(...ys),
          }
        : undefined);
    if (!around) return [];
    return kind.handles(ctx, {
      id,
      box: around,
      ...(points && !box ? { points } : {}),
      selected: how === 'selected',
      hovered: how === 'hovered',
    });
  };

  const roundTrip = () => {
    if (!kind.read || !kind.write) return null;
    const text = kind.write(doc);
    const read = kind.read(text, {});
    const again = read ? kind.write(read.doc) : null;
    return { text, doc: read?.doc ?? null, again };
  };

  const self: KindTest = {
    kind,
    doc,
    selection,
    problems: () => [...kindProblems(kind), ...kindCommandProblems(kind)],
    drawn,
    context: () => context(),
    select: ids => next(doc, ids),
    land,
    step,
    drop: (name, p, ids = selection) => landed(land(name, p, ids), ids),
    run,
    key,
    add: (node, at) =>
      kind.editing?.add?.(context(), node, pointerOf(at, [])) ?? null,
    connect: (from, at) =>
      kind.editing?.connect?.(context(), from, pointerOf(at, [from])) ?? null,
    order,
    walk,
    handles,
    unmet: () => unmetNeeds(doc, [kind]),
    roundTrip,
    describe: () => kind.describe?.(unit().doc, { ...kind.words }) ?? [],
    checks: () => standardChecks(self),
  };
  return self;
}

/** The checks `KindTest.checks` runs, in order. */
function standardChecks(t: KindTest): readonly KindCheck[] {
  const out: KindCheck[] = [];
  const check = (name: string, body: () => string | undefined) => {
    let detail: string | undefined;
    try {
      detail = body();
    } catch (error) {
      detail = `threw: ${error instanceof Error ? error.message : String(error)}`;
    }
    out.push(
      detail === undefined ? { name, ok: true } : { name, ok: false, detail }
    );
  };
  const { kind, doc } = t;
  const shown = doc.nodes.filter(n => !n.hidden);
  const words = kind.words ?? {};
  /** What is wrong with a run, or undefined: every command it names must
   *  exist and run on this document. */
  const runs = (
    run: Landing['run'] | KindHandle['run']
  ): string | undefined => {
    if (run === undefined) return undefined;
    const list = Array.isArray(run) ? run : [run];
    for (const one of list as (
      | string
      | { command: string; args?: unknown }
    )[]) {
      const name = typeof one === 'string' ? one : one.command;
      if (!commandNamed(kind, name)) return `runs ${name}, which no command is`;
    }
    return undefined;
  };

  check('the kind has no problems', () => {
    const p = t.problems();
    return p.length > 0 ? p.join('; ') : undefined;
  });

  check('every node has a place', () => {
    const { boxes } = t.drawn();
    const missing = shown.filter(n => !boxes.has(n.id)).map(n => n.id);
    return missing.length > 0
      ? `no place for ${missing.join(', ')}`
      : undefined;
  });

  check('no two nodes stand on each other', () => {
    const { boxes } = t.drawn();
    const list = [...boxes];
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const [a, ra] = list[i] as [Id, Rect];
        const [b, rb] = list[j] as [Id, Rect];
        if (overlap(ra, rb)) return `${a} and ${b} overlap`;
      }
    return undefined;
  });

  // A kind with problems cannot be given to an editor, so nothing more
  // is asked of it.
  if (out.some(c => !c.ok && c.name === 'the kind has no problems'))
    return verdict(kind, out);

  check('the order names each thing once', () => {
    const ids = t.order();
    const seen = new Set<Id>();
    for (const id of ids) {
      if (seen.has(id)) return `${id} comes twice`;
      if (!elementOf(doc, id)) return `${id} is not in the document`;
      seen.add(id);
    }
    return undefined;
  });

  const ctx = t.context();
  for (const [name, move] of Object.entries(kind.editing?.moves ?? {})) {
    check(`the move ${name} answers for every thing it is for`, () => {
      const things = [...doc.nodes, ...doc.edges].filter(el =>
        move.of ? move.of(el, ctx) : true
      );
      const { boxes, lines } = t.drawn();
      const places = [...boxes.values()].map(middle);
      for (const el of things) {
        const here = boxes.get(el.id) ?? undefined;
        const at = here
          ? middle(here)
          : (lines.get(el.id)?.[0] ?? { x: 0, y: 0 });
        for (const to of [at, ...places]) {
          const landing = t.land(name, { at: to, from: at }, [el.id]);
          if (
            landing &&
            landing.word !== undefined &&
            typeof landing.word !== 'string'
          )
            return `a landing of ${el.id} has a word that is not text`;
          const bad = landing ? runs(landing.run) : undefined;
          if (bad) return `${el.id}: ${bad}`;
          // What the drop runs, runs.
          if (landing?.run) t.drop(name, { at: to, from: at }, [el.id]);
        }
        if (move.step)
          for (const way of ['left', 'right', 'up', 'down'] as const) {
            const landing = t.step(name, way, [el.id]);
            const bad = landing ? runs(landing.run) : undefined;
            if (bad) return `${el.id} ${way}: ${bad}`;
          }
      }
      return undefined;
    });
  }

  check('every key runs', () => {
    const first = [...shown.map(n => n.id), ...doc.edges.map(e => e.id)][0];
    for (const chord of Object.keys(kind.keys ?? {})) {
      const bound = kind.keys?.[chord];
      if (typeof bound === 'object' && bound !== null && 'walk' in bound) {
        const to = first === undefined ? undefined : t.walk(first, bound.walk);
        if (to !== undefined && !elementOf(doc, to))
          return `${chord} walks to ${to}, which is not in the document`;
        continue;
      }
      const command =
        typeof bound === 'string' ? bound : (bound as KindKey).command;
      if (!commandNamed(kind, command))
        return `${chord} runs ${command}, which no command is`;
      (first === undefined ? t : t.select([first])).key(chord);
    }
    return undefined;
  });

  check('every menu row and panel field runs', () => {
    const first = shown[0]?.id;
    const on = first === undefined ? t : t.select([first]);
    for (const row of kind.menu ?? [])
      if (row.command !== undefined) on.run(row.command, row.args);
    const { boxes, lines } = t.drawn();
    for (const row of kind.panel ?? []) {
      if (first === undefined) break;
      const node = doc.nodes.find(n => n.id === first) as DiagramNode;
      const unit: KindDrawn = {
        ...(kindUnit(doc, null, { selection: [first] }) as KindUnit),
        boxes,
        lines,
      };
      const value = row.read(node, unit);
      if (value !== undefined)
        on.run(row.command, row.args ? row.args(value, node, unit) : { value });
    }
    return undefined;
  });

  check('every handle has a word and does one thing', () => {
    const moves = kind.editing?.moves ?? {};
    const grips = new Set(Object.values(moves).map(m => m.grip ?? 'body'));
    for (const el of [...shown, ...doc.edges])
      for (const how of ['selected', 'hovered'] as const)
        for (const h of t.handles(el.id, how)) {
          const named = `${el.id} ${h.name}`;
          if ((h.run === undefined) === (h.grip === undefined))
            return `${named} must run a command or be a grip, one of the two`;
          // A button that runs a built-in command is named by the
          // editor's own word for it.
          const builtIn = typeof h.run === 'string' && !kind.commands?.[h.run];
          if (!Object.hasOwn(words, h.label ?? h.name) && !builtIn)
            return `${named} has no word under ${h.label ?? h.name}`;
          if (h.grip !== undefined && !grips.has(h.grip))
            return `${named} is the grip ${h.grip}, which no move has`;
          if (h.run !== undefined) {
            const bad = runs(h.run);
            if (bad) return `${named}: ${bad}`;
            const one = h.run;
            t.select([el.id]).run(
              typeof one === 'string' ? one : one.command,
              typeof one === 'string' ? undefined : one.args
            );
          }
        }
    return undefined;
  });

  check('nothing lacks what it needs', () => {
    const lacking = t.unmet();
    return lacking.length > 0
      ? `${lacking.join(', ')} lack what they need`
      : undefined;
  });

  check('its text reads back the same', () => {
    const trip = t.roundTrip();
    if (!trip) return undefined;
    if (!trip.doc) return 'read gives nothing for what write wrote';
    if (trip.again !== trip.text)
      return 'the text read back writes differently';
    // Every prefix, as text arriving a little at a time, reads with no
    // throw and keeps each id it gave.
    const read = kind.read as NonNullable<Kind['read']>;
    let before = new Map<Id, string>();
    for (let i = 0; i <= trip.text.length; i++) {
      const part = read(trip.text.slice(0, i), { streaming: true });
      const now = new Map<Id, string>();
      for (const n of part?.doc.nodes ?? []) now.set(n.id, 'node');
      for (const e of part?.doc.edges ?? []) now.set(e.id, `${e.from}>${e.to}`);
      for (const [id, what] of before)
        if (what === 'node' && now.get(id) !== 'node')
          return `${id} was lost when more text arrived`;
      before = now;
    }
    return undefined;
  });

  check('the description and the rules run', () => {
    const lines = t.describe();
    if (!Array.isArray(lines) || lines.some(l => typeof l !== 'string'))
      return 'describe gives something other than sentences';
    for (const [name, rule] of Object.entries(kind.rules ?? {})) {
      const found = rule.check(kindUnit(doc, null)?.doc ?? doc);
      if (!Array.isArray(found)) return `the rule ${name} gives no list`;
    }
    return undefined;
  });

  return verdict(kind, out);
}

/** `out` when every check passed, else an error naming each that failed. */
function verdict(kind: Kind, out: readonly KindCheck[]): readonly KindCheck[] {
  const failed = out.filter(c => !c.ok);
  if (failed.length > 0)
    throw new Error(
      `${kind.name} failed ${failed.length} of ${out.length} checks:\n${failed
        .map(c => `- ${c.name}: ${c.detail}`)
        .join('\n')}`
    );
  return out;
}
