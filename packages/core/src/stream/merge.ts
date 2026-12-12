/* Merging a document that arrives, as text read so far, with the canvas a
   person is editing. Three values are compared for every element and every
   group of fields that must agree: what the writing last wrote there (the
   base), what the canvas holds now, and what the text says now. Where the
   canvas still equals the base nobody else touched it, and it takes the
   text's value; where it differs, somebody changed it, and it stays.

   The writing acts only on what it wrote. It knows its elements by the id
   the text gave them, through a map to the id on the canvas, and an id that
   something else holds (on the canvas, or in a step above the writing's
   own) is never taken: the element gets a fresh one. What a person deleted
   is left out, with the lines to it, and in a tree with the branch under
   it. What a person holds, and what is locked, is not changed.

   What the text no longer says is taken back: an element the writing
   wrote and nobody touched is removed, unless something that stays names
   it, and a field the text gave and no longer gives is cleared. A place
   the editor gave is never cleared. What the text adds goes after the
   last element of its list that comes before it in the text, so the
   lists keep the text's order; what is already on the canvas is never
   moved in its list, and one a person moved ahead of others is passed
   over, since time runs in list order in a sequence diagram. The one
   exception is a box or frame of the writing's that an undo put back: the
   undo placed it by its old neighbour, so it goes to its place in the text
   again.

   A box's rows are one group, but where a person changed them the text's
   changes since are carried onto theirs row by row, part by part
   (`rows.ts`), so a row they deleted stays deleted and rows the text adds
   still land.

   The document's own fields are written only onto a canvas that was empty
   when the writing began. In a unit of a host's kind that says what its
   things need, an element is left out until what it needs is on the
   canvas, and one that others need is not taken back. */

import type { ElementKind, IdFactory } from '../commands/types';
import { renameInFields } from '../model/id-fields';
import { lockedBy } from '../model/locked';
import type {
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  Id,
} from '../model/types';
import type { Op } from '../ops/types';
import { mergeRows } from './rows';

/** Who gave a value the writing keeps: the text, or the editor (a place
 *  its layout gave a written box).
 *  @internal */
export type Giver = 'text' | 'editor';

/** One value the writing last wrote, as its text, with who gave it.
 *  `value` is undefined where the group was given nothing.
 *  @internal */
export interface Given {
  readonly value: string | undefined;
  readonly by: Giver;
}

/** What the writing wrote of one element, by group of fields.
 *  @internal */
export interface WrittenElement {
  readonly kind: ElementKind;
  /** The text's own id for it. */
  readonly textId: Id;
  readonly groups: ReadonlyMap<string, Given>;
}

/**
 * What a writing has written so far, which the next merge compares the
 * canvas with. Made by `startBase`, given back by every `mergeArriving`.
 * @internal
 */
export interface StreamBase {
  /** The text's id to the id on the canvas. */
  readonly ids: ReadonlyMap<Id, Id>;
  /** By the id on the canvas. */
  readonly written: ReadonlyMap<Id, WrittenElement>;
  /** The document's own fields as the writing wrote them. */
  readonly doc: ReadonlyMap<string, Given>;
  /** Whether the canvas was empty when the writing began, so the document's
   *  own fields are the writing's to set. */
  readonly ownsDoc: boolean;
  /** Boxes and frames the writing wrote that were not on the canvas at
   *  the last merge, by the id on the canvas: one that is back was put
   *  back by an undo, and goes to its place in the text again. Absent:
   *  none. */
  readonly away?: ReadonlySet<Id> | undefined;
}

/**
 * What the merge reads besides the three documents.
 * @internal
 */
