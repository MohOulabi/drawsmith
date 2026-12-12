/* One writing: Mermaid text that arrives a little at a time, as a model's
   reply does, written into an editing session while a person edits. A
   document written as JSON text (text that starts with `{`) arrives the
   same way, read by `fromJson`. A host's kind may write its own text
   too: the writing is then given the kind's `read`, and reads nothing as
   Mermaid or JSON.

   The host hands over all the text it has each time it has more. It is
   read at most once a frame, and never before the picture of the batch
   before is shown, so batches never queue up behind drawings. Each read is
   merged with the canvas (`mergeArriving`): what the writing wrote and
   nobody touched follows the text, and the rest stays. The first batch
   opens the store's step for the writing, beneath every step the person
   makes meanwhile, so Undo takes back only their own.

   A writing ends once: as complete, when the host says the text is all
   there (its last line is then read too), or as stopped (by `stop`, an
   unsupported type, a load, a trip through the history to beneath the
   writing). After the end no more text is read, and a change that waited
   for something a person held still lands when they let go.

   While it is open the boxes it wrote and nobody touched may move to make
   room for what arrives (`placing.ts`): what moved glides and what is new
   fades in, and the next read waits for a glide to end. When it ends as
   complete those boxes are laid out once more as a set, round everything
   else, in the same step (`settle`). */

import {
  coerceDoc,
  type DiagramDoc,
  type Geometry,
  type Id,
  type Kind,
  type KindWarning,
  type Rect,
} from '@drawsmith/core';
import {
  isSequenceRule,
  kindIdFields,
  type NewId,
  nextRegionId,
  type Op,
  type OpenStep,
  unmetAfter,
} from '@drawsmith/core/edit';
import {
  mergeArriving,
  type StreamBase,
  startBase,
  tookPlaces,
  writtenIn,
} from '@drawsmith/core/internal/stream';
import type { Extending } from '@drawsmith/core/internal/stream/extend';
import type { FromJsonResult, JsonWarning } from '@drawsmith/core/json';
import type { MermaidWarning } from '@drawsmith/core/mermaid';
import { loadMermaid } from '@drawsmith/core/mermaid/load';
import { editedForm } from '../session/as-region';
import type { EditorSession } from '../session/session';
import { mayMakeRoom } from './placing';

/** What the last read gave: `idle` before any text, `loading` while the
 *  text is not a diagram yet, and otherwise the reader's word. */
export type StreamStatus =
  | 'idle'
  | 'loading'
  | 'ok'
  | 'unsupported'
  | 'empty'
  | 'error';

/** How a writing ended. */
export type StreamEnded = 'complete' | 'stopped';

/** An op of the writing's that the canvas refused, left out so the
 *  writing goes on. */
export interface StreamOpDropped {
  code: 'stream-op-dropped';
  severity: 'warning';
  /** A sentence for people and models. Not stable. */
  message: string;
}

/** A box a person changed, or a step of theirs names, that the text
 *  then opened as a frame: the box stays as it is, and the frame is
 *  written beside it under another id. */
export interface StreamFrameBeside {
  code: 'stream-frame-beside';
  severity: 'warning';
  /** A sentence for people and models. Not stable. */
  message: string;
  /** The box that stays. */
  id: Id;
}

/** What a writing that extends the canvas could not do: a change the
 *  answer made to something already there, which was left, or a kind of
 *  diagram whose parts are not matched, so the answer was added beside. */
export interface StreamExtendWarning {
  code: 'extend-changes-ignored' | 'extend-not-matched';
  severity: 'warning';
  /** A sentence for people and models. Not stable. */
  message: string;
  /** With `extend-changes-ignored`: how many things on the canvas the
   *  answer said otherwise of. */
  count?: number;
}

/** What the reader could not express, and what the writing left out.
 *  Every one carries `code`, `severity` and `message`: a kind's own
 *  warning is handed on with `warning` where it gives no severity. */
export type StreamWarning =
  | MermaidWarning
  | JsonWarning
  | (KindWarning & { readonly severity: 'warning' | 'info' })
  | StreamOpDropped
  | StreamFrameBeside
  | StreamExtendWarning;

