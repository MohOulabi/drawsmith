// The keys on the canvas, and what happens in a text field a gesture
// shows: a key goes first to the running gesture, then to every gesture,
// then to the keymap, whose answer the session performs. A kind reads
// keys through its own bindings: those of the selection's unit, and with
// nothing selected those of the only unit of a host's kind on a plain
// canvas. A kind that binds Tab (a mind map) is left by Escape then Tab,
// as Tab leaves any other canvas, and Tab in the text field of one of
// its things commits the text and then does what Tab does there. A kind
// with the word `keysHelp` says it once when the canvas takes focus, and
// in an empty document of a kind that says what adding does a typed
// character adds the first node with its text started.

import type { Id, Kind } from '@drawsmith/core';
import {
  type DiagramStore,
  type EditingModel,
  modelOf,
  unitsOf,
} from '@drawsmith/core/edit';
import { isEditableTarget, typesCharacter } from '../keys/chord';
import type { Labels } from '../labels';
import type { ConnectedNodes } from './connected';
import type { FieldEvent, FieldReply } from './field';
import type { SessionGesture } from './gestures';
import type { TextGesture } from './gestures/text';
import type { EditorAction, KeyInput, SessionKeymap } from './keymap';
import { regionModel } from './kind-landing';
import { kindInForce } from './own-kinds';

/** What reading keys needs from the session. */
export interface KeyDispatchDeps {
  readonly store: DiagramStore;
  readonly keymap: SessionKeymap;
  /** Every gesture, in the order a press is offered to them. */
  readonly gestures: readonly SessionGesture[];
  readonly text: TextGesture;
  readonly connected: ConnectedNodes;
  destroyed(): boolean;
  /** The gesture of the press running, if any. */
  press(): { readonly gesture: SessionGesture } | null;
  labels(): Labels;
  /** Says `text` in the status region. */
  say(text: string): void;
  /** Performs what a key asked for; true when it did something. */
  perform(action: EditorAction, fromKey: boolean): boolean;
  /** Whether an action is a nudge, a run of which is one undo step. */
  isNudge(action: EditorAction | null): boolean;
  /** Whether an action moves the selection by key. */
  isWalk(type: string): boolean;
  /** Ends a run of nudges. */
  commitNudge(): void;
  /** Builds again at once what is drawn moved by a transform. */
  tidyNow(): void;
  /** The library's own kinds the session edits by. */
  ownKinds(): readonly Kind[];
  /** Adds the first node of an empty document as its kind says, and
   *  gives its id; null when nothing was added. */
  addFirst(): Id | null;
}

/** The session's key listeners. */
export interface KeyDispatch {
  onKeyDown(e: KeyboardEvent): void;
  onKeyUp(e: KeyboardEvent): void;
  onBlur(): void;
  onFocus(): void;
  /** A key as the keymap reads it in this diagram. */
  keyIn(e: KeyboardEvent): KeyboardEvent | KeyInput;
  /** Something happened in the text field a gesture shows: offered to
   *  each gesture, the first that shows a field answering. */
  field(event: FieldEvent): FieldReply;
}

