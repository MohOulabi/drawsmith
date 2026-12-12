/* The editing session of the canvas under an `EditorRoot`, for controls that sit
   beside the canvas rather than in it: the tool, adding nodes, the
   context menu, and the editor's words. With two canvases under one
   `EditorRoot`, the one that last had focus is the one these see. */

import type { Id } from '@drawsmith/core';
import { policyAllows } from '@drawsmith/core/edit';
import {
  ariaKeys,
  type BeginAction,
  type BeginItems,
  CONNECT_MANY_TOOL,
  CONNECT_TOOL,
  type ConnectionRefusal,
  type ContextMenuRequest,
  DEFAULT_LABELS,
  type DoubleClickRequest,
  type EditorSession,
  formatKeys,
  type Labels,
  type LiveCommand,
  type NewNodeRequest,
  type NodeSpec,
  PAN_TOOL,
  type PlaceOptions,
  type PointerKind,
  TEXT_TOOL,
  type ToolName,
  toolActionName,
} from '@drawsmith/dom/edit';
import { type MarkStore, useMarkOf } from '@drawsmith/react';
import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
} from 'react';
import {
  RootContext,
  type Shortcut,
  useRootContext,
  useStoreSelector,
} from './context';

const NOTHING = (): (() => void) => () => {};

/**
 * The editing session of the canvas under this `EditorRoot`, or null before
 * one is in the page. With two canvases under one `EditorRoot`, it is the one
 * that last had focus (the first to start, until one has).
 */
export function useEditorSession(): EditorSession | null {
  return useSessionOf('useEditorSession');
}

/** `useEditorSession` for another hook that needs the session, so the
 *  error outside an `EditorRoot` names the hook the host called. */
export function useSessionOf(hook: string): EditorSession | null {
  const { editors } = useRootContext(hook);
  return useSyncExternalStore(editors.subscribe, editors.get, () => null);
}

/** Reads `get(editor)` again whenever the session says something
 *  changed; the component re-renders only when the value does. */
export function useEditorValue<T>(
  editor: EditorSession | null,
  get: (editor: EditorSession) => T,
  none: T
): T {
  const subscribe = editor?.subscribe ?? NOTHING;
  return useSyncExternalStore(
    subscribe,
    () => (editor ? get(editor) : none),
    () => none
  );
}

/** A tool, as a toolbar lists it. */
export interface ToolInfo {
  readonly name: string;
  /** Its name in the editor's words. */
  readonly label: string;
  /** The key that chooses it, from the keymap given to `EditorRoot`, when
   *  one is bound. */
  readonly shortcut?: Shortcut;
  /** Whether a person may use it now: select and pan always; the connect
   *  tools while connecting is allowed and the text tool while text may
   *  be edited, each in a diagram whose nodes are placed where they are
   *  drawn (not a sequence diagram or a mind map). */
  readonly enabled: boolean;
}

/** What `useTool` returns. */
export interface ToolValue {
  /** The tool a press is read with: `select`, `connect`, `connectMany`,
   *  or `place` while a node is armed. */
  readonly tool: string;
  setTool(tool: string): void;
  /** The tools a toolbar can offer, in order. */
  readonly tools: readonly ToolInfo[];
}

const TOOLS: readonly ToolName[] = [
  'select',
  PAN_TOOL,
  TEXT_TOOL,
  CONNECT_TOOL,
  CONNECT_MANY_TOOL,
];

/** The tool in force on the canvas, and the tools there are. Re-renders
 *  only when the tool changes, or a tool is turned on or off. */
export function useTool(): ToolValue {
  const { store, keys } = useRootContext('useTool');
  const editor = useSessionOf('useTool');
  const labels = useLabels();
  const tool = useEditorValue(editor, e => e.getTool(), 'select');
  // Where each tool is used decides what it makes: a line from a free
  // node, a topic inside a mind map, a text element beside it.
  const connect = useStoreSelector(
    store,
    s => policyAllows(s.policy, 'connect'),
    []
  );
  const text = useStoreSelector(
    store,
    s => policyAllows(s.policy, 'editText'),
    []
  );
  const setTool = useCallback(
    (next: string) => editor?.setTool(next),
    [editor]
  );
  const tools = useMemo(
    () =>
      TOOLS.map((name): ToolInfo => {
        const { keymap, platform } = keys;
        const bound = keymap.actionShortcut(toolActionName(name));
        return {
          name,
          label: labels.tools[name],
          ...(bound === undefined
            ? {}
            : {
                shortcut: {
                  keys: bound,
                  label: formatKeys(bound, { platform }),
                  aria: ariaKeys(bound, { platform }),
                },
              }),
          enabled:
            name === TEXT_TOOL
              ? text
              : name === CONNECT_TOOL || name === CONNECT_MANY_TOOL
                ? connect
                : true,
        };
      }),
    [labels, keys, connect, text]
  );
  return useMemo(() => ({ tool, setTool, tools }), [tool, setTool, tools]);
}