/** What a writing that extends the canvas is given besides `true`. */
export interface StreamExtend {
  /** The names `toMermaid` gave with the text the host sent
   *  (`ToMermaidResult.names`), so an answer that writes `node_3` refers
   *  to `node:3`. Absent: ids match as themselves only. */
  readonly names?: Readonly<Record<string, string>> | undefined;
}

/** How a writing reads its text. */
export interface StreamOptions {
  /** A reader of the host's own in place of Mermaid: a kind's `read`
   *  (`kind.read`), given all the text there is each time, with
   *  `streaming` true until the text is complete. Its document is read
   *  through `coerceDoc`. Text it gives null for is not a diagram yet,
   *  and at the end none at all. It must give the same element the same
   *  id on every call, as a kind's `read` promises, since the writing is
   *  merged element by element by id. Absent: text that starts with `{`
   *  is a document written as JSON, read by `fromJson` from
   *  `@drawsmith/core/json`, and any other text is Mermaid. */
  readonly read?: Kind['read'] | undefined;
  /** What happens when the writing ends as complete: `fresh` lays out
   *  once more the boxes it wrote that nobody placed, as a set round
   *  everything else, and they glide there; `keep` leaves them where they
   *  grew. A writing that is stopped is never laid out again. A mind map
   *  grows from what is drawn and is always laid out fresh once at a
   *  complete end, whichever is given. Absent: `fresh`. */
  readonly settle?: 'fresh' | 'keep' | undefined;
  /** The host sent the diagram on the canvas and asked for more: what the
   *  answer repeats of what was on the canvas at this call refers to it
   *  and is never changed, and only the rest is added, joined to what is
   *  there. Pass `{ names }` with the names `toMermaid` gave, so ids it
   *  renamed are known. A new message goes after the one before it, and
   *  a new topic under its parent. Timelines, journeys and kanban boards
   *  are not matched, and land beside with the warning
   *  `extend-not-matched`. Absent or false: the answer is a diagram of
   *  its own, beside what is there. */
  readonly extend?: boolean | StreamExtend | undefined;
  /** With `extend`: the canvas the answer may refer to, where the writing
   *  opened before this call. Absent: the document now.
   *  @internal */
  readonly opening?: DiagramDoc | undefined;
}

/** What a writing reports. */
export interface StreamState {
  status: StreamStatus;
  /** True until the writing ends. */
  streaming: boolean;
  /** How it ended; absent while it is open. */
  ended?: StreamEnded;
  warnings: readonly StreamWarning[];
  /** What it has added so far that is still on the canvas. */
  added: { nodes: number; edges: number; groups: number };
  /** The element it wrote last. */
  newest?: Id;
  /** The box round the nodes and frames it wrote that are drawn, in the
   *  canvas's units, for a control that brings them into view. Absent
   *  before any is drawn. */
  bounds?: Rect;
  /** With `error`: a sentence saying what went wrong. */
  message?: string;
  /** With `unsupported`: the Mermaid type, and the diagram's text. */
  type?: string;
  source?: string;
}

/** One writing into a session, as `createStream` gives it. */
export interface Stream {
  /** All the text there is so far, each time there is more. Text that is
   *  empty, or only white space, is nothing new. */
  setSource(text: string): void;
  /** The text is all there: its last line is read too, and the writing
   *  ends as complete. */
  end(): void;
  /** Ends the writing as stopped: nothing more is read, and a line still
   *  unfinished stays out. */
  stop(): void;
  getState(): StreamState;
  /** Calls `listener` whenever the state changes; gives back the call
   *  that stops it. */
  subscribe(listener: () => void): () => void;
}

/** Times a refused batch is applied again without the op it named. */
const RETRIES = 8;

/** How long a batch waits for its picture before the next goes ahead
 *  anyway, in ms. */
const SHOWN_LIMIT = 1000;

const NOTHING: ReadonlySet<Id> = new Set();

/** What a host's reader gave, in the shape a Mermaid read has: a reader
 *  that throws gives nothing, as one that gives null does. */