export interface MergeContext {
  /** What a person holds: changes to these wait until they let go, and
   *  nothing they refer to is taken away. */
  readonly held: ReadonlySet<Id>;
  /** The ids that the steps above the writing's own name, on both lists:
   *  never given to an element the writing adds, and never taken back,
   *  since Undo or Redo could still reach them. */
  readonly named: ReadonlySet<Id>;
  /** Of `named`, the elements those steps act on themselves, without the
   *  ones they only refer to (`OpenStep.named(false)`). A box the text
   *  opens as a frame that a step only refers to becomes the frame, under
   *  the same id, so what that step puts back still finds it. Absent:
   *  `named`. */
  readonly actedOn?: ReadonlySet<Id> | undefined;
  /** The elements that would lack something they need once `ops` were
   *  applied to the canvas, and lack nothing now, where a kind of the
   *  host's own says what its things need (`Kind.editing.needs`): an
   *  editor gives `unmetAfter` over its canvas and kinds. An element the
   *  text adds that is among them is left out, as a line with an end
   *  missing is, and is written once what it needs is there. A function
   *  and not the kinds, so that this module holds no code that reads a
   *  kind. Absent: nothing is left out for this. */
  readonly lacking?: ((ops: readonly Op[]) => readonly Id[]) | undefined;
  /** Fields of a host's own that hold the id of another element, as dot
   *  paths (`meta.stage`), from the kinds' `editing.idFields`: an
   *  element the text names under an id the canvas gives another names
   *  that id in these fields too. Paths and not the kinds, as with
   *  `lacking`. Absent: none. */
  readonly idFields?: readonly string[] | undefined;
  /** Where fresh ids come from, as the store's `idFactory`: called with
   *  the canvas once a merge, and asked again while what it gives is held
   *  by something else. Absent: `n1`, `e1`, `g1` and on, the first free. */
  readonly ids?: IdFactory | undefined;
}

/**
 * What one merge gives.
 * @internal
 */
export interface MergeResult {
  /** The ops that bring the canvas to the text, as one batch. */
  readonly ops: Op[];
  /** The base to give the next merge. */
  readonly base: StreamBase;
  /** Held elements whose change waits: when none of them is held any
   *  more, merging again lands it. */
  readonly waiting: readonly Id[];
  /** The canvas ids of the elements these ops add. */
  readonly added: readonly Id[];
  /** Boxes a person changed, or a step above the writing names, that the
   *  text has just opened as frames: each stays as it is, and its frame
   *  is written beside it under a fresh id. Absent: none. */
  readonly beside?: readonly Id[];
}

/** The groups of fields that must agree, for each kind; every field not
 *  named here is a group of its own, and each key of `style` and `meta`
 *  is one. */
const GROUPS: Record<ElementKind, readonly (readonly string[])[]> = {
  node: [
    ['x', 'y'],
    ['w', 'h'],
    ['label', 'labelRuns'],
  ],
  group: [
    ['x', 'y'],
    ['w', 'h'],
    ['label', 'labelRuns'],
  ],
  edge: [
    ['from', 'fromPort', 'fromAt', 'to', 'toPort', 'toAt', 'waypoints'],
    ['label', 'labelRuns'],
    ['fromLabel', 'fromLabelRuns'],
    ['toLabel', 'toLabelRuns'],
    ['labelAt', 'labelOffset'],
  ],
};

/** A line's run, the group its ends are in. */
const RUN = (GROUPS.edge[0] as readonly string[]).join(',');

/** Fields keyed one level deep. */
const KEYED = new Set(['style', 'meta']);

/** Fields of a document that are not its own. */
const NOT_OWN = new Set(['nodes', 'edges', 'groups', 'version', 'icons']);

/** Fields of a node that name messages by their place in time, which an
 *  op that adds or moves a message renumbers. */
const INDICES = ['createAt', 'destroyAt', 'messageRange', 'branches'];

/** Fields that name another element by id. */
const REFS: Record<ElementKind, readonly string[]> = {
  node: ['group'],
  group: ['group'],
  edge: ['from', 'to'],
};

type Rec = Record<string, unknown>;

/** The groups of `kind` an element's fields fall into, by a name that says
 *  which fields: `x,y`, `style.fill`, `shape`. */
