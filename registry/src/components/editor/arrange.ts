import type { DiagramDoc, Id } from '@drawsmith/core';
import { lockedBy, placesByHand } from '@drawsmith/core/document';
import {
  type DiagramStore,
  laneRefusal,
  lookup,
  patch,
} from '@drawsmith/core/edit';
import {
  type CommandCall,
  type Labels,
  regionWords,
  useAbilities,
  useDiagramStore,
} from '@drawsmith/react/edit';
import * as React from 'react';
import { useRead } from '@/components/editor/fields';
import { type EditorLabels, useEditorLabels } from '@/components/editor/labels';
import { AlignCenterIcon } from '@/components/icons/align-center';
import { AlignLeftIcon } from '@/components/icons/align-left';
import { AlignRightIcon } from '@/components/icons/align-right';
import { BringForwardIcon } from '@/components/icons/bring-forward';
import { BringFrontIcon } from '@/components/icons/bring-front';
import { DistributeAcrossIcon } from '@/components/icons/distribute-across';
import { DistributeDownIcon } from '@/components/icons/distribute-down';
import { FlipAcrossIcon } from '@/components/icons/flip-across';
import { FlipDownIcon } from '@/components/icons/flip-down';
import type { IconProps } from '@/components/icons/icon';
import { SendBackIcon } from '@/components/icons/send-back';
import { SendBackwardIcon } from '@/components/icons/send-backward';

/** The interface's words that are plain strings, by key. */
export type WordKey = {
  [K in keyof EditorLabels]-?: EditorLabels[K] extends string ? K : never;
}[keyof EditorLabels];

/** A built-in command run with arguments, named in the interface's words
 *  because the engine names only the command (`Align`). */
export interface NamedCall extends CommandCall {
  /** Unique among the calls. */
  readonly id: string;
  /** Its name in the interface's words. */
  readonly word: WordKey;
  /** Its picture, where it has one. */
  readonly Icon?: (props: IconProps) => React.JSX.Element;
}

/** Align, distribute and match a size, in the order the bars and menus show them. The
 *  session they run through gives them the drawn boxes. */
export const ALIGN_CALLS: readonly NamedCall[] = [
  {
    id: 'align-left',
    word: 'alignLeft',
    name: 'align',
    args: { edge: 'left' },
    Icon: AlignLeftIcon,
  },
  {
    id: 'align-center',
    word: 'alignCenter',
    name: 'align',
    args: { edge: 'center' },
    Icon: AlignCenterIcon,
  },
  {
    id: 'align-right',
    word: 'alignRight',
    name: 'align',
    args: { edge: 'right' },
    Icon: AlignRightIcon,
  },
  { id: 'align-top', word: 'alignTop', name: 'align', args: { edge: 'top' } },
  {
    id: 'align-middle',
    word: 'alignMiddle',
    name: 'align',
    args: { edge: 'middle' },
  },
  {
    id: 'align-bottom',
    word: 'alignBottom',
    name: 'align',
    args: { edge: 'bottom' },
  },
  {
    id: 'distribute-across',
    word: 'distributeAcross',
    name: 'distribute',
    args: { axis: 'h' },
    Icon: DistributeAcrossIcon,
  },
  {
    id: 'distribute-down',
    word: 'distributeDown',
    name: 'distribute',
    args: { axis: 'v' },
    Icon: DistributeDownIcon,
  },
  {
    id: 'match-width',
    word: 'matchWidth',
    name: 'matchSize',
    args: { size: 'width' },
  },
  {
    id: 'match-height',
    word: 'matchHeight',
    name: 'matchSize',
    args: { size: 'height' },
  },
];

/** A node added beside the selected one, connected to it, on each side.
 *  The sides are the page's own, so the words name them as they are
 *  drawn in either direction of reading. */
export const CONNECTED_CALLS: readonly NamedCall[] = [
  {
    id: 'connect-right',
    word: 'connectRight',
    name: 'addConnectedNode',
    args: { side: 'right' },
  },
  {
    id: 'connect-below',
    word: 'connectBelow',
    name: 'addConnectedNode',
    args: { side: 'bottom' },
  },
  {
    id: 'connect-left',
    word: 'connectLeft',
    name: 'addConnectedNode',
    args: { side: 'left' },
  },
  {
    id: 'connect-above',
    word: 'connectAbove',
    name: 'addConnectedNode',
    args: { side: 'top' },
  },
];

/** A tree's topic moved among its siblings, up or down as drawn. */
export const TREE_CALLS: readonly NamedCall[] = [
  {
    id: 'move-earlier',
    word: 'moveEarlier',
    name: 'moveSibling',
    args: { dir: 'before' },
  },
  {
    id: 'move-later',
    word: 'moveLater',
    name: 'moveSibling',
    args: { dir: 'after' },
  },
];

