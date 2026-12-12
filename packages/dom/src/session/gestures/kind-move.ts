// A press on a thing of a diagram kind that brings its own moves
// (`editing.moves`): the first move whose grip is the part pressed and
// whose `of` takes the thing runs the drag. The kind is asked where the
// pointer would land each time it moves, and what it answers is drawn:
// the line in a gap, the outline of what it lands in, the bar where it
// stops with its words, guides, and a word at the grip. A drop runs the
// landing as one undo step; a live move runs each frame's as it goes, all
// one step, which Escape takes back whole. A landing with nothing to run
// changes nothing and says its word. A move that lands copies takes a
// press with Alt held: the things stay, and at the drop they are copied
// and the copies given the place the move then answers, one undo step.
// A line drawn from one of the kind's
// things, where the kind says what connecting does (`editing.connect`),
// is the same drag with the line as its mark. The handles a kind shows by
// its things (`Kind.handles`) are drawn and pressed here too: one that
// runs a command is a button, and one that names a move's grip starts
// that move.

import type {
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  Id,
  KindContext,
  KindStart,
  Landing,
  Move,
  Point,
  Way,
} from '@drawsmith/core';
import { lockedBy } from '@drawsmith/core/document';
import { type Ability, editorGrid, lookup } from '@drawsmith/core/edit';
import { mirroredPath } from '@drawsmith/core/svg';
import { endSetting } from '../ends';
import { type ShownHandle, shownHandles } from '../kind-handles';
import {
  type KindPlace,
  kindContext,
  kindPlaceOf,
  type LandingStep,
  landingMarks,
  landingSteps,
  refusal,
  runLanding,
  runSteps,
  sameRun,
  sayAlso,
} from '../kind-landing';
import type {
  EndHandle,
  GestureOverlay,
  Ghost,
  KindHandleMark,
  ResizeHandle,
} from '../overlay';
import {
  type Press,
  pressClick,
  pressDown,
  selectedBoardRound,
} from '../selection';
import { CONNECT_TOOL, isConnectTool } from './connect';
import { landCopies } from './copies';
import type {
  GestureContext,
  LiveEdit,
  PointerInput,
  SessionGesture,
  Target,
} from './types';

type Element = DiagramNode | DiagramEdge | DiagramGroup;

/** Whether the move `name` of `place`'s kind is for `el`: what its `of`
 *  says, else a node of the shape the kind's node type of that name
 *  has, and every node when the kind has no such node type. */
function takes(
  place: KindPlace,
  name: string,
  move: Move,
  el: Element,
  kind: 'node' | 'edge' | 'group',
  kctx: KindContext
): boolean {
  if (move.of) {
    try {
      return move.of(el, kctx) === true;
    } catch {
      return false;
    }
  }
  if (kind !== 'node') return false;
  const type = place.kind.nodes?.[name];
  return !type || ((el as DiagramNode).shape ?? 'rect') === type.shape;
}

/** The moves of a kind, in the order given. */
function movesOf(place: KindPlace): [string, Move][] {
  return Object.entries(place.kind.editing?.moves ?? {});
}

/**
 * The move of `place`'s kind a press on part `part` of element `id`
 * starts: the first whose grip is that part (`body` being every part no
 * move of the kind names) and that is for the element.
 */
function moveFor(
  place: KindPlace,
  doc: DiagramDoc,
  id: Id,
  part: string,
  kctx: KindContext
): [string, Move] | undefined {
  const found = lookup(doc, id);
  if (!found) return undefined;
  const all = movesOf(place);
  const named = all.some(([, m]) => m.grip === part);
  const grip = named ? part : 'body';
  return all.find(
    ([name, m]) =>
      (m.grip ?? 'body') === grip &&
      takes(place, name, m, found.el, found.kind, kctx)
  );
}

/** The way an arrow key's step points. */
function wayOf(by: Point): Way | null {
  return by.x < 0
    ? 'left'
    : by.x > 0
      ? 'right'
      : by.y < 0
        ? 'up'
        : by.y > 0
          ? 'down'
          : null;
}

/** Whether any of `ids` is locked, or held by something locked. */
function anyLocked(doc: DiagramDoc, ids: readonly Id[]): boolean {
  return ids.some(id => {
    const f = lookup(doc, id);
    return f?.el.locked === true || lockedBy(doc, id) !== undefined;
  });
}

/** What an arrow key asks of a kind's move: the unit, the things and
 *  what the move's `step` answered, or `locked` where a lock keeps the
 *  things and the kind has a word to say so. */
