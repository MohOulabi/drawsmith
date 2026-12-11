/* Who may turn. A node's `angle` is drawn only where nothing else decides
   how the node stands: layout, the scene, routing and the editor ask here,
   so a node is turned by one answer everywhere. */

import { normalAngle } from '../geometry/angle';
import type { Flips } from '../geometry/flip';
import type { HostLayouts } from '../parts/layouts';
import { type DocEditing, editingOf, editingReader } from './editing';
import { lockedBy } from './locked';
import { stackOf } from './stack';
import type { DiagramDoc, DiagramNode, Id } from './types';

/**
 * Why a node may not be turned, as a code a host turns into words:
 * - `off`: the host switched rotation off (the `rotate` ability).
 * - `sequence`: a sequence diagram, whose layout places every node.
 * - `mindmap`: a mind map or another radial layout, which places every
 *   node round its root.
 * - `host-layout`: a host's layout that sets every place itself
 *   (`editing.byPosition` false).
 * - `bar`: a fork or join bar.
 * - `stack`: a member of a stack, which the stack places.
 * - `locked`: a locked node, or one inside a locked group (`lockedBy`).
 * The list may grow: treat a code you do not know as "may not turn".
 */
export type TurnRefusal =
  | 'off'
  | 'sequence'
  | 'mindmap'
  | 'host-layout'
  | 'bar'
  | 'stack'
  | 'locked';

/* Why no node edited as `editing` says may turn, or null where one may. */
function ruleRefusal(editing: DocEditing): TurnRefusal | null {
  if (editing.drawnAs === 'sequence') return 'sequence';
  if (editing.drawnAs === 'mindmap') return 'mindmap';
  return editing.byPosition ? null : 'host-layout';
}

/* Why `node` may not turn by its shape, the rule that places it or a
   stack, or null where it may: the one answer `angleOf`, `mayTurn` and
   `turnRefusal` share. */
function shapeRefusal(
  doc: DiagramDoc,
  node: DiagramNode,
  host?: HostLayouts
): TurnRefusal | null {
  const whole = ruleRefusal(editingOf(doc, node.id, host));
  if (whole) return whole;
  if (node.shape === 'bar') return 'bar';
  return stackOf(doc, node.id) === undefined ? null : 'stack';
}

/**
 * Whether the canvas of `doc` places every node on it by its own rules,
 * so that no node of its own is turned: a sequence diagram, a mind map or
 * another radial layout, and a document laid out by a host's layout that
 * sets every place itself (`editing.byPosition` false). A tree, an org
 * chart among them, places its nodes only when it is laid out, and its
 * nodes turn. A region's members are its rule's to place: `mayTurn` asks
 * for each node. `host` gives the default layout the document takes when
 * it names none, and the host's layouts.
 */
export function placesOwnNodes(doc: DiagramDoc, host?: HostLayouts): boolean {
  return ruleRefusal(editingOf(doc, null, host)) !== null;
}

/**
 * How far `node` is drawn turned, in degrees clockwise from 0 up to but not
 * 360: its own `angle`, or 0 where the angle is ignored. It is ignored for
 * a member of a stack (kept, and drawn again once the node leaves), for a
 * fork or join `bar`, and for a node whose document or region places its
 * nodes itself (a mind map topic, a lifeline). Groups and frames are
 * never turned.
 * @internal
 */
export function angleOf(
  doc: DiagramDoc,
  node: DiagramNode,
  host?: HostLayouts
): number {
  if (node.angle === undefined || shapeRefusal(doc, node, host)) return 0;
  return ownAngle(doc, node);
}

/**
 * Whether `node` would be drawn turned if it were given an angle: false
 * wherever `angleOf` ignores one (a member of a stack, a fork or join
 * `bar`, a node a mind map or a sequence diagram places, as a document
 * or as a region). Locking and the host's
 * switch are the editor's to ask about, through `turnRefusal`.
 * @internal
 */
export function mayTurn(
  doc: DiagramDoc,
  node: DiagramNode,
  host?: HostLayouts
): boolean {
  return shapeRefusal(doc, node, host) === null;
}

/**
 * Why a person may not turn `node` of `doc`, or null where they may: the
 * host switched rotation off (`allowed` false, from the `rotate` ability),
 * the document or the region that holds the node places its nodes
 * itself, the node is a fork or join bar or a member of a stack, or it is
 * locked or inside a locked frame, asked in that order. `host` gives
 * the default layout and the host's layouts, as for `mayTurn`.
 */