function readOwn(
  read: NonNullable<Kind['read']>,
  text: string,
  streaming: boolean
):
  | { status: 'ok'; doc: DiagramDoc; warnings: readonly StreamWarning[] }
  | { status: 'empty'; partial: boolean; warnings: readonly StreamWarning[] } {
  let got: ReturnType<typeof read> = null;
  try {
    got = read(text, { streaming });
  } catch {}
  return got?.doc
    ? {
        status: 'ok',
        doc: coerceDoc(got.doc).doc,
        warnings: (got.warnings ?? []).map(w => ({
          ...w,
          severity: w.severity === 'info' ? 'info' : 'warning',
        })),
      }
    : { status: 'empty', partial: streaming, warnings: [] };
}

/** The JSON text reader, loaded the first time a writing reads JSON. */
let jsonReader: Promise<typeof import('@drawsmith/core/json')> | undefined;

/** Reads a document written as JSON text: a reader that could not be
 *  loaded reads nothing yet, and is tried again next time. */
async function readJson(
  text: string,
  streaming: boolean
): Promise<FromJsonResult> {
  jsonReader ??= import('@drawsmith/core/json');
  try {
    return (await jsonReader).fromJson(text, { streaming });
  } catch {
    jsonReader = undefined;
    return { status: 'empty', reason: 'empty', warnings: [], partial: true };
  }
}

/**
 * Starts a writing into `session`: Mermaid text, a document written as
 * JSON text, or with `options.read`
 * a kind's own text, that arrives while a person edits. One call is one
 * writing; after `end` or `stop` it only reports.
 */