/** What `usePlace` returns. */
export interface PlaceValue {
  /** The node armed for a click, or being dragged in; null when none. */
  readonly placing: NodeSpec | null;
  /** Arms the canvas: a click on it places `spec`, centred on the
   *  pointer, and gives the pointer back to the select tool (Shift keeps
   *  it). Escape lets go. */
  arm(spec: NodeSpec): void;
  /** Starts dragging `spec` in, from the `pointerdown` on a palette item
   *  outside the canvas; letting go over the canvas places it, anywhere
   *  else adds nothing. Give the item `touch-action: none` so a finger
   *  drags rather than scrolls. */
  begin(
    spec: NodeSpec,
    event: PointerEvent | { nativeEvent: PointerEvent },
    options?: Pick<PlaceOptions, 'field'>
  ): void;
  /** Adds `spec` without a pointer at the free spot nearest the middle of
   *  what is in view, clear of every node and frame drawn, or centred on
   *  `options.at`, selects it and gives the canvas focus, so
   *  typing names it; with `options.field` its text field opens at once.
   *  The new node's id, or null. */
  add(spec: NodeSpec, options?: PlaceOptions): Id | null;
  /** Lets go of an armed node or a drag in. */
  cancel(): void;
}

/** Adding nodes from a host's palette: by click, by dragging in, or with
 *  a key or a button. */
export function usePlace(): PlaceValue {
  const editor = useSessionOf('usePlace');
  const placing = useEditorValue(editor, e => e.place.get(), null);
  return useMemo(
    () => ({
      placing,
      arm: spec => editor?.place.arm(spec),
      begin: (spec, event, options) =>
        editor?.place.begin(
          spec,
          'nativeEvent' in event ? event.nativeEvent : event,
          options
        ),
      add: (spec, options) => editor?.place.add(spec, options) ?? null,
      cancel: () => editor?.place.cancel(),
    }),
    [editor, placing]
  );
}

/** What `useCanvasControls` returns. */
export interface CanvasControlsValue {
  /** Hands the press on a host's own element to the canvas's gesture for
   *  `action` (`resize`, `rotate`, `connect`, `reconnect`, `bend`, or
   *  `move` for a kind's grip), as a press on the library's control for
   *  `item` starts it: the item an overlay's function is given fits, or
   *  just what names the control. Call it from the element's
   *  `onPointerDown` and give the element `touch-action: none`. False when
   *  nothing took the press. */
  begin<A extends BeginAction>(
    action: A,
    item: BeginItems[A],
    event: PointerEvent | { nativeEvent: PointerEvent }
  ): boolean;
  /** Runs the command called `command` a frame at a time as one undo
   *  step: `update` with each frame's arguments, then `commit` or
   *  `cancel`. Null with no canvas, while a press is open, or for a
   *  command not known. */
  live<A = unknown>(command: string): LiveCommand<A> | null;
}

/**
 * The canvas's own controls, taken over by a host's element: start the
 * library's resize, rotate, connect or bend from a knob drawn anywhere,
 * or run a command live from a control of the host's own. Only the press
 * moves to the host: the drag, snapping, keys and what is said stay the
 * library's. A host that runs commands with `live` keeps the keys and
 * words of its control itself.
 */
export function useCanvasControls(): CanvasControlsValue {
  const editor = useSessionOf('useCanvasControls');
  return useMemo(
    () => ({
      begin: (action, item, event) =>
        editor?.begin(
          action,
          item,
          'nativeEvent' in event ? event.nativeEvent : event
        ) ?? false,
      live: command => editor?.live(command) ?? null,
    }),
    [editor]
  );
}

