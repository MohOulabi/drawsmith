// Adding a node connected to another: by a key (the `addConnectedNode`
// command run through the session, which is also how an extension answers
// a click on a connection point), and by a line dropped on empty canvas,
// which asks a host what to make there. Each is one `addConnectedNode`,
// one undo step; the new node is selected, brought into view when it
// landed outside it, and its text field opened once the picture that draws
// it is shown.
//
// A click on a connection point makes nothing by itself: it is reported,
// only while someone listens (`PortClickRequest`), and where a click would
// put a copy is worked out for the ghost only while a listener asked for
// it.
//
// Which points the line uses. A point a command names is used. A key names only a
// side: the line leaves by its middle, or else by a point the shape names
// on that side, whichever `canConnect` allows first. It arrives at the
// middle of the facing side of the new node, or else at a point its shape
// names on that side, the same way, so a host whose lines must run from
// an output to an input (the workflow example) gets them where they may
// go. When every way is refused nothing is made and the first reason is
// said, as a refused drop says it.

import type {
  DiagramDoc,
  DiagramNode,
  Id,
  Point,
  PortName,
  Rect,
  ShapeRegistry,
  Side,
} from '@drawsmith/core';
import { flipOf } from '@drawsmith/core/document';
import {
  type AddConnectedNodeArgs,
  addConnectedNode,
  type ConnectionEnd,
  connectedNodePlan,
  contextFor,
  type DiagramStore,
  isSide,
  policyRefusal,
} from '@drawsmith/core/edit';
import {
  facingSide,
  mirroredPath,
  mirrorSide,
  pageToContent,
} from '@drawsmith/core/svg';
import type { Labels } from '../labels';
import { shapeBoxes } from './boxes';
import type { ConnectionRefusal } from './connection-refusal';
import { portPlaces } from './gestures/ports';
import { type NodeSpec, specSize } from './node-spec';
import type { Ghost } from './overlay';
import type { MeasureNode, Picture } from './picture';
import { ownFrame, sideFacing, sideOf } from './sides';

/**
 * A line drawn from a node was dropped on empty canvas, and the session
 * asks a host what node to make there. A host answers with `complete`, or
 * lets it go with `cancel`; meanwhile the line stays drawn to the drop
 * point. A press on the canvas lets it go too.
 */
export interface NewNodeRequest {
  /** Where the line was dropped on screen, in client pixels. */
  readonly client: Point;
  /** The same point in canvas units. */
  readonly at: Point;
  /** The end the line was drawn from: the node, and the side or named
   *  point it leaves by (none when it was drawn from the node's body). */
  readonly from: ConnectionEnd;
  /** What drew the line: a mouse or pen, or a finger. */
  readonly input: 'pointer' | 'touch';
  /** Makes `node` with its middle on the drop point and connects the line
   *  to it, as one undo step, selected with its text field open. False
   *  when nothing was made: `canConnect` refused it (the reason is said)
   *  or the request was already answered. */
  complete(node: NodeSpec): boolean;
  /** Lets the request go: nothing changes and the line goes. */
  cancel(): void;
}

/**
 * A click, or a tap, on a node's connection point, for a host to answer:
 * `connectedCopy` answers it by adding a connected copy of the node on that
 * side. Raised once the press has ended, so a listener may perform a
 * command at once, and only while someone listens; every listener is
 * told, so two that each add a node make two.
 */
export interface PortClickRequest {
  /** The node and the point clicked: a side, or a port its shape names. */
  readonly from: ConnectionEnd;
  /** The side the point is on (for a named port, the side it faces). */
  readonly side: Side;
  /** Where it was on screen, in client pixels. */
  readonly client: Point;
  /** The same point in canvas units. */
  readonly at: Point;
  /** A mouse or pen, or a finger. */
  readonly input: 'pointer' | 'touch';
}

/** How a listener for clicks on connection points listens. */
export interface PortClickOptions {
  /** While the pointer is on a connection point, show where a connected
   *  copy of the node would go (`Overlay.ghost`). Absent: no ghost. */
  ghost?: boolean | undefined;
}

