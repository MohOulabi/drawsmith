'use client';

import {
  useCommand,
  useContextMenu,
  useEditorSession,
  useHistory,
  useNode,
  usePlace,
  useSelection,
  useStyle,
} from '@drawsmith/react/edit';
import { type RefObject, useRef } from 'react';

/** One thing a control can do: what it says, whether it can run now, and
 *  running it. */
export interface Action {
  id: string;
  label: string;
  enabled: boolean;
  run: () => void;
  /** The key that does the same on the canvas, for a tooltip. */
  keys?: string;
}

// [!mark toolbar:30]
/** The toolbar's five actions, in the order it shows them. */
export function useToolbarActions(): Action[] {
  const place = usePlace();
  const { undo, redo, canUndo, canRedo } = useHistory();
  const connect = useCommand('connectSelected');
  const remove = useCommand('deleteElements');
  return [
    {
      id: 'add',
      label: 'Add',
      enabled: true,
      // [!note The new stage opens with its text field, so typing names it.]
      run: () => place.add({ label: 'New stage' }, { field: true }),
    },
    {
      id: 'connect',
      label: 'Connect',
      enabled: connect.enabled, // [!note On only while exactly two stages are selected.]
      run: () => connect.run(),
    },
    {
      id: 'delete',
      label: 'Delete',
      enabled: remove.enabled,
      run: () => remove.run(),
      keys: remove.shortcut?.label,
    },
    { id: 'undo', label: 'Undo', enabled: canUndo, run: undo },
    { id: 'redo', label: 'Redo', enabled: canRedo, run: redo },
  ];
}

/** The menu over a node: where to open it, its rows, and what to do once
 *  the kit has closed it. */
export interface NodeMenu {
  /** Where the pointer was, in the window's pixels, or null when no menu
   *  was asked for. */
  at: { x: number; y: number } | null;
  actions: Action[];
  /** Tells the canvas the menu is closed. Call it when the kit closes it. */
  close: () => void;
  /** Puts focus where it belongs after the menu: in the inspector's label
   *  field after Rename, else back on the canvas. Call it once the kit's
   *  menu is gone, where the kit would put focus back itself. */
  returnFocus: () => void;
}

// [!mark menu:46]
export function useNodeMenu(
  labelField: RefObject<HTMLInputElement | null>
): NodeMenu {
  // [!note Using this hook keeps the browser's own menu shut over the canvas.]
  const { request, close } = useContextMenu();
  const session = useEditorSession();
  const duplicate = useCommand('duplicate');
  const remove = useCommand('deleteElements');
  const one = request?.selection.length === 1;
  const renaming = useRef(false);

  return {
    at: request ? request.client : null,
    actions: [
      {
        id: 'rename',
        label: 'Rename',
        enabled: one,
        run: () => {
          renaming.current = true;
        },
      },
      {
        id: 'duplicate',
        label: duplicate.label,
        enabled: duplicate.enabled,
        run: () => duplicate.run(),
      },
      {
        id: 'delete',
        label: remove.label,
        enabled: remove.enabled,
        run: () => remove.run(),
      },
    ],
    close,
    returnFocus: () => {
      const field = labelField.current;
      if (renaming.current && field) {
        field.focus();
        field.select();
      }
      // [!note The canvas takes its keys again, so arrows and Delete work at once.]
      else session?.focus();
      renaming.current = false;
    },
  };
}

/** The selected stage, for the inspector, or null unless exactly one
 *  stage is selected. */
export interface Inspected {
  id: string;
  label: string;
  rename: (label: string) => void;
  colours: { key: string; name: string }[];
  colour: string | undefined;
  setColour: (key: string) => void;
}

// [!mark inspector:18]
export function useInspected(): Inspected | null {
  // [!note Re-renders only when the selection, or that one stage, changes.]
  const { ids } = useSelection();
  const node = useNode(ids.length === 1 ? (ids[0] ?? '') : '');
  const { values, palette, paletteNames, setStyle } = useStyle();
  const relabel = useCommand('relabel');
  if (!node) return null;
  return {
    id: node.id,
    label: node.label ?? '',
    // [!note One undo step, as typing on the canvas is.]
    rename: label => relabel.run({ id: node.id, label }),
    colours: palette.map(key => ({ key, name: paletteNames[key] })),
    colour: typeof values.color === 'string' ? values.color : undefined,
    setColour: key => {
      const color = palette.find(k => k === key);
      if (color) setStyle({ color });
    },
  };
}
