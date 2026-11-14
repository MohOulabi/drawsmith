// Adding a node connected to another: by a click on one of its connection
// points, by a key (the `addConnectedNode` command run through the
// session), and by a line dropped on empty canvas, which asks a host what
// to make there. Each is one `addConnectedNode`, one undo step; the new
// node is selected, brought into view when it landed outside it, and its
// text field opened once the picture that draws it is shown.
//
// Which points the line uses. A click names its point. A key names only a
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
import {
  type AddConnectedNodeArgs,
  addConnectedNode,
  type ConnectionEnd,
  connectedNodePlan,
  contextFor,
  type DiagramStore,
  policyRefusal,
} from '@drawsmith/core/edit';
import type { Labels } from '../labels';
import type { ConnectionRefusal } from './connection-refusal';
import { portPlaces, sideFacing } from './gestures/connect';
import type { NodeSpec } from './gestures/place';
import type { Ghost } from './overlay';
import type { MeasureNode, Picture } from './picture';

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
  /** Opens the text field of node `id`. */
  openField(id: Id): boolean;
  /** Says that what the session hands out changed. */
  changed(): void;
}

/** Adding connected nodes, as the session keeps it. */
export interface ConnectedNodes {
  /** Adds a node as `ask` says; its id, or null when nothing was made. */
  add(ask: ConnectedAsk): Id | null;
  /** Where a click on point `port` of `from` would put the node, as a
   *  ghost; null when the click would make nothing. */
  ghost(from: Id, port: string): Ghost | null;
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
  /** A new picture is shown: the node just added is named now. */
  shown(): void;
}

const SIDES: readonly string[] = ['top', 'right', 'bottom', 'left'];

const FACING: Record<Side, Side> = {
  top: 'bottom',
  right: 'left',
  bottom: 'top',
  left: 'right',
};

/** The side a way out points along. */
function sideOf(out: Point): Side {
  if (Math.abs(out.x) >= Math.abs(out.y)) return out.x >= 0 ? 'right' : 'left';
  return out.y >= 0 ? 'bottom' : 'top';
}

/** The named points of `node` drawn at `box` that face `side`. */
function namedOn(
  shapes: ShapeRegistry,
  node: DiagramNode,
  box: Rect,
  side: Side
): string[] {
  return portPlaces(shapes, node, box, 0)
    .filter(p => !SIDES.includes(p.port) && sideOf(p.out) === side)
    .map(p => p.port);
}

export function createConnectedNodes(deps: ConnectedDeps): ConnectedNodes {
  const { store } = deps;
  /** The node just added, to name once a picture draws it. */
  let naming: Id | null = null;
  let open: { request: NewNodeRequest; closed: () => void } | null = null;
  const listeners = new Set<(request: NewNodeRequest) => void>();
  let ghostKey = '';
  let ghostWas: Ghost | null = null;

  /** Every drawn node and frame box. */
  function boxesOf(p: Picture): Record<Id, Rect> {
    const out: Record<Id, Rect> = {};
    for (const b of [...p.geometry.nodes, ...p.geometry.groups])
      out[b.id] = { x: b.x, y: b.y, w: b.w, h: b.h };
    return out;
  }

  /** The size a spec with none of its own will be drawn at. */
  function sizeOf(spec: NodeSpec): { w: number; h: number } {
    const measured = deps.measureNode({ id: '', ...spec })?.size;
    const shape = deps.shapes().get(spec.shape).size;
    return {
      w: spec.w ?? measured?.w ?? shape.w,
      h: spec.h ?? measured?.h ?? shape.h,
    };
  }

  /** The arguments to try, in order, and the plan of the first. */
  function choices(ask: ConnectedAsk): {
    doc: DiagramDoc;
    tries: AddConnectedNodeArgs[];
  } | null {
    const p = deps.picture();
    const st = store.getState();
    const doc = st.doc;
    const src = doc.nodes.find(n => n.id === ask.from);
    const box = p?.editable ? p.node(ask.from) : undefined;
    if (!p || !src || !box) return null;
    const shapes = deps.shapes();
    const named =
      ask.port !== undefined && !SIDES.includes(ask.port)
        ? portPlaces(shapes, src, box, 0).find(q => q.port === ask.port)
        : undefined;
    const side: Side =
      ask.side ??
      (ask.port !== undefined && SIDES.includes(ask.port)
        ? (ask.port as Side)
        : named
          ? sideOf(named.out)
          : ask.at
            ? sideOf(sideFacing(box, ask.at).out)
            : 'right');
    const base: AddConnectedNodeArgs = {
      side,
      id: ask.from,
      boxes: boxesOf(p),
      ...(ask.node
        ? {
            node: ask.node,
            ...(ask.node.w === undefined || ask.node.h === undefined
              ? { size: sizeOf(ask.node) }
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
          : [side, ...namedOn(shapes, src, box, side)];
    const ctx = contextFor(doc, { selection: st.selection, policy: st.policy });
    const plan = connectedNodePlan(ctx, base);
    if (!plan) return null;
    let tos: (PortName | undefined)[] = [ask.toPort];
    if (ask.toPort === undefined) {
      const facing = FACING[side];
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
    const ctx = contextFor(doc, { selection: st.selection, policy: st.policy });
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

  return {
    add,
    ghost(from, port) {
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
        contextFor(c.doc, { selection: st.selection, policy: st.policy }),
        pick
      );
      if (!plan) return null;
      const n = plan.node as DiagramNode;
      const w = n.w ?? 0;
      const h = n.h ?? 0;
      ghostWas = {
        box: { x: n.x ?? 0, y: n.y ?? 0, w, h },
        d: deps.shapes().get(n.shape).outline(w, h, n),
      };
      return ghostWas;
    },
    request(ask, closed) {
      if (listeners.size === 0) return null;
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
    shown() {
      const id = naming;
      const p = deps.picture();
      if (id === null || !p) return;
      const box = p.node(id);
      if (!box) return;
      naming = null;
      const sel = store.getState().selection;
      if (sel.length !== 1 || sel[0] !== id) return;
      deps.reveal({ x: box.x, y: box.y, w: box.w, h: box.h });
      deps.openField(id);
    },
  };
}
