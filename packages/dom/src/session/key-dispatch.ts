// The keys on the canvas, and what happens in a text field a gesture
// shows: a key goes first to the running gesture, then to every gesture,
// then to the keymap, whose answer the session performs. A mind map reads
// keys through its own bindings, and says once how its keys go; Escape
// then Tab leaves it as Tab leaves any other canvas, and Tab in a topic's
// field commits it and adds a child.

import {
  addChild,
  type DiagramStore,
  type EditingModel,
  modelOf,
} from '@drawsmith/core/edit';
import { isEditableTarget, typesCharacter } from '../keys/chord';
import type { Labels } from '../labels';
import type { ConnectedNodes } from './connected';
import type { FieldEvent, FieldReply } from './field';
import type { SessionGesture } from './gestures';
import type { TextGesture } from './gestures/text';
import type { EditorAction, KeyInput, SessionKeymap } from './keymap';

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

  /** In a diagram with its own model of editing (a mind map), a key as the
   *  keymap reads it there, so that model's own bindings apply; elsewhere
   *  the event itself. */
  function keyIn(e: KeyboardEvent): KeyboardEvent | KeyInput {
    const st = store.getState();
    const model = modelOf(st.doc, st.selection, st);
    if (model === null) return e;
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
      diagram: model,
    } as KeyInput;
  }

  /** The model of editing whose keys apply to the selection: the one of
   *  the region it all lies in, or the canvas's with nothing selected. */
  function selectionModel(): EditingModel | null {
    const st = store.getState();
    return modelOf(st.doc, st.selection, st);
  }

  /** Whether a mind map's keys apply here: to the selection, or with
   *  nothing selected, to a mind map the document holds. */
  function holdsMindMap(): boolean {
    const st = store.getState();
    if (st.selection.length > 0) return selectionModel() === 'mindmap';
    if (selectionModel() === 'mindmap') return true;
    return (st.doc.groups ?? []).some(g => g.layout?.name === 'radial');
  }

  /** The selection the last key down left, when that key was Escape: in a
   *  mind map, whose Tab adds a child, Tab then leaves the canvas as it
   *  does elsewhere, while nothing has been selected since. */
  let escaped: readonly unknown[] | null = null;
  /** Whether a mind map has said how its keys go since the session
   *  began. */
  let saidMindMap = false;

  function onFocus(): void {
    if (deps.destroyed() || saidMindMap || !holdsMindMap()) return;
    saidMindMap = true;
    deps.say(deps.labels().mindMapKeys);
  }

  /** In a mind map with no topics, a typed character adds the first one
   *  with its text started, as typing on a selected node edits it. */
  function startEmptyMap(e: KeyboardEvent): boolean {
    const st = store.getState();
    if (st.doc.nodes.length > 0 || deps.press() || !deps.text.types())
      return false;
    if (!typesCharacter(e) || isEditableTarget(e.target)) return false;
    const out = store.run(addChild, {}, { command: 'addChild' });
    const id = store.getState().selection[0];
    if (!out.ok || !out.changed || id === undefined) return false;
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
      selectionModel() === 'mindmap'
    )
      return;
    if (startEmptyMap(e)) {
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
    for (const g of deps.gestures) {
      const reply = g.field?.(event);
      if (!reply) continue;
      // In a mind map Tab commits the text and then does what Tab does
      // there: adds a child, with its text open.
      if (
        reply === 'handled' &&
        event.type === 'key' &&
        event.key === 'Tab' &&
        !event.shift &&
        !event.alt &&
        !event.mod &&
        !event.composing &&
        selectionModel() === 'mindmap'
      ) {
        const action = deps.keymap({
          key: 'Tab',
          shiftKey: false,
          altKey: false,
          ctrlKey: false,
          metaKey: false,
          diagram: 'mindmap',
        });
        if (action) deps.perform(action, true);
      }
      return reply;
    }
    return 'pass';
  }

  return { onKeyDown, onKeyUp, onBlur, onFocus, keyIn, field };
}
