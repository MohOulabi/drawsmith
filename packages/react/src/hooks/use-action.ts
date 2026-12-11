/* The session's own actions (undo, redo, select all, escape,
   growing the selection along its edges, copying and pasting a style,
   walking the selection from element to element) as
   a control offers them, in the same shape `useCommand` gives a command;
   and keys bound to actions of the host's own. */

import {
  connectedSelection,
  contentsSelection,
  elementStyle,
  followingSelection,
  kindSelection,
  type StoreState,
} from '@drawsmith/core/edit';
import {
  ariaKeys,
  formatKeys,
  type SessionActionName,
  type SessionKeyActionName,
} from '@drawsmith/dom/edit';
import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { type Shortcut, useRootContext, useStoreSelector } from './context';
import { useEditorValue, useSessionOf } from './use-editor';

/** An action `useAction` offers. */
type AnyActionName = SessionActionName | SessionKeyActionName;

/** What `useAction` returns: the shape of `useCommand`'s value. */
export interface ActionValue {
  /** The action: `undo`, `redo`, `selectAll`, `escape`, `stopStreaming`,
   *  `selectConnected`, `selectReachable`, `selectFollowing`, `selectContents`,
   *  `selectNodes`, `selectEdges`, `copyStyle`, `pasteStyle`,
   *  `fitSelection`, or one that walks the selection (`WalkActionName`). */
  readonly name: SessionActionName | SessionKeyActionName;
  /** Its name in the editor's words (`actions` in the labels). */
  readonly label: string;
  /** Its keyboard shortcut: the keys as bound (`Mod+Z`), as a person reads
   *  them (`⌘Z` or `Ctrl+Z`) and for `aria-keyshortcuts` (`Meta+Z` or
   *  `Control+Z`). Undefined when no key does it. */
  readonly shortcut: Shortcut | undefined;
  /** True when doing it now would change something. */
  readonly enabled: boolean;
  /** Does it as its key would; true when it did something. */
  run(): boolean;
}

/** Whether `name` would do anything on `s`. `copied` says whether the
 *  session holds a copied style, and is null with no session, which the
 *  style actions need. */
function enabledFor(
  name: AnyActionName,
  s: StoreState,
  copied: boolean | null
): boolean {
  switch (name) {
    case 'undo':
      return s.canUndo;
    case 'redo':
      return s.canRedo;
    case 'selectAll':
      return s.doc.nodes.length + s.doc.edges.length > 0;
    case 'escape':
      return s.selection.length > 0 || s.entered !== null;
    case 'stopStreaming':
      // The root's writing says, not the store.
      return false;
    case 'selectConnected':
    case 'selectReachable':
      return (
        s.selection.length > 0 &&
        connectedSelection(s.doc, s.selection, name === 'selectReachable')
          .length > s.selection.length
      );
    case 'selectFollowing':
      return followingSelection(s.doc, s.selection, s.kinds) !== null;
    case 'selectContents':
      return contentsSelection(s.doc, s.selection, s.entered) !== null;
    case 'fitSelection':
      // The view is the canvas's.
      return copied !== null && s.selection.length > 0;
    case 'selectNodes':
    case 'selectEdges': {
      const next = kindSelection(
        s.doc,
        s.selection,
        name === 'selectNodes' ? 'node' : 'edge'
      );
      return (
        next.length !== s.selection.length ||
        next.some((id, i) => id !== s.selection[i])
      );
    }
    case 'copyStyle': {
      const only = s.selection.length === 1 ? s.selection[0] : undefined;
      return (
        copied !== null &&
        only !== undefined &&
        elementStyle(s.doc, only) !== null
      );
    }
    case 'pasteStyle':
      return (
        copied === true && s.selection.length > 0 && s.policy.readOnly !== true
      );
    default:
      // Walking the selection reads where things are drawn, so it needs
      // a canvas.
      return copied !== null && s.doc.nodes.length + s.doc.edges.length > 0;
  }
}

/**
 * One of the session's own actions, for a toolbar button or a menu item:
 * its label, its shortcut from the keymap given to `EditorRoot`, whether it
 * would do anything now, and `run`, which goes through the canvas's
 * session when there is one (so a run of nudges is ended first, and
 * Escape cancels a drag) and straight to the store otherwise. Copying and
 * pasting a style keep the style in the session, so without a canvas they
 * are off. Re-renders only when `enabled` changes.
 */
export function useAction(
  name: SessionActionName | SessionKeyActionName
): ActionValue {
  const { store, keys, labels, streaming } = useRootContext('useAction');
  // Only `stopStreaming` reads the writing; every action subscribes, so
  // the hooks stay in one order.
  const writing = useSyncExternalStore(
    streaming.subscribe,
    () => name === 'stopStreaming' && streaming.getState().streaming,
    () => false
  );
  const editor = useSessionOf('useAction');
  const copied = useEditorValue<boolean | null>(
    editor,
    e => e.hasCopiedStyle(),
    null
  );
  const enabledNow = useStoreSelector(store, s => enabledFor(name, s, copied), [
    name,
    copied,
  ]);
  const enabled = name === 'stopStreaming' ? writing : enabledNow;
  return useMemo(() => {
    const { keymap, platform } = keys;
    const bound = keymap.actionShortcut(name);
    return {
      name,
      label: labels.actions[name],
      shortcut:
        bound === undefined
          ? undefined
          : {
              keys: bound,
              label: formatKeys(bound, { platform }),
              aria: ariaKeys(bound, { platform }),
            },
      enabled,
      run: () => {
        // The writing is the root's: its props start it, and this stops it.
        if (name === 'stopStreaming') return streaming.stop();
        if (editor) return editor.perform({ type: name });
        const s = store.getState();
        if (!enabledFor(name, s, null) || name === 'fitSelection') return false;
        if (name === 'undo') return store.undo();
        if (name === 'redo') return store.redo();
        if (name === 'selectAll') store.selectAll();
        else if (name === 'escape') store.clearSelection();
        else if (name === 'selectContents') {
          const next = contentsSelection(s.doc, s.selection, s.entered);
          if (next) store.select(next.ids, { entered: next.entered });
        } else if (name === 'selectFollowing') {
          const next = followingSelection(s.doc, s.selection, s.kinds);
          if (next) store.select(next, { entered: s.entered });
        } else if (name === 'selectNodes' || name === 'selectEdges')
          store.select(
            kindSelection(
              s.doc,
              s.selection,
              name === 'selectNodes' ? 'node' : 'edge'
            )
          );
        else
          store.select(
            connectedSelection(s.doc, s.selection, name === 'selectReachable'),
            { entered: s.entered }
          );
        return true;
      },
    };
  }, [name, keys, labels, enabled, editor, store, streaming]);
}

/**
 * Calls `handler` when a key bound to the host's own action `name` is
 * pressed on the canvas (a binding such as `{ keys: 'Mod+K', action: {
 * type: 'host', name: 'commandPalette' } }`). The key is kept from the
 * browser unless `handler` returns false, and with no handler at all it
 * is left to the browser. The handler may change from render to render.
 */
export function useKeyAction(name: string, handler: () => unknown): void {
  const editor = useSessionOf('useKeyAction');
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(
    () => editor?.onAction(name, () => latest.current()),
    [editor, name]
  );
}
