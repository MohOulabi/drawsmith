// A host's own element taking over a control the canvas draws: its press
// handed to the gesture behind that control (`EditorSession.begin`), or a
// command run frame by frame as one undo step (`EditorSession.live`).

import type { DiagramDoc, Id } from '@drawsmith/core';
import type { Command, CommandEntry } from '@drawsmith/core/edit';
import type { LiveEdit } from './gestures/types';
import type { HandleTarget } from './overlay';
import type { OverlayName } from './overlays';

/** What a host's element stands for, by the action it starts. An item a
 *  canvas component is given for that overlay fits as it is; `id` may be
 *  left out where the selection says it. */
export interface BeginItems {
  /** A resize handle (`n`, `ne` and so on) round the selected element, or
   *  round several selected. */
  resize: { readonly handle: string; readonly id?: Id | undefined };
  /** The handle that turns the one selected node. */
  rotate: { readonly id?: Id | undefined };
  /** A connection point of node `id`: a side or a port its shape names. */
  connect: { readonly id: Id; readonly port: string };
  /** An end of the selected line. */
  reconnect: {
    readonly end: 'from' | 'to';
    readonly id?: Id | undefined;
  };
  /** A bend of the selected line at `index`, or with `type: 'middle'`
   *  (or `middle: true`) the middle of the segment from point `index`. */
  bend: {
    readonly index: number;
    readonly type?: string | undefined;
    readonly middle?: boolean | undefined;
    readonly id?: Id | undefined;
  };
  /** A grip a diagram kind shows by its thing `id`, under its `name`: the
   *  kind's move it is the grip of. */
  move: { readonly id: Id; readonly name: string };
}

/** An action a host's element may start with `EditorSession.begin`. */
export type BeginAction = keyof BeginItems;

/** The overlay whose press each action stands in for. */
const OVERLAY_OF: { readonly [A in BeginAction]: OverlayName } = {
  resize: 'resizeHandles',
  rotate: 'rotateHandle',
  connect: 'connectPoints',
  reconnect: 'lineHandles',
  bend: 'lineHandles',
  move: 'kindHandles',
};

/** A press handed in: the handles it may be on, the first a gesture takes
 *  winning, and the overlay they belong to. */
export interface HandedPress {
  readonly targets: readonly HandleTarget[];
  readonly overlay: OverlayName;
}

/** The handles a press on a host's element for `action` stands for, with
 *  the selection filling in an id the item leaves out; null for an action
 *  there is none of. */
export function handedPress<A extends BeginAction>(
  action: A,
  item: BeginItems[A],
  doc: DiagramDoc,
  selection: readonly Id[]
): HandedPress | null {
  const given = (item as { id?: Id | undefined }).id;
  const ids = given === undefined ? selection : [given];
  const lines = ids.filter(id => doc.edges.some(e => e.id === id));
  let targets: HandleTarget[];
  switch (action) {
    case 'resize': {
      const { handle } = item as BeginItems['resize'];
      targets = ids.map(id => ({
        kind: 'handle',
        id,
        handle: handle as Extract<HandleTarget, { kind: 'handle' }>['handle'],
      }));
      break;
    }
    case 'rotate':
      targets = ids.map(id => ({ kind: 'rotate', id }));
      break;
    case 'connect': {
      const { id, port } = item as BeginItems['connect'];
      targets = [{ kind: 'port', id, port }];
      break;
    }
    case 'reconnect': {
      const { end } = item as BeginItems['reconnect'];
      targets = lines.map(id => ({ kind: 'end', id, end }));
      break;
    }
    case 'bend': {
      const bend = item as BeginItems['bend'];
      const { index } = bend;
      const middle = bend.type === 'middle' || bend.middle === true;
      targets = lines.map(id => ({ kind: 'bend', id, index, middle }));
      break;
    }
    case 'move': {
      const { id, name } = item as BeginItems['move'];
      targets = [{ kind: 'kindHandle', id, name }];
      break;
    }
    default:
      return null;
  }
  return targets.length > 0 ? { targets, overlay: OVERLAY_OF[action] } : null;
}

/** A command run a frame at a time by a host's own control
 *  (`EditorSession.live`): the picture follows each `update` at once, and
 *  it ends as one undo step or as if it never happened. */
export interface LiveCommand<A = unknown> {
  /** True until it is committed or cancelled. */
  readonly open: boolean;
  /** Runs the command once more with `args`, on the document as it is
   *  now: give each frame the whole change from where it began (the box
   *  `resize` ends at), not the step since the last. */
  update(args: A): void;
  /** Routes lines exactly, draws the whole scene once and makes every
   *  update one undo step. */
  commit(): void;
  /** Takes every update back. */
  cancel(): void;
}

/** The public face of a live edit running `entry`. */
export function liveCommand<A>(
  edit: LiveEdit,
  entry: CommandEntry
): LiveCommand<A> {
  return {
    get open() {
      return edit.open;
    },
    update(args) {
      edit.run(entry.run as Command<A>, args);
    },
    commit: () => edit.commit(),
    cancel: () => edit.cancel(),
  };
}
