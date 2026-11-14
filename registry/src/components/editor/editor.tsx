'use client';

import type * as React from 'react';
import type { ColorPickerProps } from '@/components/editor/colour-field';
import {
  EditorShell,
  type EditorShellProps,
  type SlotContent,
} from '@/components/editor/editor-shell';
import { ElementList } from '@/components/editor/element-list';
import { HistoryList } from '@/components/editor/history-list';
import { Inspector } from '@/components/editor/inspector';
import { Minimap } from '@/components/editor/minimap';

export { DRAWIO_BINDINGS } from '@/components/editor/drawio-bindings';

/** What `Editor` takes: everything `EditorShell` takes, with its columns
 *  and minimap filled unless given, and the parts inside them. */
export interface EditorProps
  extends Omit<EditorShellProps, 'lists' | 'panels' | 'minimap'> {
  /** The lists column: absent for the element list over the history
   *  list, false for none, or an element in its place. */
  lists?: SlotContent;
  /** The element list in the lists column: absent for the registry's,
   *  false for none, or an element. */
  elementList?: SlotContent;
  /** The history list under it, likewise. */
  historyList?: SlotContent;
  /** The panels column: absent for the inspector, false for none, or an
   *  element in its place. */
  panels?: SlotContent;
  /** The minimap in the canvas's far corner: absent for the registry's,
   *  false for none, or an element. */
  minimap?: SlotContent;
  /** A host's own colour picker, which the inspector's colour fields draw
   *  under their swatches in place of the registry's. */
  colorPicker?: React.ComponentType<ColorPickerProps>;
}

/** What to draw in a slot: the host's, the default, or nothing. */
function slotOf(given: SlotContent | undefined, made: () => React.ReactNode) {
  if (given === false || given === null) return undefined;
  if (given === undefined || given === true) return made();
  return given;
}

/**
 * The whole editor in one element: the shell with every part in place.
 * The document bar with import and export, the tool rail, the canvas with
 * its zoom control and minimap, the element list over the history list
 * beside the rail, and the inspector on the far side. Every region is
 * still the host's to replace (an element) or leave out (false), and
 * everything `EditorShell` takes passes through. This is what a host
 * copies to have the complete editor in one step.
 */
export function Editor({
  lists,
  elementList,
  historyList,
  panels,
  minimap,
  colorPicker,
  ...props
}: EditorProps): React.JSX.Element {
  const elements = slotOf(elementList, () => (
    <ElementList className='min-h-[120px] flex-[3_1_0]' />
  ));
  const history = slotOf(historyList, () => (
    <HistoryList className='min-h-[96px] flex-[2_1_0] border-t border-rule' />
  ));
  const column = slotOf(lists, () =>
    elements === undefined && history === undefined ? undefined : (
      <>
        {elements}
        {history}
      </>
    )
  );
  return (
    <EditorShell
      {...props}
      lists={column}
      panels={slotOf(panels, () => (
        <Inspector {...(colorPicker ? { colorPicker } : {})} />
      ))}
      minimap={slotOf(minimap, () => <Minimap />)}
    />
  );
}
