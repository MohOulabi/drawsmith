// The items each overlay draws, as a look is given them: the session's
// records with the states a renderer shows, by the overlay's name.

import type { Point, Rect } from '@drawsmith/core';
import type {
  EndHandle,
  EndSlide,
  Ghost,
  KindHandleMark,
  LabelPlaceMark,
  MergeRing,
  Outline,
  PointerHint,
  PortHandle,
  RefusedNode,
  RegionMark,
  ResizeHandle,
  RotateHandle,
  RowMark,
} from '../session/overlay';
import type { OverlayName } from '../session/overlays';
import type { SnapGuide } from '../snap';

/** What every item a look is given carries besides its own data. */
export interface OverlayItem {
  /** The zoom of the view. A handle, a point and a hint are drawn about
   *  their own middle in screen pixels, whatever it is; a box and a line
   *  are in canvas units, and divide a width by it to hold it on
   *  screen. */
  zoom: number;
}

/** The states of a handle a pointer takes. Each is also a word in the
 *  item's `data-drawsmith-state`. */
export interface HandleState {
  /** The pointer rests on it and no press holds it. */
  hovered: boolean;
  /** A press holds it. */
  pressed: boolean;
  /** The last pointer was a finger: it is found in a larger area, and
   *  drawn larger. */
  touch: boolean;
}

/** One outline of the selection: round a selected element, the element
 *  under the pointer, the group the selection is inside, or the element a
 *  walk by key reached. A node, a group and a region have a `box`, drawn
 *  from its own corner and turned by `angle`; an edge has `points`. */
export type SelectionItem = Outline &
  OverlayItem & {
    selected: boolean;
    hovered: boolean;
    entered: boolean;
    focused: boolean;
  };

/** The selected row of a table or a class box: its band, the width of
 *  the box, drawn from its own corner and turned with the node about the
 *  middle of `node`. */
export type SelectedRowItem = RowMark & OverlayItem;

/** The selection rectangle, drawn from its own corner. */
export interface MarqueeItem extends OverlayItem {
  box: Rect;
}

/** One guide of a snap that holds, in canvas units. */
export type GuideItem = SnapGuide & OverlayItem;

/** One resize handle. */
export type ResizeHandleItem = ResizeHandle & OverlayItem & HandleState;

/** The handle that turns the selected node. */
export type RotateHandleItem = RotateHandle & OverlayItem & HandleState;

/** One handle of the selected line: at an end, at a bend, at the middle
 *  of a segment, or the mark of a label placed by hand. */
export type LineHandleItem =
  | ({ type: 'end' } & EndHandle & OverlayItem & HandleState)
  | ({
      type: 'bend' | 'middle';
      /** A bend: its place among the route's points. A middle: the
       *  place of its segment's first point. */
      index: number;
      x: number;
      y: number;
      /** A bend a person set. */
      set: boolean;
    } & OverlayItem &
      HandleState)
  | ({
      type: 'label';
      /** The label's top corner on the inline-end side. */
      x: number;
      y: number;
    } & LabelPlaceMark &
      OverlayItem);

/** One point a line starts from or lands on. */
export type ConnectPointItem = PortHandle &
  OverlayItem & {
    /** A press holds it. */
    pressed: boolean;
    /** The last pointer was a finger. */
    touch: boolean;
  };

/** One thing drawn while a line is drawn or moved. */
export type ConnectPreviewItem = (
  | {
      /** The line itself. */
      type: 'line';
      points: readonly Point[];
      /** It ends with an arrowhead. */
      head: boolean;
      /** It is over a node that refuses it. */
      refused: boolean;
    }
  /** The node it would end at as a whole, drawn from its own corner. */
  | { type: 'target'; box: Rect }
  /** The side of the node the end arrives on. */
  | { type: 'side'; from: Point; to: Point }
  /** A node that refuses it, drawn from its own corner. */
  | ({ type: 'refused' } & RefusedNode)
  /** The end of other lines it lands on. */
  | ({ type: 'merge' } & MergeRing)
  /** The side an end slides along, with its marks. */
  | ({ type: 'slide' } & EndSlide)
  /** Another line the drop moves, as it will be drawn. */
  | { type: 'moved'; points: readonly Point[] }
) &
  OverlayItem;

/** What a drag would drop into (drawn from its own corner), the gap it
 *  would go into, or the bar where it stops. */
export type DropMarkItem = (
  | { type: 'drop'; id: string; box: Rect }
  | { type: 'insert' | 'stop'; from: Point; to: Point }
) &
  OverlayItem;

/** What is being placed or dragged in, drawn from its box's own corner
 *  and turned with it. */
export type GhostItem = Ghost & OverlayItem;

/** One region shown, drawn from its box's own corner. */
export type RegionItem = Omit<RegionMark, 'chip' | 'hovered'> &
  OverlayItem & {
    /** The chip, from the box's corner. */
    chip: Rect;
    /** The pointer is over the region or on its chip. */
    hovered: boolean;
    /** The view is too far out for the chip's words. */
    far: boolean;
  };

/** One handle a diagram kind shows by one of its things: a button
 *  (`run`) or a grip (`grip`), with its name aloud as `word`. */
export type KindHandleItem = KindHandleMark & OverlayItem & HandleState;

/** The words by the pointer, drawn about the pointer. */
export type HintItem = PointerHint & OverlayItem;

/** Where a long press took effect. */
export interface HoldRingItem extends OverlayItem {
  x: number;
  y: number;
  /** How long the ring shows, in milliseconds. */
  duration: number;
}

/** The item each overlay's look is given, by the overlay's name. */
export interface OverlayItems {
  selection: SelectionItem;
  selectedRow: SelectedRowItem;
  marquee: MarqueeItem;
  guides: GuideItem;
  resizeHandles: ResizeHandleItem;
  rotateHandle: RotateHandleItem;
  lineHandles: LineHandleItem;
  connectPoints: ConnectPointItem;
  connectPreview: ConnectPreviewItem;
  dropMarks: DropMarkItem;
  ghost: GhostItem;
  regions: RegionItem;
  kindHandles: KindHandleItem;
  hint: HintItem;
  holdRing: HoldRingItem;
}

/** An overlay whose look is drawn from records: every one but the text
 *  field, which is a field of the page's own. */
export type LookName = keyof OverlayItems & OverlayName;