/** What to add, as the session's ways of adding it say it. */
export interface ConnectedAsk {
  /** The node to connect from. */
  from: Id;
  /** The point pressed or drawn from: a side or a port the shape names. */
  port?: string | undefined;
  /** The side to add beyond, when no point was named (a key). */
  side?: Side | undefined;
  /** The node to make. Absent: a copy of `from`. */
  node?: NodeSpec | undefined;
  /** Where its middle goes. Absent: beyond the side. */
  at?: Point | undefined;
  /** Points a host named itself, used as they are. */
  fromPort?: PortName | undefined;
  toPort?: PortName | undefined;
}

/** What `createConnectedNodes` needs of the session. */
export interface ConnectedDeps {
  store: DiagramStore;
  shapes(): ShapeRegistry;
  picture(): Picture | null;
  measureNode: MeasureNode;
  labels(): Labels;
  refuse(refusal: ConnectionRefusal): void;
  announce(text: string): void;
  /** Brings a box into view when it is out of it, by the walk's glide. */
  reveal(box: Rect): void;
  /** Opens the text field of node `id`, with `typed` in place of its
   *  text when a key started it. */
  openField(id: Id, typed?: string): boolean;
  /** Says that what the session hands out changed. */
  changed(): void;
}

/** Adding connected nodes, as the session keeps it. */
export interface ConnectedNodes {
  /** Adds a node as `ask` says; its id, or null when nothing was made. */
  add(ask: ConnectedAsk): Id | null;
  /** Where a connected copy from point `port` of `from` would go, as a
   *  ghost; null when it would make nothing, and null, with nothing
   *  worked out, unless a listener for clicks asked for the ghost. */
  ghost(from: Id, port: string): Ghost | null;
  /** Tells whoever listens of a click on point `port` of `from`; false,
   *  and nothing is told, when nobody listens. */
  click(ask: Omit<PortClickRequest, 'side'>): boolean;
  /** Listens for clicks on connection points. */
  listenClicks(
    listener: (request: PortClickRequest) => void,
    options?: PortClickOptions
  ): () => void;
  /** Raises a request for what to make at a drop; null, and nothing is
   *  raised, when no host listens. `closed` is called once it is answered
   *  or let go. */
  request(
    ask: Omit<NewNodeRequest, 'complete' | 'cancel'>,
    closed: () => void
  ): NewNodeRequest | null;
  /** The request raised and not answered yet. */
  get(): NewNodeRequest | null;
  /** Lets the open request go. */
  cancel(): void;
  /** Listens for requests; while anyone does, a drop on empty canvas
   *  raises one. */
  listen(listener: (request: NewNodeRequest) => void): () => void;
  /** Says a host answers requests it reads itself, until the function
   *  given back is called; while one does, a drop on empty canvas raises
   *  one. */
  answer(): () => void;
  /** A new picture is shown: the node just added is named now. */
  shown(): void;
  /** Names node or frame `id`, just added some other way, once a picture
   *  draws it, with `typed` as its first text when a key added it. */
  name(id: Id, typed?: string): void;
}

const FACING: Record<Side, Side> = {
  top: 'bottom',
  right: 'left',
  bottom: 'top',
  left: 'right',
};

/** The named points of `node` drawn at `box` that face `side`. */
function namedOn(
  shapes: ShapeRegistry,
  node: DiagramNode,
  box: Rect,
  side: Side
): string[] {
  return portPlaces(shapes, node, box, 0)
    .filter(p => !isSide(p.port) && sideOf(p.out) === side)
    .map(p => p.port);
}

