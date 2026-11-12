/* The store: one document, its selection and its history, with no framework
   and no side effects. Every change to the document is a batch of ops
   through `applyOps`; the store keeps what it returns and tells its
   listeners. */

import type { CoerceNote } from '../coerce/notes';
import {
  ancestors,
  contextFor,
  lookup,
  SEQUENTIAL_IDS,
  unitOf,
} from '../commands/model';
import type { Command, IdFactory } from '../commands/types';
import type { DiagramDoc, Id } from '../model/types';
import { applyOps } from '../ops/apply';
import type { CreatedId, OpIssue } from '../ops/result';
import type { Op } from '../ops/types';
import type { Open, Packed } from './history';
import { absorb, pack, unpack } from './history';

/** Where a batch of ops came from. `cancel` is a gesture or transaction
 *  being taken back. */
export type OpSource = 'user' | 'host' | 'undo' | 'redo' | 'cancel';

/** What the store holds. A new object whenever anything in it changes, so a
 *  view can compare by identity; elements no change touched stay the same
 *  objects from one document to the next. */
export interface DiagramState {
  /** The document. Never changed in place. */
  readonly doc: DiagramDoc;
  /** Changes with every change to the document (each batch, undo, redo,
   *  load) and never repeats, so async work can tell whether the document
   *  moved on while it ran. */
  readonly version: number;
  /** The selected ids: nodes, edges and groups, in the order selected. */
  readonly selection: readonly Id[];
  /** The group the user has entered, whose members are selected one by one;
   *  null when none is. */
  readonly entered: Id | null;
  /** True when there is a step to undo. */
  readonly canUndo: boolean;
  /** True when there is a step to redo. */
  readonly canRedo: boolean;
  /** True while a gesture is open. */
  readonly gesture: boolean;
}

/** One applied batch. Applying every event's `ops` in order to a copy of
 *  the document keeps the copy equal to the store's, byte for byte. */
export interface OpsEvent {
  /** The ops, as applied. */
  readonly ops: readonly Op[];
  /** Ops that undo them. */
  readonly inverse: readonly Op[];
  /** Where they came from. */
  readonly source: OpSource;
  /** The version they produced. */
  readonly version: number;
  /** The document they produced. */
  readonly doc: DiagramDoc;
  /** True for a frame of an open gesture: more may follow, or a `cancel`.
   *  A listener that only wants finished changes waits for an event that is
   *  not transient, or for `gesture` to turn false in the state. */
  readonly transient: boolean;
}

/** The document changed. */
export interface ChangeEvent {
  /** The new document. */
  readonly doc: DiagramDoc;
  /** The document before. */
  readonly previous: DiagramDoc;
  /** The new version. */
  readonly version: number;
  /** What changed it: a batch from one of the sources, or a load. */
  readonly source: OpSource | 'load';
}

/** The selection changed. */
export interface SelectionEvent {
  /** The new selection. */
  readonly selection: readonly Id[];
  /** The selection before. */
  readonly previous: readonly Id[];
  /** The entered group. */
  readonly entered: Id | null;
}

/** How a batch is applied. */
export interface ApplyOptions {
  /** Who made the change. Absent: `host` for `apply`, `user` for `run` and
   *  for a gesture's frames. */
  source?: 'user' | 'host';
  /** Apply only if the document is still at this version; otherwise the
   *  batch is dropped with reason `stale`. For work computed against an
   *  earlier document, such as layout in a worker. */
  ifVersion?: number;
  /** The selection afterwards. Absent: unchanged. Either way, ids the batch
   *  removed leave it. */
  select?: readonly Id[];
  /**
   * This batch finishes the action that produced the current version: it
   * joins that undo step instead of making its own (a re-layout after a
   * direction change undoes with it). After a load, it becomes part of the
   * load. Otherwise it is a step of its own. Use with `ifVersion`, so it
   * can only join the action it was computed for.
   */
  merge?: boolean;
}

/** How a command is run. */
export interface RunOptions extends ApplyOptions {
  /** Let commands that stand for direct manipulation change locked
   *  elements too. */
  ignoreLocked?: boolean;
}

