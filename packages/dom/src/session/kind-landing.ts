// What a kind's own moves are given and what their answers become: the
// unit an element lies in with where it is drawn (`KindContext`), the
// commands a landing runs, and the marks a landing draws. The gesture
// that drags a kind's things, the arrow keys, and a node added or a line
// drawn into a unit all read a landing through here, so it means the same
// to each.

import type {
  DiagramDoc,
  Id,
  Kind,
  KindBox,
  KindContext,
  KindStart,
  Landing,
  Point,
} from '@drawsmith/core';
import {
  editingOf,
  kindWithin,
  lockedBy,
  regionOf,
} from '@drawsmith/core/document';
import {
  type Ability,
  applyOps,
  type Command,
  contextFor,
  kindUnit,
  lookup,
  policyRefusal,
  wordsWithNumbers,
} from '@drawsmith/core/edit';
import { stepLabel } from '../labels/labels';
import type { SnapGuide } from '../snap';
import type { GestureContext, LiveEdit } from './gestures/types';
import { leastSize } from './limits';
import type { GestureOverlay, Outline } from './overlay';
import { kindInForce } from './own-kinds';

/** One unit of a kind in the document: the kind, and the group that is
 *  the unit (null for the whole document). */
export interface KindPlace {
  readonly kind: Kind;
  readonly region: Id | null;
  /** The host gave the kind, in `kinds`: one of the library's own that
   *  it did not give shows no handles. */
  readonly given: boolean;
}

/** The unit of a kind the element `id` of `doc` is edited in, when the
 *  editor holds that kind. */
export function kindPlaceOf(
  ctx: GestureContext,
  doc: DiagramDoc,
  id: Id
): KindPlace | undefined {
  const st = ctx.store.getState();
  const model = editingOf(doc, id, st).model;
  if (model === null) return undefined;
  const found = kindInForce(model, st.kinds, ctx.ownKinds());
  if (!found) return undefined;
  const group = regionOf(doc, id);
  // Past a stack, which is placed as the region round it is.
  let region = group;
  while (region && region.layout?.name === 'stack')
    region = regionOf(doc, region.id);
  return { ...found, region: region?.id ?? null };
}

/** The unit of a host's kind that `region` of `doc` is (null for the
 *  whole document), when the editor holds that kind. */
export function kindPlaceIn(
  ctx: GestureContext,
  doc: DiagramDoc,
  region: Id | null
): KindPlace | undefined {
  const st = ctx.store.getState();
  const found = region === null ? undefined : lookup(doc, region);
  const name =
    region === null
      ? editingOf(doc, null, st).model
      : found?.kind === 'group'
        ? regionModel(doc, region, found.el.layout?.name)
        : undefined;
  const kind = kindInForce(name, st.kinds, ctx.ownKinds());
  return kind ? { ...kind, region } : undefined;
}

/** The name the members of the region `region`, with the rule `rule`,
 *  are edited as: a host's kind's own name, else the built-in diagram the
 *  rule draws. */
export function regionModel(
  doc: DiagramDoc,
  region: Id,
  rule: string | undefined
): string | undefined {
  return rule?.startsWith('custom:') ? rule : kindWithin(doc, region);
}

/** The unit as it is drawn now: what `KindContext.start` holds at a
 *  press. */
function drawn(
  ctx: GestureContext,
  place: KindPlace,
  whole: DiagramDoc,
  doc: DiagramDoc,
  shown: boolean
): KindStart {
  const p = ctx.picture();
  const boxes = new Map<Id, KindBox>();
  const lines = new Map<Id, readonly Point[]>();
  // A picture still behind the document (a change is being drawn): the
  // unit as the kind lays it out at once, where it can. A pointer points
  // at what is shown, so what it asks reads the picture as it is.
  const ahead =
    p && !shown && p.doc !== whole
      ? ctx.layoutUnit(place.kind, place.region, doc)
      : undefined;
  if (ahead) {
    for (const b of ahead.nodes) boxes.set(b.id, boxOf(b));
    for (const e of ahead.edges) lines.set(e.id, e.points);
  } else if (p) {
    for (const n of doc.nodes) {
      const b = p.node(n.id) ?? p.box(n.id);
      if (b) boxes.set(n.id, boxOf(b));
    }
    for (const e of doc.edges) {
      const path = p.edge(e.id);
      if (path) lines.set(e.id, path.points);
    }
  }
  return { doc, boxes, lines };
}

/** A drawn node's box, with the line under it when it has one. */
function boxOf(b: {
  x: number;
  y: number;
  w: number;
  h: number;
  stem?: number;
  sections?: readonly number[];
}): KindBox {
  return {
    x: b.x,
    y: b.y,
    w: b.w,
    h: b.h,
    ...(b.stem !== undefined ? { stem: b.stem } : {}),
    ...(b.sections !== undefined ? { sections: b.sections } : {}),
  };
}

