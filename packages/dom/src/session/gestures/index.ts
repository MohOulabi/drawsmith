import { createConnect } from './connect';
import { createLabelDrag } from './label';
import { createLaneDrag } from './lane';
import { createMarquee } from './marquee';
import { createMove } from './move';
import { createPan } from './pan';
import { createPlace, type PlaceGesture } from './place';
import { createRegionChip } from './region';
import { createReparent } from './reparent';
import { createResize } from './resize';
import { createResizeSelection } from './resize-selection';
import { createRotate } from './rotate';
import { createSequenceDrag } from './sequence';
import { createStackDrag } from './stack';
import { createTailDrag } from './tail';
import { createTextEdit, type TextGesture } from './text';
import type { GestureContext, SessionGesture } from './types';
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

/** The session's gestures: in `list`, the order a press is offered to
 *  them (the first that takes it runs it), and by name those the session
 *  itself drives. */
export interface SessionGestures {
  readonly list: readonly SessionGesture[];
  readonly text: TextGesture;
  readonly place: PlaceGesture;
  readonly marquee: SessionGesture;
}

/** Makes the session's gestures over `ctx`, in the order of `list`. */
export function createGestures(ctx: GestureContext): SessionGestures {
  // First: a press while a field is open ends the edit before any other
  // gesture reads the document, then goes on to them.
  const text = createTextEdit(ctx);
  const pan = createPan(ctx);
  // A region's chip, which stands outside its box and selects and moves
  // it: its hit is asked before the handles and the diagram's.
  const region = createRegionChip(ctx);
  // Before resizing, so the handle that turns the one selected node is
  // asked first; it gives way to a resize handle whose middle is nearer.
  const rotate = createRotate(ctx);
  const resize = createResize(ctx);
  // The handle at the end of a selected lifeline's tail, before the
  // sequence diagram's own drag, which draws a message from the tail.
  const tail = createTailDrag(ctx);
  // One box of handles round several selected; one element's handles
  // are the gesture before's.
  const resizeSelection = createResizeSelection(ctx);
  // Before moving, so a press on a handle of the selected edge bends it
  // rather than starting a move; its handles also win over the edge's
  // body in `targetAt`, as every handle does.
  const waypoints = createWaypoints(ctx);
  // Before moving, so a press on a line's middle label drags the label
  // once it moves; a click still selects the line.
  const label = createLabelDrag(ctx);
  // A diagram kind's own gestures go here, just before moving, so a drag
  // in that kind of diagram is theirs before it is a move: today the mind
  // map's, which takes a topic under another (its places are the
  // layout's), a stack's, which gives a member another turn (its place
  // is the stack's), and a sequence diagram's, which draws and reorders
  // messages and lifelines (their places are the layout's), and a
  // swimlane's, which moves a lane among its lanes. Gestures for other
  // kinds are added beside them.
  const kinds = [
    createReparent(ctx),
    createStackDrag(ctx),
    createSequenceDrag(ctx),
    createLaneDrag(ctx),
  ];
  const move = createMove(ctx);
  const marquee = createMarquee(ctx);
  const connect = createConnect(ctx);
  const place = createPlace(ctx);
  return {
    list: [
      text,
      pan,
      region,
      rotate,
      resize,
      tail,
      resizeSelection,
      waypoints,
      label,
      ...kinds,
      move,
      marquee,
      connect,
      place,
    ],
    text,
    place,
    marquee,
  };
}