/** What applying a batch did. */
export type ApplyOutcome =
  | {
      readonly ok: true;
      /** False when there was nothing to apply. */
      readonly changed: boolean;
      /** The version afterwards. */
      readonly version: number;
      /** The elements the batch created, with their ids. */
      readonly created: readonly CreatedId[];
      /** What was repaired in the ops' content. */
      readonly notes: readonly CoerceNote[];
    }
  | {
      readonly ok: false;
      /** `applyOps` refused the batch; nothing changed. */
      readonly reason: 'refused';
      readonly issue: OpIssue;
      readonly notes: readonly CoerceNote[];
    }
  | {
      readonly ok: false;
      /** The document is no longer at `ifVersion`; nothing changed. */
      readonly reason: 'stale';
      /** The current version. */
      readonly version: number;
    }
  | {
      readonly ok: false;
      /** The gesture has ended; nothing changed. */
      readonly reason: 'closed';
    };

/**
 * A gesture: one user action made of many frames, such as a drag or typing
 * in a label. Each frame is a batch applied at once, against the document as
 * the last frame left it, so the view follows; the whole gesture is one undo
 * step when it is committed, and nothing when it is cancelled. Batches the
 * host applies to the store while a gesture is open join it, so they undo,
 * and cancel, with it. Starting another gesture, undo, redo or a load
 * commits an open gesture first, so one that is never ended does no harm.
 */
export interface Gesture {
  /** True until the gesture is committed or cancelled. */
  readonly open: boolean;
  /** Applies one frame: ops against the current document. */
  apply(ops: readonly Op[], options?: ApplyOptions): ApplyOutcome;
  /** Runs a command as one frame. */
  run<A>(command: Command<A>, args: A, options?: RunOptions): ApplyOutcome;
  /** Ends the gesture as one undo step (none if it changed nothing).
   *  False when it had already ended. */
  commit(): boolean;
  /** Ends the gesture and takes back every frame. False when it had already
   *  ended. */
  cancel(): boolean;
}

/** Options of `createDiagramStore`. */
export interface StoreOptions {
  /** The first document; it must be valid, as `coerceDoc` returns. Absent:
   *  an empty document. */
  doc?: DiagramDoc;
  /** Most undo steps kept; older ones are forgotten. Absent: 100. */
  historyLimit?: number;
  /** Where commands get ids for new elements. Absent: `n1`, `e1`, `g1` and
   *  on, the first free. */
  ids?: IdFactory;
}

/** The store. See `createDiagramStore`. */
export interface DiagramStore {
  /** The current state. */
  getState(): DiagramState;
  /** Calls `listener` after every change, once per change. Returns a
   *  function that stops it. Fits `useSyncExternalStore`. */
  subscribe(listener: () => void): () => void;
  /** Calls `listener` with every batch applied, whatever its source. */
  onOps(listener: (event: OpsEvent) => void): () => void;
  /** Calls `listener` whenever the document changes, by ops or a load. */
  onChange(listener: (event: ChangeEvent) => void): () => void;
  /** Calls `listener` whenever the selection or the entered group
   *  changes. */
  onSelectionChange(listener: (event: SelectionEvent) => void): () => void;
  /** Applies ops as one batch, and one undo step. A refused batch changes
   *  nothing and says why. */
  apply(ops: readonly Op[], options?: ApplyOptions): ApplyOutcome;
  /** Runs a command on the current state and applies its batch. */
  run<A>(command: Command<A>, args: A, options?: RunOptions): ApplyOutcome;
  /** Replaces the document with a valid one. A history boundary: both
   *  stacks are emptied, the selection is cleared. False when `ifVersion`
   *  is given and stale. */
  load(doc: DiagramDoc, options?: { ifVersion?: number }): boolean;
  /** Undoes the last step and restores the selection before it. */
  undo(): boolean;
  /** Redoes the last undone step and restores the selection after it. */
  redo(): boolean;
  /**
   * Runs `fn` so that every batch it applies is one undo step, and its
   * events are delivered when it returns. Transactions nest. If `fn`
   * throws, everything it applied is taken back and the error goes on.
   */
  transact<T>(fn: () => T): T;
  /** Opens a gesture. One that is still open is committed first. */
  gesture(): Gesture;
  /** Selects exactly `ids` (unknown ids are left out) and leaves any
   *  entered group, unless `entered` says which group is entered. */
  select(ids: readonly Id[], options?: { entered?: Id | null }): void;
  /** Selects what a click on `id` selects (see `unitOf`): the outermost
   *  group round it short of a drawn frame, or within the entered group the
   *  child holding it. With `toggle`, adds that to the selection or takes
   *  it out. */
  selectUnit(id: Id, options?: { toggle?: boolean }): void;
  /** Enters one level deeper towards `id` (a double click): the group a
   *  click on `id` selects becomes the entered group, and the child of it
   *  that holds `id` is selected. Frames are never entered: their members
   *  are selected by a click. */
  enter(id: Id): void;
  /** Selects every top-level node and group and every edge. */
  selectAll(): void;
  /** Empties the selection and leaves the entered group. */
  clearSelection(): void;
}