/** The tree commands as a stack's rows, in words that say what each adds
 *  or moves: on a member of a stack, the next member like it; on a stack
 *  held by a stack, a member inside it and the next stack; and either
 *  moved one turn earlier or later in the stack that holds it. */
export const STACK_CALLS: readonly NamedCall[] = [
  { id: 'add-inside', word: 'addInside', name: 'addChild' },
  { id: 'add-next', word: 'addNext', name: 'addSibling' },
  {
    id: 'turn-earlier',
    word: 'turnEarlier',
    name: 'moveSibling',
    args: { dir: 'before' },
  },
  {
    id: 'turn-later',
    word: 'turnLater',
    name: 'moveSibling',
    args: { dir: 'after' },
  },
];

/** The rest of the built-in commands that take an argument, one call for
 *  each argument a person would look for. */
export const LAYOUT_CALLS: readonly NamedCall[] = [
  {
    id: 'flow-down',
    word: 'flowDown',
    name: 'setDirection',
    args: { direction: 'TB' },
  },
  {
    id: 'flow-up',
    word: 'flowUp',
    name: 'setDirection',
    args: { direction: 'BT' },
  },
  {
    id: 'flow-right',
    word: 'flowRight',
    name: 'setDirection',
    args: { direction: 'LR' },
  },
  {
    id: 'flow-left',
    word: 'flowLeft',
    name: 'setDirection',
    args: { direction: 'RL' },
  },
  {
    id: 'auto-layout-down',
    word: 'autoLayoutDown',
    name: 'autoLayout',
    args: { direction: 'TB' },
  },
  {
    id: 'auto-layout-up',
    word: 'autoLayoutUp',
    name: 'autoLayout',
    args: { direction: 'BT' },
  },
  {
    id: 'auto-layout-right',
    word: 'autoLayoutRight',
    name: 'autoLayout',
    args: { direction: 'LR' },
  },
  {
    id: 'auto-layout-left',
    word: 'autoLayoutLeft',
    name: 'autoLayout',
    args: { direction: 'RL' },
  },
];

/** How edges are drawn, for the selection. */
export const LINE_CALLS: readonly NamedCall[] = [
  {
    id: 'lines-straight',
    word: 'straightLines',
    name: 'styleSelection',
    args: { style: { routing: 'straight' } },
  },
  {
    id: 'lines-square',
    word: 'squareLines',
    name: 'styleSelection',
    args: { style: { routing: 'orthogonal' } },
  },
  {
    id: 'lines-curved',
    word: 'curvedLines',
    name: 'styleSelection',
    args: { style: { routing: 'curved' } },
  },
];

/** Turning the selected groups into frames, and frames into groups that
 *  are not drawn: `setFrame` with its way given, so each does one thing. */
export const FRAME_CALLS: readonly NamedCall[] = [
  {
    id: 'turn-into-frame',
    word: 'turnIntoFrame',
    name: 'setFrame',
    args: { frame: true },
  },
  {
    id: 'turn-into-group',
    word: 'turnIntoGroup',
    name: 'setFrame',
    args: { frame: false },
  },
];

/** Mirroring the selection as one picture, left to right and top to
 *  bottom, as the context menu and the command palette offer it. */
export const FLIP_CALLS: readonly NamedCall[] = [
  {
    id: 'flip-across',
    word: 'flipAcross',
    name: 'flip',
    args: { axis: 'h' },
    Icon: FlipAcrossIcon,
  },
  {
    id: 'flip-down',
    word: 'flipDown',
    name: 'flip',
    args: { axis: 'v' },
    Icon: FlipDownIcon,
  },
];

/** The align and distribute calls the document bar shows. */
export const BAR_CALLS: readonly NamedCall[] = ALIGN_CALLS.filter(
  call => call.Icon !== undefined
);

/** A command that changes what is drawn over what, with its picture. */
export interface OrderCall extends CommandCall {
  /** The command that goes the same way by the other amount: one step
   *  for all the way, all the way for one step. */
  readonly pair: string;
  /** Whether it goes all the way, to the front or the back, rather than
   *  one step past the nearest element it overlaps. */
  readonly whole: boolean;
  readonly Icon: (props: IconProps) => React.JSX.Element;
}

/** The four commands that change what is drawn over what, in the order
 *  the inspector and the menus show them: all the way to the front, one
 *  step forward, one step backward, all the way to the back. Each is
 *  named by the engine's dictionary, which says when its next run would
 *  take the selection across the lines instead. */