export function createStream(
  session: EditorSession,
  options: StreamOptions = {}
): Stream {
  const own = options.read;
  const fresh = options.settle !== 'keep';
  const { store } = session;
  const ext = options.extend;
  const opening = options.opening ?? store.getState().doc;
  /** The matching for an answer that extends the canvas, loaded only for
   *  such a writing, or null when it could not be. */
  const extendLoad = ext
    ? import('@drawsmith/core/internal/stream/extend').then(
        m => m,
        () => null
      )
    : undefined;
  let extending: Extending | null | undefined;
  let extendWarnings: readonly StreamWarning[] = [];
  const win = window;
  const listeners = new Set<() => void>();
  let state: StreamState = {
    status: 'idle',
    streaming: true,
    warnings: [],
    added: { nodes: 0, edges: 0, groups: 0 },
  };
  let base: StreamBase = startBase(store.getState().doc);
  let step: OpenStep | null = null;
  /** The latest text, and whether it has been read. */
  let text = '';
  let unread = false;
  /** The document the text gave last, which a merge runs on again when
   *  the canvas changes under it. */
  let arriving: DiagramDoc | null = null;
  /** Held elements whose change waits. */
  let waiting: readonly Id[] = [];
  let ending = false;
  let reading = false;
  let frame = 0;
  let shownTimer = 0;
  let waitShown = false;
  let readWarnings: readonly StreamWarning[] = [];
  let dropped: (StreamOpDropped | StreamFrameBeside)[] = [];
  /** True while the writing's own batch is applied. */
  let ours = false;
  /** True while the end waits for its settle to be laid out. */
  let settling = false;
  /** The last glide seen, and when the one that moved things ends. */
  let glideSeen = session.getGlide()?.id ?? 0;
  let glideTimer = 0;

  function set(next: Partial<StreamState>): void {
    state = { ...state, ...next };
    for (const fn of [...listeners]) fn();
  }

  const count = (doc: DiagramDoc) => writtenIn(base, doc);

  /** Reads the latest text at the next frame, once the last batch is
   *  shown and no read is running. */
  function schedule(): void {
    if (frame || reading || waitShown || state.ended) return;
    frame = win.requestAnimationFrame(() => {
      frame = 0;
      void read();
    });
  }

  async function read(): Promise<void> {
    if (state.ended) return;
    if (!unread) {
      if (ending) finish('complete');
      else if (arriving) merge();
      return;
    }
    unread = false;
    const complete = ending;
    reading = true;
    // Text that starts with `{` is a document, the rule `renderDiagram`
    // reads by too.
    const json = !own && /^\s*\{/.test(text);
    if (extendLoad && extending === undefined) {
      const m = await extendLoad;
      // A document's ids are its names, so a JSON answer refers by id
      // alone, and only Mermaid text has names `toMermaid` gave.
      extending =
        m?.startExtend(opening, {
          names: typeof ext === 'object' && !json ? ext.names : undefined,
          mermaid: !own && !json,
        }) ?? null;
    }
    if (extending === null) {
      reading = false;
      set({
        status: 'error',
        message: 'The matching for `extend` did not load.',
      });
      finish('stopped');
      return;
    }
    const r = own
      ? readOwn(own, text, !complete)
      : json
        ? await readJson(text, !complete)
        : await loadMermaid(text, { streaming: !complete });
    reading = false;
    if (state.ended) return;
    readWarnings = r.warnings;
    if (r.status === 'unsupported') {
      set({
        status: 'unsupported',
        type: r.type,
        source: r.source,
        warnings: r.warnings,
      });
      finish('stopped');
      return;
    }
    if (r.status === 'empty') {
      // Not a diagram yet, or none at all: nothing is written and nothing
      // is taken back.
      if (!arriving)
        set({ status: r.partial ? 'loading' : 'empty', warnings: r.warnings });
    } else {
      arriving = r.doc;
      merge();
    }
    if (unread || ending) schedule();
  }

  /** The region a diagram whose rule seats every node (a mind map, a
   *  sequence diagram) is written into, taken at the first batch and kept,
   *  so the text and the canvas have one form from the first element on,
   *  as the editor makes such a document when it opens one. */
  let region: Id | undefined;

  /** Merges the last document read with the canvas as it is now. */
  function merge(): void {
    if (!arriving || (step && !step.live)) return;
    const st = store.getState();
    const { doc, kinds } = st;
    region ??= nextRegionId(doc, step?.named() ?? NOTHING);
    const seated = editedForm(arriving, st, region);
    const at = extending?.refer(base, seated);
    extendWarnings = at?.warnings ?? [];
    const r = mergeArriving(doc, at?.doc ?? seated, at?.base ?? base, {
      held: session.held(),
      named: step?.named() ?? NOTHING,
      actedOn: step?.named(false) ?? NOTHING,
      // What a kind says its things need keeps an element out until it
      // is there.
      ...(kinds?.length ? { lacking: ops => unmetAfter(doc, ops, kinds) } : {}),
      // Ids a kind keeps in its own fields follow a renamed element.
      ...(kinds?.length ? { idFields: kindIdFields(kinds) } : {}),
      ids: storeIds,
    });
    base = r.base;
    waiting = r.waiting;
    for (const id of r.beside ?? [])
      dropped = [
        ...dropped,
        {
          code: 'stream-frame-beside',
          severity: 'warning',
          message: `The text made ${id} a frame. The box stays as a person left it, and the frame was written beside it.`,
          id,
        },
      ];
    let ok = true;
    if (r.ops.length > 0) {
      step ??= store.stream();
      ours = true;
      try {
        ok = applyAll(step, r.ops);
      } finally {
        ours = false;
      }
      if (ok) waitForPicture(r.added);
    }
    const newest = r.added.at(-1) ?? state.newest;
    set({
      status: ok ? 'ok' : 'error',
      warnings: [...readWarnings, ...extendWarnings, ...dropped],
      added: count(store.getState().doc),
      ...(newest !== undefined ? { newest } : {}),
    });
    if (!ok) finish('stopped');
  }

  /** The store's own source of ids over its document now, as a command
   *  is given it: a command that writes nothing changes nothing, and with
   *  the policy stepped round it always runs. */
  function storeIds(): NewId {
    let made: NewId | undefined;
    store.run(
      ctx => {
        made = ctx.newId;
        return { ops: [] };
      },
      undefined,
      { ignorePolicy: true }
    );
    return made as NewId;
  }

  /** Applies `ops` into the step, leaving out an op the canvas refuses,
   *  up to `RETRIES` times. False when the step took nothing. */
  function applyAll(w: OpenStep, ops: Op[]): boolean {
    let batch = ops;
    for (let i = 0; i <= RETRIES; i++) {
      const out = w.apply(batch);
      if (out.ok) return true;
      if (out.reason !== 'refused') return false;
      const at = /^\[(\d+)\]/.exec(out.issue.path);
      if (!at) return false;
      const index = Number(at[1]);
      dropped = [
        ...dropped,
        {
          code: 'stream-op-dropped',
          severity: 'warning',
          message: `An op of the writing was left out: ${out.issue.message}`,
        },
      ];
      batch = batch.filter((_, k) => k !== index);
      if (batch.length === 0) return true;
    }
    return false;
  }

  /** What the picture being waited for must show. */
  let showing: readonly Id[] = [];
  function waitForPicture(added: readonly Id[]): void {
    waitShown = true;
    showing = added;
    win.clearTimeout(shownTimer);
    shownTimer = win.setTimeout(shown, SHOWN_LIMIT);
  }
  function shown(picture?: { doc: DiagramDoc }): void {
    if (!waitShown) return;
    // A picture drawn before the batch landed does not count.
    if (picture && showing.length > 0) {
      const d = picture.doc;
      const ids = new Set<Id>();
      for (const el of [...d.nodes, ...d.edges, ...(d.groups ?? [])])
        ids.add(el.id);
      if (!showing.every(id => ids.has(id))) return;
    }
    waitShown = false;
    win.clearTimeout(shownTimer);
    shownTimer = 0;
    offLate();
    // One growth glides at a time: the next read waits for a glide that
    // moved boxes to end.
    const glide = session.getGlide();
    if (glide && glide.id !== glideSeen && glide.from.size > 0) {
      glideSeen = glide.id;
      waitShown = true;
      glideTimer = win.setTimeout(() => {
        glideTimer = 0;
        waitShown = false;
        schedule();
      }, session.getFeel().motion.settle);
      return;
    }
    schedule();
  }

  function finish(how: StreamEnded): void {
    if (state.ended || (settling && how === 'complete')) return;
    if (frame) win.cancelAnimationFrame(frame);
    frame = 0;
    offPlacing();
    if (how === 'complete' && fresh && step?.open && !settling) {
      settling = true;
      void settle().finally(() => {
        settling = false;
        close('complete');
      });
      return;
    }
    close(how);
  }

  /** Lays out once more, as a set, the boxes the writing wrote that may
   *  make room, and writes their places into its step. It waits for
   *  nothing a person does: what they hold is pinned, so never in it. */
  async function settle(): Promise<void> {
    const ids = [...mayMakeRoom(store.getState().doc, base, session.held())];
    await session.settle(ids, places => {
      if (state.ended || !step?.open) return false;
      // Anything a person placed or took hold of meanwhile stays.
      const doc = store.getState().doc;
      const still = mayMakeRoom(doc, base, session.held());
      const ops: Op[] = [];
      for (const n of doc.nodes) {
        const p = places[n.id];
        if (!p || !still.has(n.id)) continue;
        const x = Math.round(p.x);
        const y = Math.round(p.y);
        if (x !== n.x || y !== n.y)
          ops.push({ op: 'update', id: n.id, set: { x, y } });
      }
      if (ops.length === 0) return false;
      ours = true;
      let ok = false;
      try {
        ok = applyAll(step, ops);
      } finally {
        ours = false;
      }
      if (ok)
        base = tookPlaces(
          base,
          store.getState().doc,
          ops.map(o => (o as { id: Id }).id)
        );
      return ok;
    });
  }

  function close(how: StreamEnded): void {
    if (state.ended) return;
    if (step?.open) {
      if (how === 'complete') step.end();
      else step.stop();
    }
    // A region that grew from the picture on screen (a mind map) takes its
    // rule's fresh layout once at a complete end, whatever `settle` says;
    // a sequence diagram, a host's kind made from one too, was laid out
    // fresh on every batch.
    const id = region === undefined ? undefined : base.ids.get(region);
    const st = store.getState();
    const rule = st.doc.groups?.find(x => x.id === id)?.layout?.name;
    if (how === 'complete' && rule && !isSequenceRule(rule, st.kinds))
      session.regrow();
    set({
      streaming: false,
      ended: how,
      added: count(store.getState().doc),
      ...(state.status === 'idle'
        ? { status: how === 'complete' ? 'empty' : 'idle' }
        : {}),
    });
    if (!step?.live) dispose();
  }

  /** The box round what the writing wrote, from each picture shown. */
  function bound(picture: { doc: DiagramDoc }): void {
    const g = session.getGeometry();
    if (!g || picture.doc !== store.getState().doc) return;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const b of [...g.nodes, ...g.groups]) {
      if (!base.written.has(b.id)) continue;
      x0 = Math.min(x0, b.x);
      y0 = Math.min(y0, b.y);
      x1 = Math.max(x1, b.x + b.w);
      y1 = Math.max(y1, b.y + b.h);
    }
    if (x1 < x0) return;
    const was = state.bounds;
    if (
      was &&
      was.x === x0 &&
      was.y === y0 &&
      was.w === x1 - x0 &&
      was.h === y1 - y0
    )
      return;
    set({ bounds: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } });
  }
  const offBounds = session.onShown(bound);

  /** Keeps the writing's own region, while nobody moved it, this far
   *  clear of everything beside it, in the canvas's units. */
  const CLEAR = 80;

  /** The way the writing's region slides, away from what it was put
   *  beside, worked out the first time it is seen. */
  let away: { id: Id; x: number; y: number } | undefined;

  /** Moves the writing's region after a growth, while it is open and
   *  nobody has moved it, away from what it was put beside and just far
   *  enough to stand `CLEAR` from every box, frame and region outside it. */
  function clearRegion(picture: { doc: DiagramDoc; geometry: Geometry }): void {
    const id = region === undefined ? undefined : base.ids.get(region);
    const doc = store.getState().doc;
    const g = doc.groups?.find(x => x.id === id);
    const r = picture.geometry.regions?.find(x => x.id === id);
    const place = id === undefined ? undefined : base.written.get(id);
    if (
      !g ||
      !r ||
      !step?.open ||
      picture.doc !== doc ||
      g.x === undefined ||
      g.y === undefined ||
      place?.groups.get('x,y')?.by !== 'editor' ||
      place.groups.get('x,y')?.value !== JSON.stringify([g.x, g.y]) ||
      session.held().has(g.id)
    )
      return;
    const inside = new Set(
      doc.nodes.filter(n => n.group === g.id).map(n => n.id)
    );
    const others = [
      ...picture.geometry.nodes.filter(n => !inside.has(n.id)),
      ...picture.geometry.groups.filter(x => x.id !== g.id),
      ...(picture.geometry.regions ?? []).filter(x => x.id !== g.id),
    ];
    if (others.length === 0) return;
    if (away?.id !== g.id) {
      // The side of everything else the region stands furthest out on.
      let x0 = Infinity;
      let y0 = Infinity;
      let x1 = -Infinity;
      let y1 = -Infinity;
      for (const b of others) {
        x0 = Math.min(x0, b.x);
        y0 = Math.min(y0, b.y);
        x1 = Math.max(x1, b.x + b.w);
        y1 = Math.max(y1, b.y + b.h);
      }
      const sides: [number, number, number][] = [
        [r.x - x1, 1, 0],
        [y0 - (r.y + r.h), 0, -1],
        [x0 - (r.x + r.w), -1, 0],
        [r.y - y1, 0, 1],
      ];
      const [, x, y] = sides.reduce((a, b) => (b[0] > a[0] ? b : a));
      away = { id: g.id, x, y };
    }
    const { x: ax, y: ay } = away;
    let dx = 0;
    let dy = 0;
    // Each push takes the region past one more box that way, so this ends.
    for (let i = 0; i <= others.length; i++) {
      const x0 = r.x + dx;
      const y0 = r.y + dy;
      const o = others.find(
        b =>
          b.x - CLEAR < x0 + r.w &&
          x0 < b.x + b.w + CLEAR &&
          b.y - CLEAR < y0 + r.h &&
          y0 < b.y + b.h + CLEAR
      );
      if (!o) break;
      if (ax > 0) dx += Math.ceil(o.x + o.w + CLEAR - x0);
      else if (ax < 0) dx -= Math.ceil(x0 + r.w - (o.x - CLEAR));
      else if (ay > 0) dy += Math.ceil(o.y + o.h + CLEAR - y0);
      else dy -= Math.ceil(y0 + r.h - (o.y - CLEAR));
    }
    if (dx === 0 && dy === 0) return;
    const ops: Op[] = [
      { op: 'update', id: g.id, set: { x: g.x + dx, y: g.y + dy } },
    ];
    ours = true;
    try {
      if (applyAll(step, ops))
        base = tookPlaces(base, store.getState().doc, [g.id]);
    } finally {
      ours = false;
    }
  }
  const offClear = session.onShown(clearRegion);

  /** While the writing is open, the boxes it wrote that nobody touched
   *  may make room. */
  const offPlacing = session.placing(doc =>
    mayMakeRoom(doc, base, session.held())
  );

  /** What is listened to, kept while a change can still land. */
  const offShown = session.onShown(shown);
  const offOps = store.onOps(event => {
    // Places the editor gave written boxes are its own, not a person's: a
    // layout write, or one a batch of the writing caused, which joins the
    // writing's step and is told as the writing's.
    if (event.source === 'layout' || (event.source === 'stream' && !ours)) {
      const ids: Id[] = [];
      for (const op of event.ops)
        if (op.op === 'update' && base.written.has(op.id)) ids.push(op.id);
      if (ids.length === 0) return;
      // What each element was before, from the write's inverse.
      const before = new Map<Id, unknown>();
      for (const op of event.inverse) {
        const el = op.op === 'replace' ? (op.node ?? op.group) : undefined;
        if (el) before.set(el.id, el);
      }
      base = tookPlaces(base, event.doc, ids, before);
      return;
    }
    if (event.source === 'stream') return;
    if (step && !step.open && !state.ended) {
      // A load, or a trip beneath the writing, ended its step.
      finish('stopped');
      return;
    }
    if (step && !step.live) {
      dispose();
      return;
    }
    // An undo or a redo changed what was written: merge again.
    if (event.source === 'undo' || event.source === 'redo') again();
  });
  const offChange = store.onChange(event => {
    if (event.source === 'load' && !state.ended) finish('stopped');
  });
  /** A change that waited for something a person held lands once none of
   *  it is held: after the press, the gesture or the text field ends. */
  function letGo(): void {
    // Read at the next frame, once the release that told us is over.
    if (waiting.length === 0 || letGoFrame) return;
    letGoFrame = win.requestAnimationFrame(() => {
      letGoFrame = 0;
      const held = session.held();
      if (waiting.length === 0 || waiting.some(id => held.has(id))) return;
      waiting = [];
      again();
    });
  }
  let letGoFrame = 0;
  const offSession = session.subscribe(letGo);
  const offState = store.subscribe(letGo);

  /** Merges again soon with the text already read. After the end, what
   *  lands makes room as growth does while the writing is open, until its
   *  picture is shown. */
  function again(): void {
    if (!arriving || (step && !step.live)) return;
    if (state.ended) {
      win.requestAnimationFrame(() => {
        if (!step?.live) return dispose();
        offLate();
        offLate = session.placing(doc =>
          mayMakeRoom(doc, base, session.held())
        );
        merge();
        if (!waitShown) offLate();
      });
      return;
    }
    schedule();
  }
  /** Stops the room a late landing may make. */
  let offLate = (): void => {};

  let disposed = false;
  function dispose(): void {
    if (disposed) return;
    disposed = true;
    win.clearTimeout(shownTimer);
    win.clearTimeout(glideTimer);
    offBounds();
    offClear();
    offLate();
    if (letGoFrame) win.cancelAnimationFrame(letGoFrame);
    offShown();
    offOps();
    offChange();
    offSession();
    offState();
  }

  return {
    setSource(next) {
      if (state.ended || ending || next.trim() === '') return;
      if (next === text) return;
      text = next;
      unread = true;
      if (state.status === 'idle') set({ status: 'loading' });
      schedule();
    },
    end() {
      if (state.ended || ending) return;
      ending = true;
      if (text === '') {
        finish('complete');
        return;
      }
      unread = true;
      schedule();
    },
    stop() {
      unread = false;
      finish('stopped');
    },
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