interface Step {
  ops: Packed;
  before: readonly Id[];
  after: readonly Id[];
  /** The version the step's action left the document at. */
  version: number;
}

const HISTORIES = new WeakMap<DiagramStore, () => readonly unknown[]>();

/** What a store's history holds (its undo and redo steps), for measuring
 *  it. Not part of the public entry. */
export function historyOf(store: DiagramStore): readonly unknown[] {
  return HISTORIES.get(store)?.() ?? [];
}

interface Notice {
  ops?: OpsEvent;
  change?: ChangeEvent;
  selection?: SelectionEvent;
}

type Listener<E> = (event: E) => void;

const EMPTY_DOC: DiagramDoc = { version: 1, nodes: [], edges: [] };

function same(a: readonly Id[], b: readonly Id[]): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i]);
}

function unique(ids: readonly Id[], doc: DiagramDoc): Id[] {
  const out: Id[] = [];
  for (const id of ids) if (!out.includes(id) && lookup(doc, id)) out.push(id);
  return out;
}

/**
 * Creates a store for one document.
 *
 * Events: each change to the state is delivered as one notice, in the order
 * the changes happened: first `onOps` (when ops were applied), then
 * `onChange` (when the document changed), then `onSelectionChange` (when the
 * selection changed), then `subscribe`. Each event carries the state it
 * describes; `getState()` is always the latest. A listener may change the
 * store, run commands or undo: the change happens at once, and its events
 * are delivered after the current ones, so every listener sees every change
 * in order. Inside a transaction, events wait until it ends. A listener that
 * throws does not stop the others; the first error is thrown again after
 * all were called.
 */
