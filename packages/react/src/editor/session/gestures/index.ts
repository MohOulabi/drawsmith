import { createConnect } from './connect';
import { createLabelDrag } from './label';
import { createMarquee } from './marquee';
import { createMove } from './move';
import { createPan } from './pan';
import { createPlace } from './place';
import { createReparent } from './reparent';
import { createResize } from './resize';
import { createResizeSelection } from './resize-selection';
import { createTextEdit } from './text';
import type { GestureFactory } from './types';
import { createWaypoints } from './waypoints';

export type {
  GestureContext,
  GestureFactory,
  LiveEdit,
  PointerInput,
  PressInput,
  SessionGesture,
  Target,
} from './types';

/** The session's gestures, in the order a press is offered to them: the
 *  first that takes it runs it. */
export const GESTURES: readonly GestureFactory[] = [
  // First: a press while a field is open ends the edit before any other
  // gesture reads the document, then goes on to them.
  createTextEdit,
  createPan,
  createResize,
  // One box of handles round several selected; one element's handles
  // are the gesture before's.
  createResizeSelection,
  // Before moving, so a press on a handle of the selected edge bends it
  // rather than starting a move; its handles also win over the edge's
  // body in `targetAt`, as every handle does.
  createWaypoints,
  // Before moving, so a press on a line's middle label drags the label
  // once it moves; a click still selects the line.
  createLabelDrag,
  // Before moving: in a mind map, whose places are the layout's, a drag
  // takes a topic under another.
  createReparent,
  createMove,
  createMarquee,
  createConnect,
  createPlace,
];