export const ORDER_CALLS: readonly OrderCall[] = [
  {
    name: 'bringToFront',
    pair: 'bringForward',
    whole: true,
    Icon: BringFrontIcon,
  },
  {
    name: 'bringForward',
    pair: 'bringToFront',
    whole: false,
    Icon: BringForwardIcon,
  },
  {
    name: 'sendBackward',
    pair: 'sendToBack',
    whole: false,
    Icon: SendBackwardIcon,
  },
  {
    name: 'sendToBack',
    pair: 'sendBackward',
    whole: true,
    Icon: SendBackIcon,
  },
];

/** The frames among `ids` that keep bounds of their own, so they no longer
 *  follow their members, as a frame resized by its handles does: drawn,
 *  holding something, and neither locked nor stacking, since a stack's
 *  bounds give only its corner. A frame that holds nothing is left out:
 *  without bounds it would not be drawn at all. */
export function framesWithBounds(doc: DiagramDoc, ids: readonly Id[]): Id[] {
  const held = new Set<Id>();
  for (const n of doc.nodes) if (n.group !== undefined) held.add(n.group);
  for (const g of doc.groups ?? [])
    if (g.group !== undefined) held.add(g.group);
  const out: Id[] = [];
  for (const id of ids) {
    const found = lookup(doc, id);
    if (found?.kind !== 'group') continue;
    const g = found.el;
    const bounded =
      g.x !== undefined ||
      g.y !== undefined ||
      g.w !== undefined ||
      g.h !== undefined;
    if (
      bounded &&
      g.frame !== false &&
      g.layout?.name !== 'stack' &&
      lockedBy(doc, id) === undefined &&
      held.has(id)
    )
      out.push(id);
  }
  return out;
}

/** Takes the stored bounds off each of `frames` by `patch`, as one undo
 *  step named `label`, so each fits what it holds again. The store's
 *  policy governs it as it governs `patch`: moving and resizing. */
export function fitToContents(
  store: DiagramStore,
  frames: readonly Id[],
  label: string
): void {
  if (frames.length === 0) return;
  store.transact(
    () => {
      for (const id of frames)
        store.run(patch, { id, set: { x: null, y: null, w: null, h: null } });
    },
    { step: { label } }
  );
}

/** What Fit to contents acts on among `ids`, whether it may run now, and
 *  running it (`fitToContents`). */
export function useFitToContents(ids: readonly Id[]): {
  frames: readonly Id[];
  enabled: boolean;
  run: () => void;
} {
  const words = useEditorLabels();
  const store = useDiagramStore();
  const abilities = useAbilities();
  const shown = useRead(s => framesWithBounds(s.doc, ids).join('\n'));
  const frames = React.useMemo(() => (shown ? shown.split('\n') : []), [shown]);
  const run = React.useCallback(
    () => fitToContents(store, frames, words.fitToContents),
    [store, frames, words.fitToContents]
  );
  return {
    frames,
    enabled: abilities.move && abilities.resize && frames.length > 0,
    run,
  };
}

/** The commands that rearrange where nodes are, which have nothing to do
 *  where no node is placed by hand. */
export const ARRANGING: ReadonlySet<string> = new Set([
  'tidy',
  'tidySelection',
  'autoLayout',
  'autoLayoutSelection',
]);

/** Why Tidy up and Auto layout do nothing, when it is that no node of the
 *  diagram is placed by hand (`placesByHand`: its layout or its stacks
 *  place every one), or that it has swimlanes, which they would take
 *  apart (`laneRefusal`, for the whole diagram or, with `whole` false,
 *  for the selection); null otherwise. */
export function useArrangeRefusal(whole = true): string | null {
  const words = useEditorLabels();
  const why = useRead(s =>
    !placesByHand(s.doc, s)
      ? 'placed'
      : laneRefusal(s.doc, whole ? undefined : s.selection)
        ? 'lanes'
        : null
  );
  return why === 'placed'
    ? words.nothingToArrange
    : why === 'lanes'
      ? words.lanesKept
      : null;
}

/** The name of the group whose lock holds element `id` of `doc` still,
 *  as the inspector's heading names it (a region by what it is, another
 *  group by its name or label), or null when no group round it is
 *  locked (`lockedBy`). The element's own lock does not count. */
export function lockedWithName(
  doc: DiagramDoc,
  id: Id,
  labels: Labels
): string | null {
  const by = lockedBy(doc, id);
  const found = by === undefined || by === id ? undefined : lookup(doc, by);
  if (found?.kind !== 'group') return null;
  const group = found.el;
  return group.layout && group.layout.name !== 'stack'
    ? regionWords(group, labels)
    : (group.name ?? group.label ?? '') || group.id;
}