export function createConnectedNodes(deps: ConnectedDeps): ConnectedNodes {
  const { store } = deps;
  /** The node just added, to name once a picture draws it, and the key
   *  that added it when one did. */
  let naming: Id | null = null;
  let namingTyped: string | undefined;
  let open: { request: NewNodeRequest; closed: () => void } | null = null;
  const listeners = new Set<(request: NewNodeRequest) => void>();
  /** How many hosts answer requests they read themselves. */
  let answering = 0;
  /** Listeners for clicks on points, each with whether it wants the
   *  ghost. */
  const clickListeners = new Map<
    (request: PortClickRequest) => void,
    boolean
  >();
  let ghostKey = '';
  let ghostWas: Ghost | null = null;

  /** The arguments to try, in order, and the plan of the first. */
  function choices(ask: ConnectedAsk): {
    doc: DiagramDoc;
    tries: AddConnectedNodeArgs[];
  } | null {
    const p = deps.picture();
    const st = store.getState();
    const doc = st.doc;
    const src = doc.nodes.find(n => n.id === ask.from);
    const box = p?.node(ask.from);
    if (!p || !src || !box) return null;
    const shapes = deps.shapes();
    // Sides and points are the node's own: on a mirrored or turned node
    // they are read on its box before mirroring and turning, and the new
    // node goes beyond the page side its own side is now drawn on.
    const own = ownFrame(box);
    const named =
      ask.port !== undefined && !isSide(ask.port)
        ? portPlaces(shapes, src, own, 0).find(q => q.port === ask.port)
        : undefined;
    const side: Side =
      ask.side ??
      (isSide(ask.port)
        ? ask.port
        : named
          ? sideOf(named.out)
          : ask.at
            ? sideOf(sideFacing(own, pageToContent(box, box, ask.at)).out)
            : 'right');
    const beyond = facingSide(mirrorSide(side, box), box.angle);
    const base: AddConnectedNodeArgs = {
      side: beyond,
      id: ask.from,
      boxes: shapeBoxes(p.geometry),
      ...(ask.node
        ? {
            node: ask.node,
            ...(ask.node.w === undefined || ask.node.h === undefined
              ? { size: specSize(deps.measureNode, deps.shapes(), ask.node) }
              : {}),
          }
        : {}),
      ...(ask.at ? { at: ask.at } : {}),
    };
    const froms: (PortName | undefined)[] =
      ask.fromPort !== undefined
        ? [ask.fromPort]
        : ask.port !== undefined
          ? [ask.port]
          : [side, ...namedOn(shapes, src, own, side)];
    const ctx = contextFor(doc, {
      selection: st.selection,
      policy: st.policy,
      layouts: st.layouts,
      defaultLayout: st.defaultLayout,
      kinds: st.kinds,
    });
    const plan = connectedNodePlan(ctx, base);
    if (!plan) return null;
    let tos: (PortName | undefined)[] = [ask.toPort];
    if (ask.toPort === undefined) {
      const facing = FACING[beyond];
      const made = plan.node as DiagramNode;
      const w = made.w ?? base.size?.w ?? box.w;
      const h = made.h ?? base.size?.h ?? box.h;
      tos = [
        facing,
        ...namedOn(
          shapes,
          made,
          { x: made.x ?? 0, y: made.y ?? 0, w, h },
          facing
        ),
      ];
    }
    const tries: AddConnectedNodeArgs[] = [];
    for (const f of froms)
      for (const t of tos)
        tries.push({
          ...base,
          ...(f === undefined ? {} : { fromPort: f }),
          ...(t === undefined ? {} : { toPort: t }),
        });
    return { doc, tries };
  }

  /** The first of `tries` the policy lets through, else the first reason
   *  `canConnect` gave, else nothing. */
  function chosen(
    doc: DiagramDoc,
    tries: AddConnectedNodeArgs[]
  ): AddConnectedNodeArgs | ConnectionRefusal | null {
    const st = store.getState();
    const ctx = contextFor(doc, {
      selection: st.selection,
      policy: st.policy,
      layouts: st.layouts,
      defaultLayout: st.defaultLayout,
      kinds: st.kinds,
    });
    let first: ConnectionRefusal | null = null;
    for (const args of tries) {
      const no = policyRefusal(ctx, addConnectedNode, args);
      if (!no) return args;
      if (no.by !== 'canConnect') return null;
      first ??= { from: no.from, to: no.to, reason: no.reason };
    }
    return first;
  }

  function add(ask: ConnectedAsk): Id | null {
    const c = choices(ask);
    if (!c) return null;
    const pick = chosen(c.doc, c.tries);
    if (!pick) return null;
    if (!('side' in pick)) {
      deps.refuse(pick);
      return null;
    }
    const out = store.run(addConnectedNode, pick);
    if (!out.ok || !out.changed) return null;
    const id = store.getState().selection[0] ?? null;
    if (id === null) return null;
    naming = id;
    namingTyped = undefined;
    const made = store.getState().doc.nodes.find(n => n.id === id);
    const l = deps.labels();
    deps.announce(l.added(l.shape(made?.shape ?? 'rect')));
    return id;
  }

  function close(): void {
    const was = open;
    if (!was) return;
    open = null;
    was.closed();
    deps.changed();
  }

  /** The side of `box` point `port` of `node` is on: the node's own side,
   *  as its port names read. */
  function sideOfPort(node: DiagramNode, box: Rect, port: string): Side {
    if (isSide(port)) return port;
    const named = portPlaces(deps.shapes(), node, ownFrame(box), 0).find(
      q => q.port === port
    );
    return named ? sideOf(named.out) : 'right';
  }

  return {
    add,
    click(ask) {
      if (clickListeners.size === 0) return false;
      const p = deps.picture();
      const node = store.getState().doc.nodes.find(n => n.id === ask.from.id);
      const box = p?.node(ask.from.id);
      if (!node || !box) return false;
      const request: PortClickRequest = Object.freeze({
        from: ask.from,
        side: sideOfPort(node, box, ask.from.port ?? 'right'),
        client: ask.client,
        at: ask.at,
        input: ask.input,
      });
      for (const fn of [...clickListeners.keys()]) fn(request);
      return true;
    },
    listenClicks(listener, options) {
      clickListeners.set(listener, options?.ghost === true);
      deps.changed();
      return () => {
        if (!clickListeners.delete(listener)) return;
        deps.changed();
      };
    },
    ghost(from, port) {
      let wanted = false;
      for (const g of clickListeners.values()) wanted ||= g;
      if (!wanted) return null;
      const p = deps.picture();
      const st = store.getState();
      const key = `${from}\n${port}\n${p?.version}\n${st.version}`;
      if (key === ghostKey) return ghostWas;
      ghostKey = key;
      ghostWas = null;
      const c = choices({ from, port });
      const pick = c && chosen(c.doc, c.tries);
      if (!c || !pick || !('side' in pick)) return null;
      const plan = connectedNodePlan(
        contextFor(c.doc, {
          selection: st.selection,
          policy: st.policy,
          layouts: st.layouts,
          defaultLayout: st.defaultLayout,
          kinds: st.kinds,
        }),
        pick
      );
      if (!plan) return null;
      const n = plan.node as DiagramNode;
      // A node of a tree has no size of its own; it is drawn about the
      // size of the one it comes from.
      const own = pick.boxes?.[from];
      const w = n.w ?? own?.w ?? 0;
      const h = n.h ?? own?.h ?? 0;
      const shapes = deps.shapes();
      ghostWas = {
        box: { x: n.x ?? 0, y: n.y ?? 0, w, h },
        d: mirroredPath(
          shapes.get(n.shape).outline(w, h, n),
          w,
          h,
          flipOf(c.doc, n, st, shapes)
        ),
      };
      return ghostWas;
    },
    request(ask, closed) {
      if (listeners.size === 0 && answering === 0) return null;
      close();
      const request: NewNodeRequest = Object.freeze({
        ...ask,
        complete(node: NodeSpec) {
          if (open?.request !== request) return false;
          close();
          return (
            add({
              from: ask.from.id,
              port: ask.from.port,
              node,
              at: ask.at,
            }) !== null
          );
        },
        cancel() {
          if (open?.request === request) close();
        },
      });
      open = { request, closed };
      deps.changed();
      for (const fn of [...listeners]) fn(request);
      return request;
    },
    get: () => open?.request ?? null,
    cancel: close,
    listen(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    answer() {
      answering++;
      let done = false;
      return () => {
        if (done) return;
        done = true;
        answering--;
      };
    },
    shown() {
      const id = naming;
      const p = deps.picture();
      if (id === null || !p) return;
      // A frame being named has a box and no node box.
      const box = p.node(id) ?? p.box(id);
      if (!box) return;
      naming = null;
      const sel = store.getState().selection;
      if (sel.length !== 1 || sel[0] !== id) return;
      deps.reveal({ x: box.x, y: box.y, w: box.w, h: box.h });
      deps.openField(id, namingTyped);
    },
    name(id, typed) {
      naming = id;
      namingTyped = typed;
    },
  };
}
