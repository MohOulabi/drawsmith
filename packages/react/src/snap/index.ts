/* Snapping and smart guides for an editor, over plain boxes with no idea
   of documents: a moving set lines up with the edges and centres of the
   boxes that stay, matches the gaps between neighbours, or falls on a grid;
   a resized edge does the same; a dragged edge end attaches to the nearest
   port. Each answer carries the guides to draw. See snap.ts for the rules
   where snaps compete. */

export { snapPort } from './port';
export { createSnap } from './snap';
export type {
  AlignGuide,
  GapGuide,
  PortSnap,
  SnapAxis,
  SnapBox,
  SnapGap,
  SnapGuide,
  SnapHandle,
  SnapKind,
  SnapMove,
  SnapOptions,
  SnapPoint,
  SnapPort,
  Snapper,
  SnapRect,
  SnapRef,
  SnapResize,
  SnapSessionOptions,
  SnapSide,
} from './types';