/**
 * What the moves of the kind at `place` read: the unit as the document
 * `doc` holds it and as the picture draws it. `start` and `memo` are those
 * of the drag in hand; without them the unit as it stands and an empty
 * memo, as outside a drag. `shown` reads the picture as it is shown even
 * while it is behind the document, for what a pointer asks. Undefined
 * when the unit is gone.
 */
export function kindContext(
  ctx: GestureContext,
  place: KindPlace,
  doc: DiagramDoc,
  start?: KindStart,
  memo?: Record<string, unknown>,
  shown = false,
  handle?: string
): KindContext | undefined {
  const st = ctx.store.getState();
  const unit = kindUnit(doc, place.region, { selection: st.selection });
  if (!unit) return undefined;
  const now = drawn(ctx, place, doc, unit.doc, shown);
  const group = place.region === null ? undefined : lookup(doc, place.region);
  const g = group?.kind === 'group' ? group.el : undefined;
  const { kind } = place;
  return {
    ...unit,
    boxes: now.boxes,
    lines: now.lines,
    start: start ?? now,
    memo: memo ?? {},
    ...(handle !== undefined ? { handle } : {}),
    words: wordsWithNumbers(
      { ...kind.words, ...ctx.labels().kinds[kind.name]?.words },
      n => ctx.labels().number(n)
    ),
    number: n => ctx.labels().number(n),
    origin:
      g && g.x !== undefined && g.y !== undefined ? { x: g.x, y: g.y } : null,
    hit(at) {
      const t = ctx.hits.targetAt(at);
      if (t.kind !== 'element') return undefined;
      return lookup(unit.doc, t.hit.id) ? t.hit.id : undefined;
    },
    locked(id) {
      return (
        lookup(doc, id)?.el.locked === true || lockedBy(doc, id) !== undefined
      );
    },
    layout: inner => ctx.layoutUnit(kind, place.region, inner),
    after(run) {
      // Tried on the document as it stands, with nothing written.
      const steps = landingSteps(ctx, kind, run, st.selection);
      if (!steps || steps.length === 0) return undefined;
      let now = doc;
      for (const s of steps) {
        try {
          const out = s.command(
            contextFor(now, {
              selection: st.selection,
              entered: st.entered,
              layouts: st.layouts,
              defaultLayout: st.defaultLayout,
              kinds: st.kinds,
            }),
            s.args
          );
          const applied = applyOps(now, out.ops);
          if (!applied.ok) return undefined;
          now = applied.doc;
        } catch {
          return undefined;
        }
      }
      if (now === doc) return unit.doc;
      return kindUnit(now, place.region, { selection: st.selection })?.doc;
    },
    least: (node, w) => leastSize(ctx, node, w),
  };
}

/** One command a landing runs, found and ready. */
export interface LandingStep {
  readonly command: Command<unknown>;
  readonly args: unknown;
  /** The name it is run under, for its step's name. */
  readonly name: string;
  readonly needs: readonly Ability[] | undefined;
}

/**
 * The commands `run` names, in order: each a command of the kind's own by
 * its short name, else a command the editor knows by that name. A bare
 * name is run with the ids being moved. Null when any names no command:
 * nothing of such a landing is run.
 */
export function landingSteps(
  ctx: GestureContext,
  kind: Kind,
  run: Landing['run'],
  ids: readonly Id[]
): LandingStep[] | null {
  if (run === undefined) return [];
  const list = (Array.isArray(run) ? run : [run]) as readonly (
    | string
    | { command: string; args?: unknown }
  )[];
  const out: LandingStep[] = [];
  for (const one of list) {
    const short = typeof one === 'string' ? one : one.command;
    const own = `${kind.name}/${short}`;
    const name = ctx.command(own) ? own : short;
    const entry = ctx.command(name);
    if (!entry) return null;
    out.push({
      command: entry.run as Command<unknown>,
      args: typeof one === 'string' ? { ids } : one.args,
      name,
      needs: entry.needs,
    });
  }
  return out;
}

/** Whether the host's policy refuses any of `steps` as the document
 *  stands, so none of them is run. A line its connection rule refuses is
 *  said why. */
export function refusal(
  ctx: GestureContext,
  steps: readonly LandingStep[]
): boolean {
  const st = ctx.store.getState();
  const pol = contextFor(st.doc, {
    selection: st.selection,
    entered: st.entered,
    policy: st.policy,
    layouts: st.layouts,
    defaultLayout: st.defaultLayout,
    kinds: st.kinds,
  });
  for (const s of steps) {
    const no = policyRefusal(pol, s.command, s.args, s.needs);
    if (!no) continue;
    // A host's connection rule refused a line: say why.
    if (no.by === 'canConnect')
      ctx.connecting.refuse({ from: no.from, to: no.to, reason: no.reason });
    return true;
  }
  return false;
}