/** Makes the key listeners of one session. */
export function createKeyDispatch(deps: KeyDispatchDeps): KeyDispatch {
  const { store } = deps;

  /** Offers a key to the running gesture, then to every gesture. */
  function offerKey(e: KeyboardEvent, down: boolean): boolean {
    const running = deps.press()?.gesture;
    if (running?.key?.(e, down)) return true;
    return deps.gestures.some(g => g !== running && g.key?.(e, down));
  }

  /** In a diagram with its own model of editing (a kind's), a key as the
   *  keymap reads it there, so that model's own bindings apply, and while
   *  a row of a table or a class box is selected, with `row` set so the
   *  bindings for rows apply first; elsewhere the event itself. */
  function keyIn(e: KeyboardEvent): KeyboardEvent | KeyInput {
    const model = selectionModel();
    const row = store.getState().row !== null;
    if (model === null && !row) return e;
    // A plain record: a keyboard event's fields cannot be set over.
    return {
      key: e.key,
      code: e.code,
      shiftKey: e.shiftKey,
      altKey: e.altKey,
      ctrlKey: e.ctrlKey,
      metaKey: e.metaKey,
      repeat: e.repeat,
      target: e.target,
      ...(model === null ? {} : { kind: model }),
      ...(row ? { row } : {}),
    } as KeyInput;
  }

  /** The model of editing whose keys apply to the selection: the one of
   *  the region it all lies in, or the canvas's with nothing selected. On
   *  a plain canvas with nothing selected it is that of the only unit of
   *  a host's kind the document holds, so the kind's keys reach it as its
   *  commands do. */
  function selectionModel(): EditingModel | null {
    const st = store.getState();
    const model = modelOf(st.doc, st.selection, st);
    if (model !== null || st.selection.length > 0) return model;
    const units = unitsOf(st.doc, st.kinds);
    return units.length === 1 && units[0]
      ? (units[0].kind.name as EditingModel)
      : null;
  }

  /** Whether the kind whose keys apply binds this key for itself alone,
   *  as a mind map binds Tab. */
  function kindBinds(e: KeyboardEvent): boolean {
    const model = selectionModel();
    return model !== null && bindsFor(keyIn(e) as KeyInput, model);
  }

  /** Whether the keymap binds `key` for the kind `model` alone. A keymap
   *  that cannot say is taken to, for a kind the editor holds. */
  function bindsFor(key: KeyInput, model: EditingModel): boolean {
    if (deps.keymap.find)
      return (
        (deps.keymap.find(key) as { kind?: string } | undefined)?.kind === model
      );
    const st = store.getState();
    return kindInForce(model, st.kinds, deps.ownKinds()) !== undefined;
  }

  /** The kind whose way with the keys is said when the canvas takes
   *  focus: the one the selection is edited by, and with nothing selected
   *  the document's own, else the first a region of it is edited by,
   *  among those with the word `keysHelp` not yet said. */
  function helpDue(): { name: string; help: string } | undefined {
    const st = store.getState();
    const models: (string | null | undefined)[] = [selectionModel()];
    if (st.selection.length === 0)
      for (const g of st.doc.groups ?? [])
        if (g.layout) models.push(regionModel(st.doc, g.id, g.layout.name));
    for (const model of models) {
      const kind = kindInForce(model, st.kinds, deps.ownKinds())?.kind;
      if (!kind || helped.has(kind.name)) continue;
      const help =
        deps.labels().kinds[kind.name]?.words?.keysHelp ?? kind.words?.keysHelp;
      if (help) return { name: kind.name, help };
    }
    return undefined;
  }

  /** The selection the last key down left, when that key was Escape: in a
   *  kind that binds Tab, Tab then leaves the canvas as it does
   *  elsewhere, while nothing has been selected since. */
  let escaped: readonly unknown[] | null = null;
  /** The kinds that have said how their keys go since the session
   *  began. */
  const helped = new Set<string>();

  function onFocus(): void {
    if (deps.destroyed()) return;
    const due = helpDue();
    if (!due) return;
    helped.add(due.name);
    deps.say(due.help);
  }

  /** In an empty document of a kind that says what adding does, a typed
   *  character adds the first node with its text started, as typing on a
   *  selected node edits it. */
  function startEmpty(e: KeyboardEvent): boolean {
    const st = store.getState();
    if (st.doc.nodes.length > 0 || deps.press() || !deps.text.types())
      return false;
    if (!typesCharacter(e) || isEditableTarget(e.target)) return false;
    const id = deps.addFirst();
    if (id === null) return false;
    deps.connected.name(id, e.key);
    return true;
  }

  function onKeyDown(e: KeyboardEvent): void {
    if (e.defaultPrevented || deps.destroyed()) return;
    keyDown(e);
    if (e.key === 'Escape') escaped = store.getState().selection;
  }

  function keyDown(e: KeyboardEvent): void {
    if (e.defaultPrevented || deps.destroyed()) return;
    const wasEscaped =
      escaped !== null && escaped === store.getState().selection;
    escaped = null;
    if (
      e.key === 'Tab' &&
      wasEscaped &&
      !e.altKey &&
      !e.ctrlKey &&
      !e.metaKey &&
      kindBinds(e)
    )
      return;
    if (startEmpty(e)) {
      e.preventDefault();
      return;
    }
    const action = deps.keymap(keyIn(e));
    const nudging = deps.isNudge(action);
    // A key may open a text field over what was just moved; arrows only
    // move it again.
    if (!nudging) deps.tidyNow();
    if (offerKey(e, true)) return;
    if (action) {
      // A chord bound to a command is the editor's even when the command
      // has nothing to do now, except a nudge, which falls through when it
      // moves nothing, so an arrow with nothing selected pans; the session's
      // own actions fall through too, but for undo and redo, which are the
      // editor's whatever the history holds. A walk is the editor's always,
      // so Alt with an arrow never goes back a page.
      if (
        deps.perform(action, true) ||
        (action.type === 'command' && !nudging) ||
        action.type === 'undo' ||
        action.type === 'redo' ||
        deps.isWalk(action.type)
      )
        e.preventDefault();
    } else if (
      e.repeat &&
      !isEditableTarget(e.target) &&
      deps.keymap.find?.(keyIn(e))
    )
      e.preventDefault();
  }

  function onKeyUp(e: KeyboardEvent): void {
    if (deps.destroyed()) return;
    offerKey(e, false);
  }

  function onBlur(): void {
    for (const g of deps.gestures) g.blur?.();
    deps.commitNudge();
  }

  function field(event: FieldEvent): FieldReply {
    if (deps.destroyed()) return 'pass';
    // Tab in a cell of a row goes to the next cell, never the kind's way.
    const inCell = deps.text.inCell();
    for (const g of deps.gestures) {
      const reply = g.field?.(event);
      if (!reply) continue;
      // In a kind that binds Tab for itself, Tab commits the text and
      // then does what Tab does there: in a mind map it adds a child,
      // with its text open.
      const model = selectionModel();
      if (
        reply === 'handled' &&
        !inCell &&
        event.type === 'key' &&
        event.key === 'Tab' &&
        !event.shift &&
        !event.alt &&
        !event.mod &&
        !event.composing &&
        model !== null
      ) {
        const tab = {
          key: 'Tab',
          shiftKey: false,
          altKey: false,
          ctrlKey: false,
          metaKey: false,
          kind: model,
        };
        const action = bindsFor(tab, model) ? deps.keymap(tab) : null;
        if (action) deps.perform(action, true);
      }
      return reply;
    }
    return 'pass';
  }

  return { onKeyDown, onKeyUp, onBlur, onFocus, keyIn, field };
}
