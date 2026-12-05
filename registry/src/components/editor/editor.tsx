'use client';

import type { IconSet } from '@drawsmith/core/svg';
import { builtinIconSet } from '@drawsmith/icons/all';
import type * as React from 'react';
import type { ColorPickerProps } from '@/components/editor/colour-field';
import { DEFAULT_TEMPLATES } from '@/components/editor/default-templates';
import {
  EditorShell,
  type EditorShellProps,
  type SlotContent,
} from '@/components/editor/editor-shell';
import { ElementList } from '@/components/editor/element-list';
import { HistoryList } from '@/components/editor/history-list';
import { Inspector } from '@/components/editor/inspector';
import { Minimap } from '@/components/editor/minimap';
import type { EditorTemplate } from '@/components/editor/template-dialog';

/** What `Editor` takes: everything `EditorShell` takes, with its columns
 *  and minimap filled unless given, and the parts inside them. */
export interface EditorProps
  extends Omit<
    EditorShellProps,
    'lists' | 'panels' | 'minimap' | 'icons' | 'templates'
  > {
  /** The icons nodes are drawn with and the icon picker offers: absent for
   *  the built-in icons of `@drawsmith/icons`, a set (or several made one
   *  by `combineIcons`) for the host's own, or null for none. Icons a
   *  document carries itself are drawn either way. */
  icons?: IconSet | null;
  /** The starting points the template dialog offers: absent for the
   *  default templates (`DEFAULT_TEMPLATES`, in English), a list for the
   *  host's own (`DEFAULT_TEMPLATES_AR` for the Arabic ones), or null or
   *  an empty list for none, which leaves out the dialog and every way to
   *  it. */
  templates?: readonly EditorTemplate[] | null;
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
 * beside the rail, the inspector on the far side, and the plus handles by
 * a selected mind map topic (`topicButtons`, on here) and by a selected
 * lifeline or message (`sequenceButtons`, on here), with the built-in
 * icons to draw and to pick from and the default templates to start
 * from. Every region is still the host's to replace (an element) or leave out (false), and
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
  icons,
  templates,
  topicButtons = true,
  sequenceButtons = true,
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
      topicButtons={topicButtons}
      sequenceButtons={sequenceButtons}
      {...(icons === null ? {} : { icons: icons ?? builtinIconSet })}
      {...(templates === null
        ? {}
        : { templates: templates ?? DEFAULT_TEMPLATES })}
      lists={column}
      panels={slotOf(panels, () => (
        <Inspector {...(colorPicker ? { colorPicker } : {})} />
      ))}
      minimap={slotOf(minimap, () => <Minimap />)}
    />
  );
}