export type KeyAsk =
  | { place: KindPlace; ids: readonly Id[]; landing: Landing }
  | { place: KindPlace; locked: string };

/**
 * What an arrow key would do to the selection where a kind's move has
 * keys: the selection must lie in one unit of a kind, and the first move
 * with a `step` whose chord is `chord` and that is for every selected
 * thing is asked, `amount` being how far one press goes in the diagram's
 * units. Null when no move has that key here, or it gave no landing, and
 * the key is the editor's own.
 */
export function kindKeyAsk(
  ctx: GestureContext,
  chord: 'move' | 'resize',
  by: Point,
  amount: number
): KeyAsk | null {
  const way = wayOf(by);
  const st = ctx.store.getState();
  const first = st.selection[0];
  if (!way || first === undefined || !ctx.picture()) return null;
  const place = kindPlaceOf(ctx, st.doc, first);
  if (!place || movesOf(place).length === 0) return null;
  for (const id of st.selection) {
    const other = kindPlaceOf(ctx, st.doc, id);
    if (other?.kind !== place.kind || other.region !== place.region)
      return null;
  }
  const kctx = kindContext(ctx, place, st.doc);
  if (!kctx) return null;
  const found = st.selection.map(id => lookup(st.doc, id));
  const move = movesOf(place).find(
    ([name, m]) =>
      m.step !== undefined &&
      (m.keys ?? ((m.grip ?? 'body') === 'body' ? 'move' : 'resize')) ===
        chord &&
      found.every(f => f && takes(place, name, m, f.el, f.kind, kctx))
  )?.[1];
  if (!move) return null;
  return askStep(
    ctx,
    place,
    move,
    kctx,
    st.selection,
    way,
    Math.abs(by.x + by.y) > 1,
    amount
  );
}

/**
 * What an arrow key does to the selection where a kind's move has keys
 * (`kindKeyAsk`). True when it answered, the landing run as one undo step
 * and its word said; false when the key is the editor's own.
 */
export function kindKeyStep(
  ctx: GestureContext,
  chord: 'move' | 'resize',
  by: Point,
  amount: number
): boolean {
  const asked = kindKeyAsk(ctx, chord, by, amount);
  return asked ? runAsk(ctx, asked) : false;
}

/**
 * What an arrow key would run where a kind's move has keys
 * (`kindKeyAsk`), for a caller that runs it inside a run of presses: the
 * commands, and the word to say. True when the key was the kind's and
 * there is nothing to run (a lock or a refusal, which is said), and null
 * when the key is the editor's own.
 */
export function kindKeySteps(
  ctx: GestureContext,
  chord: 'move' | 'resize',
  by: Point,
  amount: number
): true | { steps: readonly LandingStep[]; word?: string } | null {
  const asked = kindKeyAsk(ctx, chord, by, amount);
  if (!asked) return null;
  if ('locked' in asked) {
    ctx.announce(asked.locked);
    return true;
  }
  const { landing } = asked;
  const steps = landingSteps(ctx, asked.place.kind, landing.run, asked.ids);
  if (!steps) return null;
  if (steps.length === 0) {
    if (landing.word === undefined) return null;
    ctx.announce(landing.word);
    return true;
  }
  if (refusal(ctx, steps)) return true;
  return {
    steps,
    ...(landing.word !== undefined ? { word: landing.word } : {}),
  };
}

/** Runs what a key asked, and says its word. */
function runAsk(ctx: GestureContext, asked: KeyAsk): boolean {
  if ('locked' in asked) {
    ctx.announce(asked.locked);
    return true;
  }
  return runLanding(ctx, asked.place, asked.landing, asked.ids);
}

/** One press of an arrow key given to `move`: what its `step` answers.
 *  Null when the move has no keys or the step lands nowhere, and where
 *  something is locked unless the kind has the word `locked` to say. */
function askStep(
  ctx: GestureContext,
  place: KindPlace,
  move: Move,
  kctx: KindContext,
  ids: readonly Id[],
  way: Way,
  far: boolean,
  amount: number
): KeyAsk | null {
  if (!move.step) return null;
  let landing: Landing | null = null;
  try {
    landing = move.step(kctx, ids, way, far, amount);
  } catch {
    landing = null;
  }
  if (!landing) return null;
  if (anyLocked(ctx.store.getState().doc, ids)) {
    const locked = kctx.words.locked;
    return typeof locked === 'string' && locked ? { place, locked } : null;
  }
  return { place, ids, landing };
}

