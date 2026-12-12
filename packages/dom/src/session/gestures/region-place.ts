// What a node put down at a point becomes: inside a region whose rule
// places every member it is what that rule makes of it (a child topic of
// a mind map, a lifeline at its turn in a sequence diagram, as their
// kinds say, a member a host's layout places), and anywhere else a free
// node where it is put.
// The place gesture and the text tool share it.

import type { Id, Landing, Point } from '@drawsmith/core';
import { editingOf } from '@drawsmith/core/document';
import { addNode, lookup, type NodeContent } from '@drawsmith/core/edit';
import {
  type KindPlace,
  kindContext,
  kindPlaceIn,
  runLanding,
} from '../kind-landing';
import type { GestureContext } from './types';

/**
 * Adds `node` put down at `point` inside the region of the picture under
 * it whose rule places every member, as that rule's own model of editing
 * says: where a kind says what adding there does (`editing.add`, as a
 * mind map makes it a child of the nearest topic and a sequence diagram
 * a lifeline at the turn it falls in), that, and nothing where its
 * landing runs nothing; under any other rule a member it places, with no
 * place. Gives the new node's id, null when nothing was
 * added, and undefined outside every such region, where the node is
 * taken where it is put.
 */
export function addInRegion(
  ctx: GestureContext,
  node: NodeContent,
  point: Point
): Id | null | undefined {
  const store = ctx.store;
  const picture = ctx.picture();
  // A kind that says where a new node lands is asked first.
  const own = addLandingAt(ctx, node, point);
  if (own) return landed(ctx, own);
  const st = store.getState();
  const region = picture?.regionUnder(point);
  const found = region === undefined ? undefined : lookup(st.doc, region);
  const rule = found?.kind === 'group' ? found.el.layout?.name : undefined;
  const model = region === undefined ? editingOf(st.doc, null, st).model : rule;
  if (model === null || model === undefined) return undefined;
  if (region === undefined) return undefined;
  const out = store.run(addNode, { node: { ...node, group: region } });
  return out.ok && out.changed ? (store.getState().selection[0] ?? null) : null;
}

/**
 * Adds the first node of a document that holds none, as the kind the
 * whole document is edited by says (`editing.add`, asked with nothing
 * there). Gives the new node's id, and null when the kind says nothing
 * or nothing was added.
 */
export function addFirst(ctx: GestureContext): Id | null {
  const own = addLanding(ctx, null, {}, { x: 0, y: 0 });
  return own ? landed(ctx, own) : null;
}

/** Whether a typed character would add the first node of the document:
 *  it holds none, and its kind says what adding there runs. */
export function addsFirst(ctx: GestureContext): boolean {
  if (ctx.store.getState().doc.nodes.length > 0) return false;
  return addLanding(ctx, null, {}, { x: 0, y: 0 })?.landing.run !== undefined;
}

type Found = { place: KindPlace; landing: Landing };

/** Runs what a kind said of a node added, and gives the node's id. */
function landed(ctx: GestureContext, own: Found): Id | null {
  const before = ctx.store.getState().doc;
  runLanding(ctx, own.place, own.landing, []);
  const after = ctx.store.getState();
  return after.doc === before ? null : (after.selection[0] ?? null);
}

/**
 * What the kind of the unit under `point` says of a node added there
 * (`editing.add`): the unit and its landing. Undefined where no unit of a
 * kind that says so is under the point, and where it gives no landing,
 * so the node is added as a member the kind's layout places.
 */
export function addLandingAt(
  ctx: GestureContext,
  node: NodeContent,
  point: Point
): Found | undefined {
  return addLanding(
    ctx,
    ctx.picture()?.regionUnder(point) ?? null,
    node,
    point
  );
}

function addLanding(
  ctx: GestureContext,
  region: Id | null,
  node: NodeContent,
  point: Point
): Found | undefined {
  const doc = ctx.store.getState().doc;
  const place = kindPlaceIn(ctx, doc, region);
  const add = place?.kind.editing?.add;
  if (!place || !add) return undefined;
  const kctx = kindContext(ctx, place, doc, undefined, undefined, true);
  if (!kctx) return undefined;
  try {
    const landing = add(
      kctx,
      { ...node },
      {
        at: point,
        by: { x: 0, y: 0 },
        pull: false,
        reach: 0,
        px: 1 / ctx.view.zoom(),
      }
    );
    return landing ? { place, landing } : undefined;
  } catch {
    return undefined;
  }
}