export function createDiagramStore(options: StoreOptions = {}): DiagramStore {
  const limit = Math.max(0, options.historyLimit ?? 100);
  const ids = options.ids ?? SEQUENTIAL_IDS;
  let counter = 0;
  let state: DiagramState = {
    doc: options.doc ?? EMPTY_DOC,
    version: 0,
    selection: [],
    entered: null,
    canUndo: false,
    canRedo: false,
    gesture: false,
  };
  let undoStack: Step[] = [];
  let redoStack: Step[] = [];
  let loadVersion = 0;
  let open: Open | null = null;
  let openBefore: readonly Id[] = [];
  let gesture: object | null = null;
  let gestureRedo: Step[] = [];
  let depth = 0;
  const queue: Notice[] = [];
  let flushing = false;
  const listeners = {
    all: [] as (() => void)[],
    ops: [] as Listener<OpsEvent>[],
    change: [] as Listener<ChangeEvent>[],
    selection: [] as Listener<SelectionEvent>[],
  };

  function listen<L>(list: L[], listener: L): () => void {
    list.push(listener);
    return () => {
      const at = list.indexOf(listener);
      if (at >= 0) list.splice(at, 1);
    };
  }

  function flush(): void {
    if (flushing || depth > 0) return;
    flushing = true;
    let failure: { error: unknown } | undefined;
    const call = <E>(list: Listener<E>[], event: E) => {
      for (const listener of list.slice())
        try {
          listener(event);
        } catch (error) {
          failure ??= { error };
        }
    };
    try {
      for (let notice = queue.shift(); notice; notice = queue.shift()) {
        if (notice.ops) call(listeners.ops, notice.ops);
        if (notice.change) call(listeners.change, notice.change);
        if (notice.selection) call(listeners.selection, notice.selection);
        call(listeners.all, undefined);
      }
    } finally {
      flushing = false;
    }
    if (failure) throw failure.error;
  }

  /** Runs a public operation, then delivers its events. */
  function act<T>(fn: () => T): T {
    try {
      return fn();
    } finally {
      flush();
    }
  }

  /** Sets the next state and queues its notice. */
  function commit(
    next: Partial<DiagramState>,
    notice: Notice = {},
    source?: OpSource | 'load'
  ): void {
    const prev = state;
    const doc = next.doc ?? prev.doc;
    let selection = next.selection ?? prev.selection;
    let entered = next.entered === undefined ? prev.entered : next.entered;
    if (doc !== prev.doc) {
      // Removed elements leave the selection; a removed group is left.
      if (selection.some(id => !lookup(doc, id)))
        selection = selection.filter(id => lookup(doc, id));
      if (entered !== null && lookup(doc, entered)?.kind !== 'group')
        entered = null;
    }
    if (same(selection, prev.selection)) selection = prev.selection;
    state = {
      doc,
      version: next.version ?? prev.version,
      selection,
      entered,
      canUndo: undoStack.length > 0,
      canRedo: redoStack.length > 0,
      gesture: gesture !== null,
    };
    if (doc !== prev.doc && source)
      notice.change = {
        doc,
        previous: prev.doc,
        version: state.version,
        source,
      };
    if (selection !== prev.selection || entered !== prev.entered)
      notice.selection = { selection, previous: prev.selection, entered };
    const quiet =
      !notice.ops &&
      !notice.change &&
      !notice.selection &&
      state.version === prev.version &&
      state.canUndo === prev.canUndo &&
      state.canRedo === prev.canRedo &&
      state.gesture === prev.gesture;
    if (quiet) state = prev;
    else queue.push(notice);
  }

  function push(stack: Step[], step: Step): void {
    stack.push(step);
    if (stack.length > limit) stack.splice(0, stack.length - limit);
  }

  /** Closes the open action into one undo step. */
  function close(): void {
    const o = open;
    open = null;
    if (o && o.ops.length > 0)
      push(undoStack, {
        ops: pack(o.ops, state.doc, undoStack.at(-1)?.ops),
        before: openBefore,
        after: state.selection,
        version: state.version,
      });
  }

  function apply(
    ops: readonly Op[],
    source: OpSource,
    opts: ApplyOptions
  ): ApplyOutcome {
    if (opts.ifVersion !== undefined && opts.ifVersion !== state.version)
      return { ok: false, reason: 'stale', version: state.version };
    if (ops.length === 0)
      return {
        ok: true,
        changed: false,
        version: state.version,
        created: [],
        notes: [],
      };
    const before = state.doc;
    const r = applyOps(before, ops);
    if (!r.ok)
      return { ok: false, reason: 'refused', issue: r.issue, notes: r.notes };
    const version = ++counter;
    const selection = opts.select ? unique(opts.select, r.doc) : undefined;
    if (open) absorb(open, r.inverse, r.doc);
    else {
      const top = undoStack[undoStack.length - 1];
      if (opts.merge && top && top.version === state.version) {
        const joined = r.inverse.concat(unpack(top.ops, before));
        undoStack[undoStack.length - 1] = {
          ops: pack(joined, r.doc, undoStack.at(-2)?.ops),
          before: top.before,
          after: selection ?? state.selection,
          version,
        };
      } else if (opts.merge && loadVersion === state.version)
        loadVersion = version;
      else
        push(undoStack, {
          ops: pack(r.inverse, r.doc, undoStack.at(-1)?.ops),
          before: state.selection,
          after: selection ?? state.selection,
          version,
        });
    }
    if (source !== 'cancel') redoStack = [];
    const event: OpsEvent = {
      ops,
      inverse: r.inverse,
      source,
      version,
      doc: r.doc,
      transient: gesture !== null,
    };
    commit({ doc: r.doc, version, selection }, { ops: event }, source);
    return {
      ok: true,
      changed: true,
      version,
      created: r.created,
      notes: r.notes,
    };
  }

  function run<A>(
    command: Command<A>,
    args: A,
    opts: RunOptions,
    source: OpSource
  ): ApplyOutcome {
    if (opts.ifVersion !== undefined && opts.ifVersion !== state.version)
      return { ok: false, reason: 'stale', version: state.version };
    const ctx = contextFor(state.doc, {
      selection: state.selection,
      entered: state.entered,
      newId: ids(state.doc),
      ignoreLocked: opts.ignoreLocked ?? false,
    });
    const result = command(ctx, args);
    const select = opts.select ?? result.select;
    return apply(result.ops, source, select ? { ...opts, select } : opts);
  }

  /** Applies a stored step and moves it to the other stack. */
  function travel(from: Step[], to: Step[], source: 'undo' | 'redo'): boolean {
    if (depth > 0) throw new Error(`Cannot ${source} inside a transaction.`);
    endGesture();
    const step = from.pop();
    if (!step) return false;
    const ops = unpack(step.ops, state.doc);
    const r = applyOps(state.doc, ops);
    if (!r.ok) {
      // Only possible if the document was changed outside the store's ops.
      undoStack = [];
      redoStack = [];
      commit({});
      return false;
    }
    const version = ++counter;
    push(to, {
      ...step,
      ops: pack(r.inverse, r.doc, to.at(-1)?.ops),
      version,
    });
    const event: OpsEvent = {
      ops,
      inverse: r.inverse,
      source,
      version,
      doc: r.doc,
      transient: false,
    };
    const selection = source === 'undo' ? step.before : step.after;
    commit({ doc: r.doc, version, selection }, { ops: event }, source);
    return true;
  }

  /** Commits an open gesture; the next action has begun. */
  function endGesture(): void {
    if (!gesture) return;
    gesture = null;
    close();
    commit({});
  }

  function setSelection(selection: readonly Id[], entered: Id | null): void {
    const next = unique(selection, state.doc);
    const keep =
      entered !== null && lookup(state.doc, entered)?.kind === 'group';
    if (
      same(next, state.selection) &&
      (keep ? entered : null) === state.entered
    )
      return;
    commit({ selection: next, entered: keep ? entered : null });
  }

  const store: DiagramStore = {
    getState: () => state,
    subscribe: listener => listen(listeners.all, listener),
    onOps: listener => listen(listeners.ops, listener),
    onChange: listener => listen(listeners.change, listener),
    onSelectionChange: listener => listen(listeners.selection, listener),

    apply: (ops, opts = {}) =>
      act(() => apply(ops, opts.source ?? 'host', opts)),

    run: (command, args, opts = {}) =>
      act(() => run(command, args, opts, opts.source ?? 'user')),

    load: (doc, opts = {}) =>
      act(() => {
        if (depth > 0) throw new Error('Cannot load inside a transaction.');
        if (opts.ifVersion !== undefined && opts.ifVersion !== state.version)
          return false;
        gesture = null;
        open = null;
        undoStack = [];
        redoStack = [];
        loadVersion = ++counter;
        commit(
          { doc, version: loadVersion, selection: [], entered: null },
          {},
          'load'
        );
        return true;
      }),

    undo: () => act(() => travel(undoStack, redoStack, 'undo')),
    redo: () => act(() => travel(redoStack, undoStack, 'redo')),

    transact: fn =>
      act(() => {
        const saved = {
          state,
          undo: undoStack.slice(),
          redo: redoStack,
          open: open && { ...open, ids: new Set(open.ids) },
          queued: queue.length,
          loadVersion,
        };
        const owns = open === null;
        if (owns) {
          open = { ops: [], plain: true, ids: new Set() };
          openBefore = state.selection;
        }
        depth++;
        try {
          const value = fn();
          depth--;
          if (owns && !gesture) close();
          commit({});
          return value;
        } catch (error) {
          depth--;
          // Nothing the transaction did was delivered yet: put the state
          // back as it was, under a new version.
          queue.length = saved.queued;
          undoStack = saved.undo;
          redoStack = saved.redo;
          open = saved.open;
          loadVersion = saved.loadVersion;
          state = saved.state;
          commit({ version: ++counter });
          throw error;
        }
      }),

    gesture: () =>
      act(() => {
        if (depth > 0)
          throw new Error('Cannot open a gesture inside a transaction.');
        endGesture();
        const token = {};
        gesture = token;
        gestureRedo = redoStack;
        open = { ops: [], plain: true, ids: new Set() };
        openBefore = state.selection;
        commit({});
        const live = () => gesture === token;
        const handle: Gesture = {
          get open() {
            return live();
          },
          apply: (ops, opts = {}) =>
            live()
              ? store.apply(ops, { source: 'user', ...opts })
              : { ok: false, reason: 'closed' },
          run: (command, args, opts = {}) =>
            live()
              ? store.run(command, args, opts)
              : { ok: false, reason: 'closed' },
          commit: () =>
            act(() => {
              if (!live()) return false;
              endGesture();
              return true;
            }),
          cancel: () =>
            act(() => {
              if (!live()) return false;
              const o = open as Open;
              gesture = null;
              open = null;
              if (o.ops.length === 0) {
                commit({});
                return true;
              }
              const r = applyOps(state.doc, o.ops);
              if (!r.ok) {
                // Cannot happen for an inverse; keep the frames as a step.
                open = o;
                close();
                commit({});
                return true;
              }
              redoStack = gestureRedo;
              const version = ++counter;
              const event: OpsEvent = {
                ops: o.ops,
                inverse: r.inverse,
                source: 'cancel',
                version,
                doc: r.doc,
                transient: false,
              };
              commit(
                { doc: r.doc, version, selection: openBefore },
                { ops: event },
                'cancel'
              );
              return true;
            }),
        };
        return handle;
      }),

    select: (ids, opts = {}) =>
      act(() => setSelection(ids, opts.entered ?? null)),

    selectUnit: (id, opts = {}) =>
      act(() => {
        const { doc, entered, selection } = state;
        if (!lookup(doc, id)) return;
        const unit = unitOf(doc, id, entered);
        if (opts.toggle)
          setSelection(
            selection.includes(unit)
              ? selection.filter(s => s !== unit)
              : [...selection, unit],
            entered
          );
        else {
          // A click outside the entered group leaves it.
          const inside =
            entered !== null && ancestors(doc, id).includes(entered);
          setSelection([unit], inside ? entered : null);
        }
      }),

    enter: id =>
      act(() => {
        const { doc, entered } = state;
        if (!lookup(doc, id)) return;
        // The group a click selects is the one to go into; a click that
        // selects the element itself leaves nothing to enter.
        const unit = unitOf(doc, id, entered);
        if (unit !== id) setSelection([unitOf(doc, id, unit)], unit);
        else {
          const inside =
            entered !== null && ancestors(doc, id).includes(entered);
          setSelection([id], inside ? entered : null);
        }
      }),

    selectAll: () =>
      act(() => {
        const { doc } = state;
        setSelection(
          [
            ...(doc.groups ?? []).filter(g => g.parent === undefined),
            ...doc.nodes.filter(n => n.group === undefined),
            ...doc.edges,
          ].map(el => el.id),
          null
        );
      }),

    clearSelection: () => act(() => setSelection([], null)),
  };
  HISTORIES.set(store, () => [undoStack, redoStack]);
  return store;
}
