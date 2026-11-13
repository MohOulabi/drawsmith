/* The session's own actions (undo, redo, delete, select all, escape,
   growing the selection along its edges, copying and pasting a style,
   walking the selection from element to element) as
   a control offers them, in the same shape `useCommand` gives a command;
   and keys bound to actions of the host's own. */

import {
  connectedSelection,
  type DiagramState,
  deleteElements,
  elementStyle,
} from '@drawsmith/core/edit';
import { useEffect, useMemo, useRef } from 'react';
import { ariaKeys, formatKeys } from '../editor/keys';
import type { SessionActionName, SessionKeyActionName } from '../editor/labels';
import { useRootContext, useStoreSelector } from './context';
import { deletable } from './use-clipboard';
import { useEditor, useEditorValue } from './use-editor';

/** An action `useAction` offers. */
type AnyActionName = SessionActionName | SessionKeyActionName;

/** What `useAction` returns: the shape of `useCommand`'s value. */
export interface ActionValue {
  /** The action: `undo`, `redo`, `delete`, `select-all`, `escape`,
   *  `select-connected`, `select-reachable`, `copy-style`, `paste-style`,
   *  or one that walks the selection (`WalkActionName`). */
  readonly name: SessionActionName | SessionKeyActionName;
  /** Its name in the editor's words (`actions` in the labels). */
  readonly label: string;
  /** Its keyboard shortcut as bound, such as `Mod+Z`, or undefined when no
   *  key does it. */
  readonly shortcut: string | undefined;
  /** The shortcut as a person reads it: `⌘Z` or `Ctrl+Z`. */
  readonly shortcutLabel: string | undefined;
  /** The shortcut for `aria-keyshortcuts`: `Meta+Z` or `Control+Z`. */
  readonly ariaKeyShortcuts: string | undefined;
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
  s: DiagramState,
  copied: boolean | null
): boolean {
  switch (name) {
    case 'undo':
      return s.canUndo;
    case 'redo':
      return s.canRedo;
    case 'delete':
      return deletable(s);
    case 'select-all':
      return s.doc.nodes.length + s.doc.edges.length > 0;
    case 'escape':
      return s.selection.length > 0 || s.entered !== null;
    case 'select-connected':
    case 'select-reachable':
      return (
        s.selection.length > 0 &&
        connectedSelection(s.doc, s.selection, name === 'select-reachable')
          .length > s.selection.length
      );
    case 'copy-style': {
      const only = s.selection.length === 1 ? s.selection[0] : undefined;
      return (
        copied !== null &&
        only !== undefined &&
        elementStyle(s.doc, only) !== null
      );
    }
    case 'paste-style':
      return copied === true && s.selection.length > 0;
    default:
      // Walking the selection reads where things are drawn, so it needs
      // a canvas.
      return copied !== null && s.doc.nodes.length + s.doc.edges.length > 0;
  }
}

/**
 * One of the session's own actions, for a toolbar button or a menu item:
 * its label, its shortcut from the keymap given to `Root`, whether it
 * would do anything now, and `run`, which goes through the canvas's
 * session when there is one (so a run of nudges is ended first, and
 * Escape cancels a drag) and straight to the store otherwise. Copying and
 * pasting a style keep the style in the session, so without a canvas they
 * are off. Re-renders only when `enabled` changes.
 */
export function useAction(
  name: SessionActionName | SessionKeyActionName
): ActionValue {
  const { store, keys, labels } = useRootContext('useAction');
  const editor = useEditor();
  const copied = useEditorValue<boolean | null>(
    editor,
    e => e.hasCopiedStyle(),
    null
  );
  const enabled = useStoreSelector(store, s => enabledFor(name, s, copied), [
    name,
    copied,
  ]);
  return useMemo(() => {
    const { keymap, platform } = keys;
    const bound = keymap.actionShortcut(name);
    return {
      name,
      label: labels.actions[name],
      shortcut: bound,
      shortcutLabel: bound && formatKeys(bound, { platform }),
      ariaKeyShortcuts: bound && ariaKeys(bound, { platform }),
      enabled,
      run: () => {
        if (editor) return editor.perform({ type: name });
        const s = store.getState();
        if (!enabledFor(name, s, null)) return false;
        if (name === 'undo') return store.undo();
        if (name === 'redo') return store.redo();
        if (name === 'delete') store.run(deleteElements, {});
        else if (name === 'select-all') store.selectAll();
        else if (name === 'escape') store.clearSelection();
        else
          store.select(
            connectedSelection(s.doc, s.selection, name === 'select-reachable'),
            { entered: s.entered }
          );
        return true;
      },
    };
  }, [name, keys, labels, enabled, editor, store]);
}

/**
 * Calls `handler` when a key bound to the host's own action `name` is
 * pressed on the canvas (a binding such as `{ keys: 'Mod+K', action: {
 * type: 'host', name: 'command-palette' } }`). The key is kept from the
 * browser unless `handler` returns false, and with no handler at all it
 * is left to the browser. The handler may change from render to render.
 */
export function useKeyAction(name: string, handler: () => unknown): void {
  const editor = useEditor();
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(
    () => editor?.onAction(name, () => latest.current()),
    [editor, name]
  );
}