/** The way an arrow key points, or null for any other key. */
const ARROWS: Readonly<Record<string, Way>> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
};

/** A handle by its thing and its name. */
interface HandleRef {
  readonly id: Id;
  readonly name: string;
}

/** The gesture of a kind's moves and handles, with what the session asks
 *  of it by name. */
export interface KindMoveGesture extends SessionGesture {
  /** Puts the keys on the next handle shown by the selection, going
   *  round, and says its name. False when no handle is shown. */
  nextHandle(): boolean;
}

interface Drag {
  place: KindPlace;
  /** The move being made, or null for a line drawn from `pressed`. */
  move: Move | null;
  pressed: Id;
  ids: readonly Id[];
  origin: Point;
  start: KindStart;
  memo: Record<string, unknown>;
  /** Each frame's landing is run as it goes, in `frames`. */
  live: boolean;
  frames: LiveEdit | null;
  /** What the last live frame ran. */
  ran: Landing['run'];
  /** Alt was held at the press of a move that lands copies. */
  copy: boolean;
  /** Nothing may change: a lock, or a switch that is off. */
  still: 'locked' | 'off' | null;
  press: Press;
  click: ReturnType<typeof pressClick>;
  /** The pressed thing's shape as the ghost is drawn, when it is a node
   *  dragged by a move that is not live. */
  ghost: { box: Ghost['box']; d: string } | null;
  /** The handle the drag began from. */
  handle: HandleRef | null;
}

/** The handle a target names, when it is one a kind shows: a line's end
 *  handle is found as the end of its line is. */
function refOf(t: Target | null | undefined): HandleRef | null {
  if (t?.kind === 'kindHandle') return { id: t.id, name: t.name };
  if (t?.kind === 'end') return { id: t.id, name: t.end };
  return null;
}