function groupsOf(kind: ElementKind, ...els: (Rec | undefined)[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (g: string) => {
    if (!seen.has(g)) {
      seen.add(g);
      out.push(g);
    }
  };
  for (const g of GROUPS[kind]) add(g.join(','));
  const grouped = new Set(GROUPS[kind].flat());
  for (const el of els) {
    if (!el) continue;
    for (const [k, v] of Object.entries(el)) {
      if (k === 'id' || grouped.has(k)) continue;
      if (KEYED.has(k) && v && typeof v === 'object')
        for (const sub of Object.keys(v as Rec)) add(`${k}.${sub}`);
      else add(k);
    }
  }
  return out;
}

/** The fields a group name stands for. */
function fieldsOf(group: string): string[] {
  return group.includes('.') ? [group] : group.split(',');
}

function read(el: Rec | undefined, field: string): unknown {
  if (!el) return undefined;
  const dot = field.indexOf('.');
  if (dot < 0) return el[field];
  const outer = el[field.slice(0, dot)] as Rec | undefined;
  return outer?.[field.slice(dot + 1)];
}

/** A group's value as text, to compare; undefined when every field of it
 *  is absent. */
function groupValue(el: Rec | undefined, group: string): string | undefined {
  const fields = fieldsOf(group);
  const values = fields.map(f => read(el, f));
  if (values.every(v => v === undefined)) return undefined;
  return JSON.stringify(values);
}

/** The arriving element with its references put on the canvas: undefined
 *  when one names an element the writing has not written or a person took
 *  away. `canvasHas` says whether the canvas has an element that `ref` may
 *  name. */
function mapped(
  kind: ElementKind,
  el: Rec,
  ids: ReadonlyMap<Id, Id>,
  canvasHas: (id: Id, ref: string) => boolean,
  idFields: readonly string[] | undefined
): Rec | undefined {
  let out = idFields?.length
    ? renameInFields(el, idFields, id => ids.get(id))
    : el;
  for (const ref of REFS[kind]) {
    const v = el[ref];
    if (typeof v !== 'string') continue;
    const to = ids.get(v);
    if (to === undefined || !canvasHas(to, ref)) {
      // A frame that is not there yet, or was taken away, leaves the
      // element where it is; a line needs both its ends.
      if (kind === 'edge') return undefined;
      const { [ref]: _, ...rest } = out;
      out = rest;
      continue;
    }
    if (to !== v) out = { ...out, [ref]: to };
  }
  return out;
}

const PREFIX: Record<ElementKind, string> = {
  node: 'n',
  edge: 'e',
  group: 'g',
};

/**
 * A base for a writing that begins on `canvas`.
 * @internal
 */
export function startBase(canvas: DiagramDoc): StreamBase {
  return {
    ids: new Map(),
    written: new Map(),
    doc: new Map(),
    ownsDoc:
      canvas.nodes.length === 0 &&
      canvas.edges.length === 0 &&
      (canvas.groups ?? []).length === 0,
  };
}

/**
 * The base with the places the editor gave written boxes on `canvas`: the
 * place and size groups of each id in `ids` that the writing wrote and
 * nobody else placed are taken as the editor's, so the next merge does not
 * read them as a person's. With `before`, the elements as they were before
 * the editor's write, by id, a group that write left as it was is not
 * taken: a write that sizes a box a person just moved leaves the move
 * theirs.
 * @internal
 */
export function tookPlaces(
  base: StreamBase,
  canvas: DiagramDoc,
  ids: Iterable<Id>,
  before?: ReadonlyMap<Id, unknown>
): StreamBase {
  let written: Map<Id, WrittenElement> | null = null;
  const els = elementsOf(canvas);
  for (const id of ids) {
    const w = (written ?? base.written).get(id);
    const el = els.get(id);
    if (!w || !el) continue;
    const groups = new Map(w.groups);
    let changed = false;
    for (const g of ['x,y', 'w,h']) {
      const was = groups.get(g);
      if (was?.by === 'text' && was.value !== undefined) continue;
      const value = groupValue(el.el, g);
      if (value === was?.value) continue;
      if (before?.has(id) && groupValue(before.get(id) as Rec, g) === value)
        continue;
      groups.set(g, { value, by: 'editor' });
      changed = true;
    }
    if (!changed) continue;
    written ??= new Map(base.written);
    written.set(id, { ...w, groups });
  }
  return written ? { ...base, written } : base;
}

function elementsOf(
  doc: DiagramDoc
): Map<Id, { kind: ElementKind; el: Rec; index: number }> {
  const out = new Map<Id, { kind: ElementKind; el: Rec; index: number }>();
  const add = (kind: ElementKind, list: readonly { id: Id }[]) => {
    list.forEach((el, index) => {
      out.set(el.id, { kind, el: el as unknown as Rec, index });
    });
  };
  add('group', doc.groups ?? []);
  add('node', doc.nodes);
  add('edge', doc.edges);
  return out;
}

/**
 * Merges `arriving`, the document the text gives now, into `canvas`, as
 * the writing whose base is `base` sees it.
 * @internal
 */
export function mergeArriving(
  canvas: DiagramDoc,
  arriving: DiagramDoc,
  base: StreamBase,
  context: MergeContext
): MergeResult {
  const { lacking } = context;
  const turned = turnedOver(canvas, arriving, base, context);
  if (turned) {
    canvas = turned.canvas;
    base = turned.base;
  }
  const done = (r: MergeResult): MergeResult =>
    turned
      ? {
          ...r,
          ops: [...turned.ops, ...r.ops],
          ...(turned.beside.length > 0 ? { beside: turned.beside } : {}),
        }
      : r;
  const again = turned?.again ?? new Map<Id, Id>();
  let out = mergeLeaving(canvas, arriving, base, context, new Set(), again);
  if (!lacking) return done(out);
  const left = new Set<Id>();
  for (;;) {
    const added = new Set(out.added);
    const unmet = lacking(out.ops).filter(id => added.has(id));
    if (unmet.length === 0) return done(out);
    // Left out by the text's own id, and merged again without them, so
    // whatever was to hang on them (a line to one) waits as well.
    for (const id of unmet) {
      const textId = out.base.written.get(id)?.textId;
      if (textId !== undefined) left.add(textId);
    }
    out = mergeLeaving(canvas, arriving, base, context, left, again);
  }
}

/** Whether `doc` holds a node or a group `id`. */
function elementOn(doc: DiagramDoc, id: Id): boolean {
  return (
    doc.nodes.some(n => n.id === id) ||
    (doc.groups ?? []).some(g => g.id === id)
  );
}

/** Whether the canvas still holds what the writing wrote of `id`. */
function untouched(w: WrittenElement, el: Rec): boolean {
  return groupsOf(w.kind, el).every(
    g => groupValue(el, g) === w.groups.get(g)?.value
  );
}

/**
 * The boxes the writing wrote that the text now opens as frames, as a
 * state becomes a composite state once its `{` arrives: each is taken
 * away first, with its lines, so the frame and the lines are written as
 * new ones under the same ids. Only a box nobody touched, held or named,
 * whose every line the writing wrote and nobody touched, is taken. A box
 * that is held, or a line at it that is, waits. Any other stays as the
 * person left it, and the text's id is let go of it, so the frame is
 * written beside it under a fresh id with its members (`beside`); the
 * writing still knows the box, and takes it away once it is free and
 * untouched again. Undefined when there is nothing to do.
 */
function turnedOver(
  canvas: DiagramDoc,
  arriving: DiagramDoc,
  base: StreamBase,
  { held, named, actedOn = named }: MergeContext
):
  | {
      canvas: DiagramDoc;
      base: StreamBase;
      ops: Op[];
      beside: Id[];
      again: ReadonlyMap<Id, Id>;
    }
  | undefined {
  const framed = new Set((arriving.groups ?? []).map(g => g.id));
  const unlocked = (id: Id) =>
    !held.has(id) && lockedBy(canvas, id) === undefined;
  const free = (id: Id) => unlocked(id) && !actedOn.has(id);
  const said = new Map(arriving.edges.map(e => [e.id, e]));
  /** Whether the line `id`, which the writing wrote as `w`, comes back in
   *  this merge under its own id: the text still says it, and its other
   *  end is on the canvas. */
  const returns = (id: Id, w: WrittenElement, box: Id): boolean => {
    const e = said.get(w.textId);
    if (!e) return false;
    const other = e.from === box ? e.to : e.from;
    const at = base.ids.get(other);
    return (
      e.from !== e.to &&
      at !== undefined &&
      at !== id &&
      elementOn(canvas, at) &&
      !framed.has(other)
    );
  };
  const gone = new Set<Id>();
  const again = new Map<Id, Id>();
  const beside: Id[] = [];
  for (const [id, w] of base.written) {
    if (w.kind !== 'node' || !framed.has(w.textId)) continue;
    const node = canvas.nodes.find(n => n.id === id);
    if (!node) continue;
    if (canvas.nodes.some(n => n.lifeline === id || n.lifelineTo === id))
      continue;
    const lines = canvas.edges.filter(e => e.from === id || e.to === id);
    if (held.has(id) || lines.some(e => held.has(e.id))) continue;
    // A line a step above names may go with the box only when it comes
    // straight back under its own id, as one the writing never took.
    if (
      !free(id) ||
      !untouched(w, node as unknown as Rec) ||
      !lines.every(e => {
        const le = base.written.get(e.id);
        return (
          le &&
          unlocked(e.id) &&
          untouched(le, e as unknown as Rec) &&
          (!actedOn.has(e.id) || returns(e.id, le, w.textId))
        );
      })
    ) {
      if (base.ids.get(w.textId) === id) beside.push(id);
      continue;
    }
    gone.add(id);
    if (named.has(id)) again.set(w.textId, id);
    for (const e of lines) {
      gone.add(e.id);
      const le = base.written.get(e.id) as WrittenElement;
      if (named.has(e.id)) again.set(le.textId, e.id);
    }
  }
  if (gone.size === 0 && beside.length === 0) return undefined;
  const ids = new Map(base.ids);
  for (const id of beside) ids.delete(base.written.get(id)?.textId as Id);
  const written = new Map(base.written);
  for (const id of gone) {
    const w = written.get(id);
    if (w && ids.get(w.textId) === id) ids.delete(w.textId);
    written.delete(id);
  }
  return {
    canvas: {
      ...canvas,
      nodes: canvas.nodes.filter(n => !gone.has(n.id)),
      edges: canvas.edges.filter(e => !gone.has(e.id)),
    },
    base: { ...base, ids, written },
    ops: canvas.nodes
      .filter(n => gone.has(n.id))
      .map(n => ({ op: 'remove', id: n.id }) as Op),
    beside,
    again,
  };
}

/* The merge, with the elements whose text ids are in `left` left out as
   if the text had not reached them yet. `again` holds what was taken away
   with a box the text opened as a frame (the box, as the frame, and its
   lines) that comes back under its own id though a step above names it,
   by the text's id. */
function mergeLeaving(
  canvas: DiagramDoc,
  arriving: DiagramDoc,
  base: StreamBase,
  context: MergeContext,
  left: ReadonlySet<Id>,
  again: ReadonlyMap<Id, Id>
): MergeResult {
  const { held, named, lacking } = context;
  const ops: Op[] = [];
  const added: Id[] = [];
  const waiting: Id[] = [];
  const ids = new Map(base.ids);
  /** The text's id of each element on the canvas it wrote or refers to. */
  const textOf = new Map<Id, Id>();
  for (const [t, c] of ids) textOf.set(c, t);
  const written = new Map(base.written);
  const onCanvas = elementsOf(canvas);
  const used = new Set<Id>([...onCanvas.keys(), ...written.keys()]);
  const lists: Record<ElementKind, readonly Rec[]> = {
    group: (arriving.groups ?? []) as unknown as Rec[],
    node: arriving.nodes as unknown as Rec[],
    edge: arriving.edges as unknown as Rec[],
  };
  const said = new Map<Id, Rec>();
  /** Each element's place in its list in the text. */
  const textAt = new Map<Id, number>();
  for (const list of Object.values(lists))
    list.forEach((el, i) => {
      said.set(el.id as Id, el);
      textAt.set(el.id as Id, i);
    });

  // What the text takes back: what the writing wrote and the text no
  // longer says, untouched, not held, not locked, and named by no step
  // above the writing's own.
  const going = new Set<Id>();
  for (const [id, w] of written) {
    const now = onCanvas.get(id);
    if (!now || now.kind !== w.kind || said.has(w.textId)) continue;
    if (held.has(id)) waiting.push(id);
    else if (
      !named.has(id) &&
      lockedBy(canvas, id) === undefined &&
      untouched(w, now.el)
    )
      going.add(id);
  }
  /** What an element that stays will name in `ref`: the text's, where
   *  the writing wrote it and nobody changed it, else the canvas's. */
  function refAfter(id: Id, kind: ElementKind, el: Rec, ref: string): unknown {
    const w = written.get(id);
    const text = w && said.get(w.textId);
    const g = kind === 'edge' ? RUN : ref;
    if (
      !text ||
      held.has(id) ||
      lockedBy(canvas, id) !== undefined ||
      groupValue(el, g) !== w.groups.get(g)?.value
    )
      return el[ref];
    return ids.get(text[ref] as Id);
  }
  // Nothing that stays may lose what it names: a person's line to a box,
  // a held line's ends, a person's box in a frame, or what a kind of the
  // host's says one of its things needs.
  const alone = new Map<Id, readonly Id[]>();
  for (let changed = true; changed; ) {
    changed = false;
    for (const [id, { kind, el }] of onCanvas) {
      if (going.has(id)) continue;
      for (const ref of REFS[kind]) {
        if (!going.delete(refAfter(id, kind, el, ref) as Id)) continue;
        changed = true;
        if (held.has(id)) waiting.push(id);
      }
    }
    if (lacking)
      for (const id of going) {
        if (!alone.has(id)) alone.set(id, lacking([{ op: 'remove', id }]));
        if ((alone.get(id) as Id[]).some(n => !going.has(n))) {
          going.delete(id);
          changed = true;
        }
      }
  }
  const takenBack: Op[] = [];
  // Lines first: one at a box that goes goes with it.
  const ends = (id: Id) => {
    const el = onCanvas.get(id)?.el;
    return going.has(el?.from as Id) || going.has(el?.to as Id);
  };
  for (const kind of ['edge', 'node', 'group'] as const)
    for (const [id, w] of written)
      if (going.has(id) && w.kind === kind) {
        if (kind !== 'edge' || !ends(id)) takenBack.push({ op: 'remove', id });
        ids.delete(w.textId);
        written.delete(id);
      }

  /** The ids of each list as the batch leaves them before what it takes
   *  back, to place what it adds. */
  const order: Record<ElementKind, Id[]> = { group: [], node: [], edge: [] };
  for (const [id, { kind }] of onCanvas) order[kind].push(id);
  /** Elements added in this batch, which later ones may refer to. */
  const adding = new Set<Id>();
  const has = (id: Id) =>
    (onCanvas.has(id) && !going.has(id)) || adding.has(id);
  const addingKind = new Map<Id, ElementKind>();
  /** Whether `ref` may name `id`: a frame is named only by a group. */
  const fits = (id: Id, ref: string) =>
    has(id) &&
    (ref !== 'group' ||
      (onCanvas.get(id)?.kind ?? addingKind.get(id)) === 'group');
  const source = context.ids?.(canvas);
  const counters: Record<ElementKind, number> = { node: 0, edge: 0, group: 0 };

  function fresh(kind: ElementKind): Id {
    let id: Id;
    do id = source ? source(kind) : PREFIX[kind] + ++counters[kind];
    while (used.has(id) || named.has(id));
    used.add(id);
    return id;
  }

  /** The canvas id for a new element the text calls `textId`. */
  function idFor(kind: ElementKind, textId: Id): Id {
    const back = again.get(textId);
    if (back !== undefined && !used.has(back)) {
      used.add(back);
      return back;
    }
    // Free only when nothing on the canvas, no step above and nothing this
    // writing gave out has it.
    if (used.has(textId) || named.has(textId)) return fresh(kind);
    used.add(textId);
    return textId;
  }

  /** Whether the text's element `textId` was written and is gone. */
  const taken = (textId: Id) => {
    const id = ids.get(textId);
    return id !== undefined && !has(id);
  };
  // In a tree, a whole document or a region laid out as one (a mind map
  // on a free canvas), a node's parent is where its first line comes
  // from, as the tree layout reads it.
  const isTree = (rule: unknown) => rule === 'tree' || rule === 'radial';
  const trees = new Set(
    (arriving.groups ?? []).filter(g => isTree(g.layout?.name)).map(g => g.id)
  );
  const whole =
    isTree(arriving.layout) ||
    (!arriving.layout && arriving.kind === 'mindmap');
  const inTree = new Set(
    arriving.nodes.filter(n => whole || trees.has(n.group as Id)).map(n => n.id)
  );
  const parents = new Map<Id, Id>();
  for (const e of arriving.edges)
    if (
      e.variant !== 'message' &&
      e.from !== e.to &&
      inTree.has(e.to) &&
      !parents.has(e.to)
    )
      parents.set(e.to, e.from);
  /** In a tree, whether an element's parent was taken away or left out,
   *  and so on up. */
  const orphan = (textId: Id, seen = new Set<Id>()): boolean => {
    const up = parents.get(textId);
    if (up === undefined || seen.has(up)) return false;
    seen.add(up);
    return ids.has(up) ? taken(up) : left.has(up) || orphan(up, seen);
  };

  /** How many messages the text gives. */
  const messages = arriving.edges.filter(e => e.variant === 'message').length;
  /** Whether a node names a message the text has not given yet: it waits
   *  for it, since a message added at the end renumbers what names a
   *  place past the last. */
  const early = (el: Rec): boolean =>
    [
      el.createAt,
      el.destroyAt,
      (el.messageRange as { to?: number } | undefined)?.to,
      ...((el.branches as { at?: number }[] | undefined) ?? []).map(b => b.at),
    ].some(p => typeof p === 'number' && p >= messages);

  /** Where in its list an element the text has at `at` goes: after the
   *  last element of the list that comes before it in the text, written
   *  or referred to, wherever a person moved that one, else before the
   *  nearest after it, else at the end. */
  function textPlace(kind: ElementKind, at: number): number {
    const list = order[kind];
    const texts = lists[kind];
    for (let k = list.length - 1; k >= 0; k--)
      // Undefined, for an element the text did not write, is never less.
      if ((textAt.get(textOf.get(list[k] as Id) as Id) as number) < at)
        return k + 1;
    for (let k = at + 1; k < texts.length; k++) {
      const c = ids.get(texts[k]?.id as Id);
      if (c !== undefined) {
        const place = list.indexOf(c);
        if (place >= 0) return place;
      }
    }
    return list.length;
  }

  /** Puts `id`, back on the canvas from an undo, at its place in the
   *  text again, for a box or a frame nobody holds. */
  function replace(kind: ElementKind, id: Id, at: number): void {
    if (kind === 'edge' || !base.away?.has(id) || held.has(id)) return;
    const list = order[kind];
    const from = list.indexOf(id);
    if (from < 0) return;
    list.splice(from, 1);
    const to = textPlace(kind, at);
    list.splice(to, 0, id);
    if (to !== from) ops.push({ op: 'reorder', id, to } as Op);
  }

  function write(kind: ElementKind, el: Rec, at: number): void {
    const textId = el.id as Id;
    const known = ids.get(textId);
    if (kind === 'node' && early(el)) return;
    if (known === undefined) {
      if (left.has(textId) || (kind === 'node' && orphan(textId))) return;
      // A frame a person deleted with everything the writing put in it
      // takes what the text adds to it too.
      const frame = el.group as Id | undefined;
      if (frame !== undefined && taken(frame)) {
        const value = groupValue({ group: ids.get(frame) }, 'group');
        let kept = false;
        for (const [id, w] of written)
          if (w.groups.get('group')?.value === value && has(id)) kept = true;
        if (!kept) return;
      }
      const id = idFor(kind, textId);
      const content = mapped(kind, { ...el, id }, ids, fits, context.idFields);
      if (!content) {
        // A line whose end is not on the canvas waits; the id it would have
        // had stays free.
        if (id === textId) used.delete(id);
        return;
      }
      ids.set(textId, id);
      textOf.set(id, textId);
      adding.add(id);
      addingKind.set(id, kind);
      added.push(id);
      const groups = new Map<string, Given>();
      for (const g of groupsOf(kind, content))
        groups.set(g, { value: groupValue(content, g), by: 'text' });
      written.set(id, { kind, textId, groups });
      const list = order[kind];
      const place = textPlace(kind, at);
      list.splice(place, 0, id);
      // What names messages by their place is written once the messages
      // of the batch are in, so their adding renumbers none of it.
      const body: Rec = { ...content };
      const named: Rec = {};
      for (const f of INDICES)
        if (kind === 'node' && body[f] !== undefined) {
          named[f] = body[f];
          delete body[f];
        }
      ops.push({
        op: 'add',
        [kind]: body,
        ...(place < list.length - 1 ? { at: place } : {}),
      } as Op);
      if (Object.keys(named).length > 0)
        late.push({ op: 'update', id, set: named } as Op);
      return;
    }
    const now = onCanvas.get(known);
    // Taken away by somebody: it stays away, with what refers to it.
    if (!now || now.kind !== kind) return;
    const w = written.get(known);
    if (!w) return;
    if (lockedBy(canvas, known) !== undefined) return;
    replace(kind, known, at);
    const content = mapped(
      kind,
      { ...el, id: known },
      ids,
      fits,
      context.idFields
    );
    if (!content) return;
    const set: Rec = {};
    const unset: string[] = [];
    const groups = new Map(w.groups);
    for (const g of groupsOf(kind, content, now.el)) {
      const want = groupValue(content, g);
      const was = w.groups.get(g);
      // A field the text never gave, or one the editor gave, is left when
      // the text gives none.
      if (want === undefined && was?.by !== 'text') continue;
      const cur = groupValue(now.el, g);
      if (
        g === 'compartments' &&
        cur !== was?.value &&
        want !== undefined &&
        was?.value !== undefined
      ) {
        // Rows a person changed: what the text changed since is carried
        // onto them part by part.
        const rows = mergeRows(
          (JSON.parse(was.value) as [string[][]])[0],
          now.el.compartments as string[][] | undefined,
          content.compartments as string[][]
        );
        groups.set(g, { value: want, by: 'text' });
        if (groupValue({ compartments: rows }, g) === cur) continue;
        set[g] = rows;
        continue;
      }
      if (cur !== was?.value) continue;
      groups.set(g, { value: want, by: 'text' });
      if (want === cur) continue;
      for (const f of fieldsOf(g)) {
        const v = read(content, f);
        if (JSON.stringify(v) === JSON.stringify(read(now.el, f))) continue;
        const dot = f.indexOf('.');
        if (v === undefined) unset.push(f);
        else if (dot < 0) set[f] = v;
        else {
          const outer = f.slice(0, dot);
          set[outer] = { ...(set[outer] as Rec), [f.slice(dot + 1)]: v };
        }
      }
    }
    const changes = Object.keys(set).length > 0 || unset.length > 0;
    if (changes && held.has(known)) {
      // Held: the change waits, and the base stays as it was, so the next
      // merge after they let go still sees it.
      waiting.push(known);
      return;
    }
    written.set(known, { ...w, groups });
    if (!changes) return;
    const named: Rec = {};
    for (const f of INDICES)
      if (kind === 'node' && f in set) {
        named[f] = set[f];
        delete set[f];
      }
    if (Object.keys(set).length > 0 || unset.length > 0)
      ops.push({
        op: 'update',
        id: known,
        ...(Object.keys(set).length > 0 ? { set } : {}),
        ...(unset.length > 0 ? { unset } : {}),
      } as Op);
    if (Object.keys(named).length > 0)
      late.push({ op: 'update', id: known, set: named } as Op);
  }

  /** Message places on nodes, written after the lines. */
  const late: Op[] = [];
  // Frames before what they hold, boxes before the lines between them.
  for (const kind of ['group', 'node', 'edge'] as const)
    lists[kind].forEach((el, i) => {
      write(kind, el, i);
    });
  ops.push(...late);

  let doc = base.doc;
  if (base.ownsDoc) {
    const next = new Map(doc);
    const set: Rec = {};
    const own = arriving as unknown as Rec;
    const has = canvas as unknown as Rec;
    for (const [k, v] of Object.entries(own)) {
      if (NOT_OWN.has(k) || v === undefined) continue;
      const want = JSON.stringify(v);
      const now = has[k] === undefined ? undefined : JSON.stringify(has[k]);
      if (now !== next.get(k)?.value) continue;
      next.set(k, { value: want, by: 'text' });
      if (want !== now) set[k] = v;
    }
    doc = next;
    if (Object.keys(set).length > 0) ops.push({ op: 'document', set } as Op);
  }
  // Taken back last, once the lines the text points elsewhere have moved.
  ops.push(...takenBack);

  const away = new Set<Id>();
  for (const [id, w] of written)
    if (w.kind !== 'edge' && !onCanvas.has(id) && !adding.has(id)) away.add(id);

  return {
    ops,
    base: {
      ids,
      written,
      doc,
      ownsDoc: base.ownsDoc,
      ...(away.size > 0 ? { away } : {}),
    },
    waiting,
    added,
  };
}

/** How many of the elements the writing wrote `doc` holds, by kind.
 *  @internal */
export function writtenIn(
  base: StreamBase,
  doc: DiagramDoc
): { nodes: number; edges: number; groups: number } {
  const count = { nodes: 0, edges: 0, groups: 0 };
  const on = (list: readonly { id: Id }[]) =>
    list.filter(el => base.written.has(el.id)).length;
  count.nodes = on(doc.nodes as readonly DiagramNode[]);
  count.edges = on(doc.edges as readonly DiagramEdge[]);
  count.groups = on((doc.groups ?? []) as readonly DiagramGroup[]);
  return count;
}