/** What `useContextMenu` returns. */
export interface ContextMenuValue {
  /** The menu asked for and not yet closed, or null. */
  readonly request: ContextMenuRequest | null;
  /** Says the menu is closed. */
  close(): void;
}

/**
 * The context menu asked for on the canvas, for a host to draw: a right
 * click, the ContextMenu key or Shift+F10. While a component uses this,
 * the browser's own menu stays shut over the canvas.
 */
export function useContextMenu(): ContextMenuValue {
  const editor = useSessionOf('useContextMenu');
  // Listening is what tells the session a menu will be drawn.
  useEffect(() => editor?.onContextMenu(() => {}), [editor]);
  const request = useEditorValue(editor, e => e.getContextMenu(), null);
  return useMemo(
    () => ({ request, close: () => editor?.closeContextMenu() }),
    [editor, request]
  );
}

/**
 * Listens for a double click (or a double tap) on empty canvas that no
 * gesture took, as `EditorSession.onDoubleClick` raises it: the design
 * system's editor places a node there. Only while `listener` is given is
 * it raised; give `undefined` to stop. Keep the function stable, or each
 * new one listens afresh.
 */
export function useDoubleClick(
  listener: ((request: DoubleClickRequest) => void) | undefined
): void {
  const editor = useSessionOf('useDoubleClick');
  useEffect(
    () => (listener ? editor?.onDoubleClick(listener) : undefined),
    [editor, listener]
  );
}

/** What `useNewNodeRequest` returns. */
export interface NewNodeRequestValue {
  /** The node asked for where a new line was dropped on empty canvas,
   *  not answered yet, or null. */
  readonly request: NewNodeRequest | null;
  /** Makes `node` there, connected to the line, as `request.complete`
   *  does; false when nothing was made. */
  complete(node: NodeSpec): boolean;
  /** Lets the request go: nothing changes. */
  cancel(): void;
}

/**
 * The node asked for where a new line is dropped on empty canvas, for a
 * host to offer a choice of what to make there. While a component uses
 * this, such a drop asks for one (with nobody listening it does nothing),
 * and the line stays drawn to the drop point until it is answered.
 */
export function useNewNodeRequest(): NewNodeRequestValue {
  const editor = useSessionOf('useNewNodeRequest');
  useEffect(() => editor?.answerNewNodes(), [editor]);
  const request = useEditorValue(editor, e => e.getNewNodeRequest(), null);
  return useMemo(
    () => ({
      request,
      complete: node => request?.complete(node) ?? false,
      cancel: () => request?.cancel(),
    }),
    [request]
  );
}

/** What the editor says under this `EditorRoot`: its `labels` over the English
 *  defaults. Outside an `EditorRoot`, the defaults. */
export function useLabels(): Labels {
  return useContext(RootContext)?.labels ?? DEFAULT_LABELS;
}

/** The kind of pointer last pressed on the canvas (`mouse` until one is),
 *  for controls that grow larger after a touch. */
export function usePointerType(): PointerKind {
  return useEditorValue(
    useSessionOf('usePointerType'),
    e => e.getPointerType(),
    'mouse'
  );
}

/**
 * Whether the session is laying something out (an auto layout), for a control to
 * show it busy and hold back another. False with no canvas. Re-renders
 * only when it changes.
 */
export function useBusy(): boolean {
  return useEditorValue(useSessionOf('useBusy'), e => e.isBusy(), false);
}

/** The last connection the store's `canConnect` refused at a drop or for
 *  a command such as `connectSelected`, with its reason, until the next
 *  press; null when there is none. */
export function useConnectionRefusal(): ConnectionRefusal | null {
  return useEditorValue(
    useSessionOf('useConnectionRefusal'),
    e => e.getConnectionRefusal(),
    null
  );
}

/** The marks the canvases under this `EditorRoot` draw (see `Marks`): its
 *  `set` and `update` change them without rendering anything but the
 *  elements whose mark changed. Reading them here does not subscribe;
 *  `useMark` does, for one element. */
export function useMarks(): MarkStore {
  return useRootContext('useMarks').marks;
}

/** The mark of element `id`, re-rendering only when it changes. */
export function useMark(id: Id): string | undefined {
  return useMarkOf(useRootContext('useMark').marks, id);
}