export function turnRefusal(
  doc: DiagramDoc,
  node: DiagramNode,
  host?: HostLayouts,
  allowed = true
): TurnRefusal | null {
  if (!allowed) return 'off';
  return (
    shapeRefusal(doc, node, host) ??
    (node.locked || lockedBy(doc, node.id) !== undefined ? 'locked' : null)
  );
}

/* The angle a node is drawn at in a document that does not place its own
   nodes. */
function ownAngle(doc: DiagramDoc, node: DiagramNode): number {
  if (node.angle === undefined) return 0;
  const angle = normalAngle(node.angle);
  if (
    angle === 0 ||
    node.shape === 'bar' ||
    stackOf(doc, node.id) !== undefined
  )
    return 0;
  return angle;
}

/** `angleOf` for each of `nodes` (nodes of `doc`) that is turned, by id;
 *  empty when none is. The document is read once for all of them.
 *  @internal */
export function anglesOf(
  doc: DiagramDoc,
  nodes: readonly DiagramNode[],
  host?: HostLayouts
): Map<Id, number> {
  const out = new Map<string, number>();
  if (!nodes.some(n => n.angle !== undefined)) return out;
  const editing = editingReader(doc, host);
  for (const n of nodes) {
    if (n.angle === undefined || ruleRefusal(editing(n.id))) continue;
    const angle = ownAngle(doc, n);
    if (angle !== 0) out.set(n.id, angle);
  }
  return out;
}

/** What `flipOf` asks a shape: a shape registry, or anything that finds a
 *  definition by name and says whether it may be mirrored. @internal */
export interface FlipShapes {
  get(name: string | undefined): { readonly flips?: boolean };
}

/* Whether `node` shows nothing when mirrored but would have its lines'
   ends moved: words alone (`text`), an icon with its label under it
   (`icon`), a box with compartments, and a shape whose definition says
   `flips: false`. */
function shownUnmirrored(node: DiagramNode, shapes?: FlipShapes): boolean {
  return (
    node.shape === 'text' ||
    node.shape === 'icon' ||
    node.compartments !== undefined ||
    shapes?.get(node.shape).flips === false
  );
}

/**
 * Which ways `node` is drawn mirrored: its own `flipX` and `flipY`, or
 * undefined where it is mirrored neither way. The flags are ignored where
 * `angleOf` ignores an angle (a member of a stack, a fork or join bar, a
 * node whose document or region places its nodes itself), and for a node
 * that would show nothing mirrored: shape `text` or `icon`, a node with
 * compartments, and a shape whose definition in `shapes` says
 * `flips: false`. Groups and frames are never mirrored.
 * @internal
 */
export function flipOf(
  doc: DiagramDoc,
  node: DiagramNode,
  host?: HostLayouts,
  shapes?: FlipShapes
): Flips | undefined {
  if (node.flipX !== true && node.flipY !== true) return undefined;
  if (shapeRefusal(doc, node, host) || shownUnmirrored(node, shapes))
    return undefined;
  return ownFlips(node);
}

/**
 * Whether `node` would be drawn mirrored if it were given a flip: false
 * wherever `flipOf` ignores the flags (where `mayTurn` is false, and for a
 * node that shows nothing mirrored: shape `text` or `icon`, a node with
 * compartments, and a shape whose definition in `shapes` says
 * `flips: false`).
 * @internal
 */
export function mayFlip(
  doc: DiagramDoc,
  node: DiagramNode,
  host?: HostLayouts,
  shapes?: FlipShapes
): boolean {
  return (
    shapeRefusal(doc, node, host) === null && !shownUnmirrored(node, shapes)
  );
}

/* The flags `node` sets, as fields of their own. */
function ownFlips(node: DiagramNode): Flips {
  return {
    ...(node.flipX === true ? { flipX: true } : {}),
    ...(node.flipY === true ? { flipY: true } : {}),
  };
}

/** `flipOf` for each of `nodes` (nodes of `doc`) that is mirrored, by id;
 *  empty when none is. The document is read once for all of them.
 *  @internal */
export function flipsOf(
  doc: DiagramDoc,
  nodes: readonly DiagramNode[],
  host?: HostLayouts,
  shapes?: FlipShapes
): Map<Id, Flips> {
  const out = new Map<Id, Flips>();
  if (!nodes.some(n => n.flipX === true || n.flipY === true)) return out;
  const editing = editingReader(doc, host);
  for (const n of nodes) {
    if (n.flipX !== true && n.flipY !== true) continue;
    if (ruleRefusal(editing(n.id)) || n.shape === 'bar') continue;
    if (stackOf(doc, n.id) !== undefined || shownUnmirrored(n, shapes))
      continue;
    out.set(n.id, ownFlips(n));
  }
  return out;
}