/** Runs a landing at once, as one undo step, and says its word. True when
 *  the landing was the kind's to answer (it had something to run or to
 *  say). */
export function runLanding(
  ctx: GestureContext,
  place: KindPlace,
  landing: Landing,
  ids: readonly Id[]
): boolean {
  const steps = landingSteps(ctx, place.kind, landing.run, ids);
  if (!steps) return false;
  if (steps.length > 0) {
    if (refusal(ctx, steps)) return true;
    const one = steps.length === 1 ? steps[0] : undefined;
    if (one)
      ctx.store.run(one.command, one.args, {
        command: one.name,
        needs: one.needs,
      });
    else {
      const g = ctx.store.gesture();
      runSteps(g, steps);
      g.commit();
    }
  }
  if (landing.word) ctx.announce(landing.word);
  else sayAlso(ctx, landing, steps.length > 0);
  return (
    steps.length > 0 || landing.word !== undefined || landing.also !== undefined
  );
}

/** Says a landing's `also`: after the name of the step it left when it
 *  ran one (`ran`), else alone. */
export function sayAlso(
  ctx: GestureContext,
  landing: Landing,
  ran: boolean
): void {
  if (!landing.also) return;
  const step = ran ? ctx.store.getState().history.undo[0]?.name : undefined;
  const head = step ? stepLabel(step, ctx.labels()) : '';
  ctx.announce(head ? `${head}. ${landing.also}` : landing.also);
}

/** Runs `steps` in `g`, in order. Only the last is run under its name, so
 *  the undo step they are part of is named by it: a command run before it
 *  under no name leaves the step to be named by what comes after. */
export function runSteps(
  g: Pick<LiveEdit, 'run'>,
  steps: readonly LandingStep[]
): void {
  steps.forEach((s, i) => {
    if (i === steps.length - 1)
      g.run(s.command, s.args, { command: s.name, needs: s.needs });
    else g.run<unknown>((c, a) => s.command(c, a), s.args, { needs: s.needs });
  });
}

/** Whether two landings run the same thing. */
export function sameRun(a: Landing['run'], b: Landing['run']): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

/** The outline of the element a landing lands in. */
function into(ctx: GestureContext, doc: DiagramDoc, id: Id): Outline | null {
  const p = ctx.picture();
  const found = lookup(doc, id);
  if (!p || !found) return null;
  if (found.kind === 'edge') {
    const path = p.edge(id);
    return path ? { type: 'edge', id, points: path.points } : null;
  }
  const box = p.box(id);
  return box
    ? { type: found.kind === 'node' ? 'node' : 'group', id, box }
    : null;
}

/**
 * What a landing draws over the diagram: its line in the gap, the outline
 * of what it lands in, the bar where it stops (across the way the pointer
 * came, `by`), its guides, a line being made, and its word, at the stop
 * when there is one and else at `grip`.
 */
export function landingMarks(
  ctx: GestureContext,
  landing: Landing | null,
  grip: Point,
  by: Point
): GestureOverlay {
  if (!landing) return {};
  const doc = ctx.store.getState().doc;
  const out: GestureOverlay = {};
  if (landing.line) out.insert = landing.line;
  const drawing = landing.preview !== undefined && landing.preview.length > 1;
  const onto = landing.into !== undefined ? into(ctx, doc, landing.into) : null;
  // What a line being drawn lands on is outlined as its end's target.
  if (landing.into !== undefined && !(drawing && onto?.type === 'node'))
    out.drop = onto;
  if (landing.stop) {
    const { at, axis } = landing.stop;
    const reach = ctx.feel().move.stop / ctx.view.zoom();
    // The bar stands across the way the thing was going.
    out.stop =
      (axis ?? (Math.abs(by.x) >= Math.abs(by.y) ? 'x' : 'y')) === 'x'
        ? {
            from: { x: at.x, y: at.y - reach },
            to: { x: at.x, y: at.y + reach },
          }
        : {
            from: { x: at.x - reach, y: at.y },
            to: { x: at.x + reach, y: at.y },
          };
  }
  if (landing.guides && landing.guides.length > 0)
    out.guides = landing.guides.map(
      (g): SnapGuide => ({
        type: 'align',
        axis: g.axis,
        at: g.at,
        from: g.from,
        to: g.to,
        side: 'center',
        boxes: [],
      })
    );
  if (landing.preview && drawing)
    out.connect = {
      ports: [],
      ends: [],
      preview: landing.preview,
      target:
        onto?.type === 'node'
          ? { x: onto.box.x, y: onto.box.y, w: onto.box.w, h: onto.box.h }
          : null,
      side: null,
      head: true,
      refused: null,
      slide: null,
    };
  const word = landing.stop?.word ?? landing.word;
  if (word) {
    const at = landing.stop?.at ?? grip;
    out.hint = { x: at.x, y: at.y, text: word, back: null };
  }
  return out;
}
