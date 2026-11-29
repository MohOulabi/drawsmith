// What a node put down at a point becomes: inside a region whose rule
// places every member it is what that rule makes of it (a child topic of
// a mind map, a lifeline at its turn in a sequence diagram, a member a
// host's layout places), and anywhere else a free node where it is put.
// The place gesture and the text tool share it.

import type { DiagramDoc, Id, Point } from '@drawsmith/core';
import {
  addChild,
  addNode,
  type DiagramStore,
  editingOf,
  lookup,
  type NodeContent,
} from '@drawsmith/core/edit';
import { regionOf } from '@drawsmith/core/svg';
import type { Picture } from '../picture';

/**
 * Adds `node` put down at `point` inside the region of `picture` under it
 * whose rule places every member, as that rule's own model of editing
 * says: in a mind map a child topic of the topic it is on or nearest,
 * the line Tab makes; in a sequence diagram a lifeline at the turn among
 * the lifelines it falls in; under a host's layout a member it places,
 * with no place. A document whose own rule seats and that has no node yet
 * (an empty mind map) is asked as a whole. Gives the new node's id, null
 * when nothing was added, and undefined outside every such region, where
 * the node is taken where it is put.
 */
export function addInRegion(
  store: DiagramStore,
  picture: Picture | null,
  node: NodeContent,
  point: Point
): Id | null | undefined {
  const st = store.getState();
  const region = picture?.regionUnder(point);
  const found = region === undefined ? undefined : lookup(st.doc, region);
  const rule = found?.kind === 'group' ? found.el.layout?.name : undefined;
  const model =
    region === undefined
      ? editingOf(st.doc, null, st).model
      : rule === 'radial'
        ? 'mindmap'
        : rule;
  if (model === null || model === undefined) return undefined;
  if (region === undefined && model !== 'mindmap' && model !== 'sequence')
    return undefined;
  const into = region === undefined ? {} : { group: region };
  const topic =
    model === 'mindmap' && picture
      ? nearestTopic(picture, region, point)
      : undefined;
  const out =
    model === 'mindmap' && (topic !== undefined || region === undefined)
      ? store.run(addChild, {
          ...(topic !== undefined ? { id: topic } : {}),
          node,
        })
      : model === 'sequence'
        ? store.run(addNode, {
            node: { ...node, ...into, shape: 'lifeline' },
            ...(picture
              ? { index: lifelineTurn(st.doc, picture, region, point) }
              : {}),
          })
        : store.run(addNode, { node: { ...node, ...into } });
  return out.ok && out.changed ? (store.getState().selection[0] ?? null) : null;
}

/** The topic of a mind map nearest `point` as drawn, among the members of
 *  the region `region` (the canvas's own nodes when undefined): the one it
 *  is on, else the one whose box is closest; undefined in an empty map. */
function nearestTopic(
  picture: Picture,
  region: Id | undefined,
  point: Point
): Id | undefined {
  let best: Id | undefined;
  let far = Number.POSITIVE_INFINITY;
  const doc = picture.doc;
  for (const n of doc.nodes) {
    const b = picture.box(n.id);
    if (!b || n.hidden || regionOf(doc, n.id)?.id !== region) continue;
    const dx = Math.max(b.x - point.x, 0, point.x - (b.x + b.w));
    const dy = Math.max(b.y - point.y, 0, point.y - (b.y + b.h));
    const d = dx * dx + dy * dy;
    if (d < far) {
      far = d;
      best = n.id;
    }
  }
  return best;
}

/** The turn among the lifelines of the region `region` (the canvas's own
 *  when undefined) that `point` falls in: before the first lifeline drawn
 *  past it in reading order (to its right, or to its left in a right to
 *  left diagram), else after the last. One added since the picture was
 *  drawn is passed over. */
function lifelineTurn(
  doc: DiagramDoc,
  picture: Picture,
  region: Id | undefined,
  point: Point
): number {
  const group = region === undefined ? undefined : lookup(doc, region);
  const way =
    group?.kind === 'group'
      ? (group.el.layout?.direction ?? doc.direction)
      : doc.direction;
  const rtl = way === 'RL';
  const lifelines = doc.nodes.filter(
    n => n.shape === 'lifeline' && regionOf(doc, n.id)?.id === region
  );
  const past = lifelines.findIndex(n => {
    const b = picture.box(n.id);
    if (!b) return false;
    const middle = b.x + b.w / 2;
    return rtl ? middle < point.x : middle > point.x;
  });
  return past < 0 ? lifelines.length : past;
}
