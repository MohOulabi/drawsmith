import { createConnect } from './connect';
import { createKindMove, type KindMoveGesture } from './kind-move';
import { createLabelDrag } from './label';
import { createLaneDrag } from './lane';
import { createMarquee } from './marquee';
import { createMove } from './move';
import { createPan } from './pan';
import { createPlace, type PlaceGesture } from './place';
import { createRegionChip } from './region';
import { createResize } from './resize';
import { createResizeSelection } from './resize-selection';
import { createRotate } from './rotate';
import { createStackDrag } from './stack';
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
  readonly kindMove: KindMoveGesture;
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
  // in that kind of diagram is theirs before it is a move. First among
  // them the moves a kind brings itself (`editing.moves`), which take a
  // press only on a thing one of them is for: a mind map's topic goes
  // under another, and a sequence diagram's messages and lifelines are
  // drawn and given their turns, by the moves their kinds bring. Then a
  // stack's, which gives a member another turn (its place is the
  // stack's), and a swimlane's, which moves a lane among its lanes.
  const kindMove = createKindMove(ctx);
  const kinds = [kindMove, createStackDrag(ctx), createLaneDrag(ctx)];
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
    kindMove,
  };
}