export function createKindMove(ctx: GestureContext): KindMoveGesture {
  let drag: Drag | null = null;
  let landing: Landing | null = null;
  let last: PointerInput | null = null;
  let moving = false;
  /** The node the pointer rests on, or whose handle it rests on. */
  let hovered: Id | null = null;
  /** The handle the pointer rests on. */
  let over: HandleRef | null = null;
  /** The handle the keys are on. */
  let focus: HandleRef | null = null;
  /** A button held by a press, until it is let go. */
  let button: ShownHandle | null = null;
  /** The handles last worked out, and what they were worked out from. */
  let known: {
    from: readonly unknown[];
    list: readonly ShownHandle[];
    marks: readonly KindHandleMark[];
    focus: HandleRef | null;
  } | null = null;

  /** The handles shown now, worked out again only when what they are
   *  read from changed. */
  function handles(): readonly ShownHandle[] {
    const st = ctx.store.getState();
    const p = ctx.picture();
    const from = [
      p,
      p?.version,
      p?.doc,
      st.doc,
      st.selection,
      st.kinds,
      st.policy,
      hovered,
      ctx.view.zoom(),
      ctx.labels(),
      ctx.shows('kindHandles'),
    ];
    if (known && from.every((v, i) => v === known?.from[i])) return known.list;
    const list = shownHandles(ctx, hovered);
    // The keys stay on a handle while it is shown; after a button added
    // something and the selection went to it, on the handle of the same
    // name there. While a change is still being drawn the handle may be
    // gone for a moment, and the keys wait for it.
    if (focus) {
      const f = focus;
      const same =
        list.find(h => h.mark.id === f.id && h.mark.name === f.name) ??
        list.find(
          h => h.mark.name === f.name && st.selection.includes(h.mark.id)
        );
      if (same) focus = { id: same.mark.id, name: same.mark.name };
      else if (p?.doc === st.doc) focus = null;
    }
    known = { from, list, marks: marksOf(list), focus };
    return list;
  }

  function marksOf(list: readonly ShownHandle[]): readonly KindHandleMark[] {
    const f = focus;
    return list.map(h =>
      f && h.mark.id === f.id && h.mark.name === f.name
        ? { ...h.mark, focused: true }
        : h.mark
    );
  }

  /** The marks of the handles shown, the same array while nothing about
   *  them changed. */
  function marks(): readonly KindHandleMark[] {
    const list = handles();
    if (!known) return [];
    if (known.focus !== focus) {
      known.marks = marksOf(list);
      known.focus = focus;
    }
    return known.marks;
  }

  function shownAs(at: HandleRef | null): ShownHandle | null {
    if (!at) return null;
    return (
      handles().find(h => h.mark.id === at.id && h.mark.name === at.name) ??
      null
    );
  }

  /** Presses a button: its thing is selected alone, then its command is
   *  run as one undo step. */
  function pressButton(h: ShownHandle): void {
    const st = ctx.store.getState();
    const { id } = h.mark;
    if (st.selection.length !== 1 || st.selection[0] !== id)
      ctx.select({ type: 'set', ids: [id] });
    const { run } = h.handle;
    if (run === undefined) return;
    const before = ctx.store.getState().doc;
    runLanding(ctx, h.place, { run }, [id]);
    // One command is followed as when a key runs it.
    const one = Array.isArray(run) ? (run.length === 1 ? run[0] : null) : run;
    if (one && ctx.store.getState().doc !== before)
      ctx.followed(typeof one === 'string' ? one : one.command);
  }

  /** The move a grip handle starts for its thing, with its name. */
  function gripMove(
    h: ShownHandle,
    kctx: KindContext
  ): [string, Move] | undefined {
    const found = lookup(ctx.store.getState().doc, h.mark.id);
    if (!found) return undefined;
    return movesOf(h.place).find(
      ([name, m]) =>
        m.grip === h.handle.grip &&
        takes(h.place, name, m, found.el, found.kind, kctx)
    );
  }

  function clear(): void {
    drag = null;
    landing = null;
    last = null;
    moving = false;
    ctx.changed();
  }

  /** The pointer as a move is told of it. */
  function pointerOf(d: Drag, input: PointerInput) {
    let by = { x: input.at.x - d.origin.x, y: input.at.y - d.origin.y };
    if (input.shift && d.move?.oneAxis !== false)
      by =
        Math.abs(by.x) >= Math.abs(by.y)
          ? { x: by.x, y: 0 }
          : { x: 0, y: by.y };
    const snap = ctx.snapping();
    const pull = !input.mod && snap.off !== true;
    // The grid is kept to where it is shown, unless Cmd or Ctrl is held.
    const grid = input.mod ? null : editorGrid(ctx.store.getState().doc);
    return {
      at: input.at,
      by,
      pull,
      reach: pull ? (snap.distance ?? 6) / ctx.view.zoom() : 0,
      px: 1 / ctx.view.zoom(),
      ...(grid && grid.style !== 'none' && grid.size > 0
        ? { grid: grid.size }
        : {}),
      ...(d.copy ? { copy: true } : {}),
    };
  }

  /** Asks the kind where the pointer would land. */
  function ask(d: Drag, input: PointerInput): Landing | null {
    const doc = ctx.store.getState().doc;
    const kctx = kindContext(
      ctx,
      d.place,
      doc,
      d.start,
      d.memo,
      false,
      d.handle?.name
    );
    if (!kctx) return null;
    const pointer = pointerOf(d, input);
    try {
      return d.move
        ? d.move.land(kctx, d.ids, pointer)
        : (d.place.kind.editing?.connect?.(kctx, d.pressed, pointer) ?? null);
    } catch {
      return null;
    }
  }

  /** Runs one live frame's landing on top of the frames before. */
  function runFrame(d: Drag, l: Landing | null): void {
    if (!d.frames?.open || !l || l.run === undefined) return;
    if (sameRun(l.run, d.ran)) return;
    const steps = landingSteps(ctx, d.place.kind, l.run, d.ids);
    if (!steps) return;
    d.ran = l.run;
    runSteps(d.frames, steps);
  }

  /** Starts `move` for `ids`, the pressed thing `pressed` first. */
  function begin(
    place: KindPlace,
    move: Move,
    pressed: Id,
    ids: readonly Id[],
    unit: KindContext,
    input: PointerInput,
    how: { press: Press; click: ReturnType<typeof pressClick> },
    copy = false,
    handle: HandleRef | null = null
  ): void {
    const doc = ctx.store.getState().doc;
    const still = anyLocked(doc, ids) ? 'locked' : null;
    const memo: Record<string, unknown> = {};
    let live = false;
    if (!copy) {
      try {
        live =
          typeof move.live === 'function'
            ? move.live(
                { ...unit, memo, ...(handle ? { handle: handle.name } : {}) },
                ids
              ) === true
            : move.live === true;
      } catch {
        live = false;
      }
    }
    const el = lookup(doc, pressed);
    const box = el?.kind === 'node' ? unit.boxes.get(pressed) : undefined;
    drag = {
      place,
      move,
      pressed,
      ids,
      origin: input.at,
      start: { doc: unit.doc, boxes: unit.boxes, lines: unit.lines },
      memo,
      live,
      frames: null,
      ran: undefined,
      copy,
      still,
      press: how.press,
      click: how.click,
      handle,
      ghost:
        !live && !still && !handle && box && el?.kind === 'node'
          ? {
              box: { ...box, id: pressed } as Ghost['box'],
              // Drawn as the node is, mirrored with it.
              d: mirroredPath(
                ctx.shapes
                  .get(drawnShape(pressed) ?? el.el.shape ?? 'rect')
                  .outline(box.w, box.h, el.el),
                box.w,
                box.h,
                ctx.picture()?.node(pressed)
              ),
            }
          : null,
    };
  }

  /** The shape the node `id` is drawn as, which its kind's look may have
   *  given it. */
  function drawnShape(id: Id): string | undefined {
    return ctx.picture()?.measured.nodes.find(t => t.id === id)?.shape;
  }

  /** Lands copies of the things a move holds: they are copied where they
   *  stand, the move is asked again with the copies, and what it answers
   *  is run, all one undo step. A refusal of the landing shown is said
   *  before anything is copied. */
  function landCopy(d: Drag, input: PointerInput, shown: Landing): void {
    const move = d.move;
    const steps = landingSteps(ctx, d.place.kind, shown.run, d.ids);
    if (!move || !steps || steps.length === 0 || refusal(ctx, steps)) return;
    landCopies(ctx, d.ids, (copies, edit) => {
      const kctx = kindContext(
        ctx,
        d.place,
        ctx.store.getState().doc,
        d.start,
        d.memo
      );
      let l: Landing | null = null;
      try {
        l = kctx ? move.land(kctx, copies, pointerOf(d, input)) : null;
      } catch {
        l = null;
      }
      const placed = l && landingSteps(ctx, d.place.kind, l.run, copies);
      for (const s of placed ?? []) edit.run(s.command, s.args);
    });
    if (shown.word) ctx.announce(shown.word);
  }

  /** What a press on `t` took hold of: the element, and the part a move's
   *  `grip` is matched with, the name of its shape's part where it has
   *  one (`Hit.shapePart`). */
  function hitOf(t: Target): { id: Id; part: string } | null {
    return t.kind === 'element'
      ? { id: t.hit.id, part: t.hit.shapePart ?? t.hit.part }
      : null;
  }

  /** Whether a drag that changes nothing still shows its landing. */
  function shownStill(d: Drag): boolean {
    return d.still === 'locked' && d.live;
  }

  /** The pointer moved during a drag. */
  function moveTo(input: PointerInput): void {
    const d = drag;
    if (!d) return;
    moving = true;
    last = input;
    // A thing kept still shows nothing, but a locked thing of a live move,
    // which shows where it would have gone and runs nothing.
    if (d.still && !shownStill(d)) {
      ctx.changed();
      return;
    }
    if (d.live && !d.still && !d.frames) d.frames = ctx.frames(d.place.region);
    landing = ask(d, input);
    if (d.live && !d.still) runFrame(d, landing);
    ctx.changed();
  }

  /** The marks drawn with the kinds' own handles, and those drawn as
   *  resize handles and as the handles at a line's ends are. */
  function drawnAs(
    shown: readonly KindHandleMark[],
    dragging: boolean
  ): GestureOverlay {
    if (!shown.some(m => m.glyph === 'square' || m.glyph === 'end'))
      return shown.length > 0 ? { kindHandles: shown } : {};
    const doc = ctx.store.getState().doc;
    const own: KindHandleMark[] = [];
    const squares: ResizeHandle[] = [];
    const ends: EndHandle[] = [];
    for (const m of shown) {
      if (m.glyph === 'square')
        squares.push({ handle: m.name, x: m.x, y: m.y });
      else if (m.glyph === 'end') {
        const found = lookup(doc, m.id);
        const end = m.name === 'from' ? 'from' : 'to';
        // A line's ends are not drawn while one of them is dragged.
        if (found?.kind === 'edge' && !dragging)
          ends.push({
            end,
            x: m.x,
            y: m.y,
            setting: endSetting(found.el, end),
            side: null,
            along: null,
          });
      } else own.push(m);
    }
    ends.sort((a, b) => (a.end < b.end ? -1 : a.end > b.end ? 1 : 0));
    return {
      ...(own.length > 0 ? { kindHandles: own } : {}),
      ...(squares.length > 0 ? { handles: squares } : {}),
      ...(ends.length > 0
        ? {
            connect: {
              ports: [],
              ends,
              preview: null,
              target: null,
              side: null,
              head: false,
              refused: null,
              slide: null,
            },
          }
        : {}),
    };
  }

  /** The cursor a move asks for. */
  function cursorOf(move: Move, held: boolean): string {
    const f = ctx.feel().cursors;
    if (move.cursor === 'connect') return f.connect;
    return move.cursor ?? (held ? f.grabbing : f.grab);
  }

  /** The cursor over a thing one of its kind's moves starts from, the
   *  last answer kept while nothing it was read from changed. */
  let pointed: { from: readonly unknown[]; cursor: string | null } | null =
    null;
  function cursorOver(id: Id, part: string): string | null {
    const st = ctx.store.getState();
    const from = [st.doc, st.kinds, st.policy, st.selection, id, part];
    if (pointed && from.every((v, i) => v === pointed?.from[i]))
      return pointed.cursor;
    let cursor: string | null = null;
    const place = kindPlaceOf(ctx, st.doc, id);
    if (place?.kind.editing?.moves && !st.policy?.readOnly) {
      const unit = kindContext(ctx, place, st.doc);
      const found =
        unit &&
        selectedBoardRound(st.doc, st.selection, id) === undefined &&
        moveFor(place, st.doc, id, part, unit);
      if (found && !found[1].needs?.some(a => !ctx.allows(a as Ability)))
        cursor = cursorOf(found[1], false);
    }
    pointed = { from, cursor };
    return cursor;
  }

  return {
    press(input) {
      const st = ctx.store.getState();
      const doc = st.doc;
      const t = input.target;
      const connecting =
        isConnectTool(input.tool) ||
        (input.tool === 'select' && t.kind === 'port');
      if (input.tool !== 'select' && !connecting) return false;
      if (st.policy?.readOnly) return false;
      const ref = refOf(t);
      if (ref) {
        const h = shownAs(ref);
        if (!h || input.tool !== 'select') return false;
        focus = null;
        if (h.mark.type === 'run') {
          button = h;
          ctx.changed();
          return true;
        }
        // A grip: the move it names, for its thing alone. A grip no move
        // answers to takes the press and does nothing.
        const unit = kindContext(ctx, h.place, doc);
        const found = unit && gripMove(h, unit);
        if (!unit || !found) return true;
        const { id } = h.mark;
        if (!st.selection.includes(id)) ctx.select({ type: 'set', ids: [id] });
        begin(
          h.place,
          found[1],
          id,
          [id],
          unit,
          input,
          {
            press: { on: 'empty', shift: false },
            click: { type: 'none' } as ReturnType<typeof pressClick>,
          },
          false,
          { id, name: h.mark.name }
        );
        return true;
      }
      const on = t.kind === 'port' ? { id: t.id, part: 'node' } : hitOf(t);
      if (!on || !ctx.picture()) return false;
      const place = kindPlaceOf(ctx, doc, on.id);
      if (!place) return false;
      const editing = place.kind.editing;
      const unit = kindContext(ctx, place, doc);
      if (!unit) return false;
      const start: KindStart = {
        doc: unit.doc,
        boxes: unit.boxes,
        lines: unit.lines,
      };
      if (connecting) {
        if (!editing?.connect || !unit.node(on.id)) return false;
        if (editing.connectsFrom) {
          let from = false;
          try {
            from = editing.connectsFrom(unit, on.id) === true;
          } catch {
            from = false;
          }
          if (!from) return false;
        }
        // The thing a line is drawn from is selected, as by any press.
        ctx.select(
          pressDown(doc, st.selection, st.entered, on.id, input.shift).change
        );
        drag = {
          place,
          move: null,
          pressed: on.id,
          ids: [on.id],
          origin: input.at,
          start,
          memo: {},
          live: false,
          frames: null,
          ran: undefined,
          copy: false,
          still: !ctx.allows('connect')
            ? 'off'
            : anyLocked(doc, [on.id])
              ? 'locked'
              : null,
          press: { on: 'empty', shift: false },
          click: { type: 'none' } as ReturnType<typeof pressClick>,
          ghost: null,
          handle: null,
        };
        return true;
      }
      // A selected unit is moved whole by a drag on anything in it.
      if (!editing?.moves) return false;
      if (selectedBoardRound(doc, st.selection, on.id) !== undefined)
        return false;
      const found = moveFor(place, doc, on.id, on.part, unit);
      if (!found) return false;
      const [name, move] = found;
      // Alt copies, where the move says it lands copies; and a move that
      // needs a switch the host turned off leaves the press alone.
      if (input.alt && move.copies !== true) return false;
      if (move.needs?.some(a => !ctx.allows(a as Ability))) return false;
      const down = pressDown(doc, st.selection, st.entered, on.id, input.shift);
      ctx.select(down.change);
      // The selected things the move is for, the pressed one first; a
      // copy is of the pressed one alone.
      const ids = input.alt
        ? [on.id]
        : [
            on.id,
            ...ctx.store.getState().selection.filter(id => {
              const f = id === on.id ? undefined : lookup(doc, id);
              return (
                !!f &&
                takes(place, name, move, f.el, f.kind, unit) &&
                !unit.locked(id)
              );
            }),
          ];
      begin(
        place,
        move,
        on.id,
        ids,
        unit,
        input,
        { press: down.press, click: pressClick(down.press, on.id) },
        input.alt
      );
      return true;
    },
    move: moveTo,
    end(input, moved) {
      const b = button;
      if (b) {
        // Let go on the button, it is pressed; dragged off it, it is not.
        button = null;
        ctx.changed();
        const t = ctx.hits.targetAt(input.at);
        if (
          t.kind === 'kindHandle' &&
          t.id === b.mark.id &&
          t.name === b.mark.name
        )
          pressButton(b);
        return;
      }
      const d = drag;
      if (!d) return;
      if (!moved) {
        d.frames?.cancel();
        const click = d.move ? d.click : null;
        clear();
        if (click) ctx.select(click);
        return;
      }
      if (d.still) {
        // A lock is said where the drop would have changed something.
        const would = d.still === 'locked' ? ask(d, input) : null;
        clear();
        if (would?.run !== undefined) {
          const kctx = kindContext(ctx, d.place, ctx.store.getState().doc);
          ctx.announce(kctx?.words.locked || ctx.labels().moveLocked);
        }
        return;
      }
      const l = ask(d, input);
      if (d.live) {
        if (!d.frames) d.frames = ctx.frames(d.place.region);
        runFrame(d, l);
        d.frames.commit();
        clear();
        // A live move that ran nothing says nothing.
        if (l && d.ran !== undefined) {
          if (l.word) ctx.announce(l.word);
          else sayAlso(ctx, l, true);
        }
        return;
      }
      clear();
      if (l && d.copy) landCopy(d, input, l);
      else if (l) {
        const before = ctx.store.getState().doc;
        runLanding(ctx, d.place, l, d.ids);
        // A line drawn with the connect tool gives the tool back.
        if (
          !d.move &&
          ctx.store.getState().doc !== before &&
          ctx.tool() === CONNECT_TOOL
        )
          ctx.setTool('select');
      }
    },
    cancel() {
      button = null;
      const d = drag;
      if (!d) return;
      d.frames?.cancel();
      clear();
    },
    hit(at) {
      const list = handles();
      if (list.length === 0) return null;
      if (drag) return null;
      const feel = ctx.feel();
      const zoom = ctx.view.zoom();
      let best: ShownHandle | null = null;
      let far = Number.POSITIVE_INFINITY;
      for (const h of list) {
        // A square is pressed as a resize handle is, a line's end as the
        // handle at a line's end is.
        const reach =
          (h.mark.glyph === 'square'
            ? feel.resize.hit
            : h.mark.glyph === 'end'
              ? feel.connect.hit
              : feel.handle.hit) /
          2 /
          zoom;
        const dx = Math.abs(at.x - h.mark.x);
        const dy = Math.abs(at.y - h.mark.y);
        if (dx > reach || dy > reach || dx * dx + dy * dy >= far) continue;
        best = h;
        far = dx * dx + dy * dy;
      }
      if (!best) return null;
      const { id, name, glyph } = best.mark;
      return glyph === 'end' && (name === 'from' || name === 'to')
        ? { kind: 'end', id, end: name }
        : { kind: 'kindHandle', id, name };
    },
    hover(at, target) {
      const on =
        at && target?.kind === 'kindHandle'
          ? { id: target.id, name: target.name }
          : null;
      const node =
        on?.id ??
        (at && target?.kind === 'element' && target.hit.kind === 'node'
          ? target.hit.id
          : null);
      if (node === hovered && on?.id === over?.id && on?.name === over?.name)
        return;
      hovered = node;
      over = on;
      ctx.changed();
    },
    key(e, down) {
      // A key that changes how the pointer is read asks the move again
      // where the pointer is.
      if (drag && last && moving && !drag.still) {
        const held =
          e.key === 'Meta' || e.key === 'Control'
            ? { mod: down }
            : e.key === 'Shift'
              ? { shift: down }
              : null;
        if (!held) return false;
        e.preventDefault();
        moveTo({ ...last, ...held });
        return true;
      }
      if (!down || !focus || drag || button) return false;
      const h = shownAs(focus);
      if (!h) return false;
      if (e.altKey || e.ctrlKey || e.metaKey) return false;
      if (e.key === 'Escape') {
        focus = null;
        e.preventDefault();
        ctx.changed();
        return true;
      }
      if (h.mark.type === 'run') {
        if (e.key !== 'Enter' && e.key !== ' ') return false;
        e.preventDefault();
        if (!e.repeat) pressButton(h);
        return true;
      }
      const way = ARROWS[e.key];
      const kctx =
        way &&
        kindContext(
          ctx,
          h.place,
          ctx.store.getState().doc,
          undefined,
          undefined,
          false,
          h.mark.name
        );
      const move = kctx && gripMove(h, kctx)?.[1];
      if (!way || !kctx || !move?.step) return false;
      e.preventDefault();
      const asked = askStep(
        ctx,
        h.place,
        move,
        kctx,
        [h.mark.id],
        way,
        e.shiftKey,
        e.shiftKey ? 10 : 1
      );
      if (asked) runAsk(ctx, asked);
      return true;
    },
    nextHandle() {
      // The handles of what is selected: one under the pointer alone is
      // the pointer's.
      const selection = ctx.store.getState().selection;
      const list = handles().filter(
        h =>
          selection.includes(h.mark.id) &&
          h.mark.glyph !== 'square' &&
          h.mark.glyph !== 'end'
      );
      if (list.length === 0 || drag || button) return false;
      const f = focus;
      const at = f
        ? list.findIndex(h => h.mark.id === f.id && h.mark.name === f.name)
        : -1;
      const next = list[(at + 1) % list.length] as ShownHandle;
      focus = { id: next.mark.id, name: next.mark.name };
      ctx.announce(next.mark.word);
      ctx.changed();
      return true;
    },
    overlay() {
      const d = drag;
      const at = last;
      const shown = marks();
      if (!d || !at || !moving || (d.still && !shownStill(d))) {
        if (shown.length === 0) return null;
        // The pointer resting on a handle shows what it is called.
        const named = !d && !button && ctx.feel().hover.hint && shownAs(over);
        return {
          ...drawnAs(shown, d !== null),
          ...(named && named.mark.glyph !== 'square'
            ? {
                hint: {
                  x: named.mark.x,
                  y: named.mark.y,
                  text: named.mark.word,
                  back: null,
                },
              }
            : {}),
        };
      }
      const by = { x: at.at.x - d.origin.x, y: at.at.y - d.origin.y };
      // Its word stands at the handle dragged, else at the pointer.
      const grip = shownAs(d.handle)?.mark ?? at.at;
      const drawn = landingMarks(ctx, landing, { x: grip.x, y: grip.y }, by);
      if (!d.move && !drawn.connect) {
        // A line being drawn with nowhere to land yet: from the thing to
        // the pointer.
        const b = d.start.boxes.get(d.pressed);
        if (b)
          drawn.connect = {
            ports: [],
            ends: [],
            preview: [{ x: b.x + b.w / 2, y: b.y + b.h / 2 }, at.at],
            target: null,
            side: null,
            head: true,
            refused: null,
            slide: null,
          };
      }
      // A thing a line is drawn from stays where it is.
      if (d.ghost && !landing?.preview)
        drawn.ghost = {
          box: {
            ...d.ghost.box,
            x: d.ghost.box.x + by.x,
            y: d.ghost.box.y + by.y,
          },
          d: d.ghost.d,
        };
      return {
        ...drawnAs(shown, true),
        ...drawn,
        dragging: true,
      };
    },
    cursor(target) {
      const f = ctx.feel().cursors;
      if (drag) {
        if (!drag.move) return f.connect;
        if (drag.move.cursor) return cursorOf(drag.move, true);
        return moving ? f.grabbing : null;
      }
      if (button) return 'pointer';
      const h = shownAs(refOf(target));
      if (h) {
        if (h.mark.type !== 'grip') return 'pointer';
        const unit = kindContext(ctx, h.place, ctx.store.getState().doc);
        const move = unit && gripMove(h, unit)?.[1];
        return move ? cursorOf(move, false) : f.grab;
      }
      if (target?.kind === 'element' && ctx.tool() === 'select')
        return cursorOver(
          target.hit.id,
          target.hit.shapePart ?? target.hit.part
        );
      return null;
    },
  };
}
