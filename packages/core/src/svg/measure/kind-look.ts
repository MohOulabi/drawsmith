/* What a host's kinds say their nodes look like (`Kind.look`), asked once
   for each node of each unit before anything is measured. Measuring
   sizes a node as its look says and keeps the look with the node's text,
   which is what the scene draws from, so the two read one answer. */

import type { Kind } from '../../kinds/kind';
import type { KindLook } from '../../kinds/look';
import { regionsOf } from '../../model/region';
import { innerDoc } from '../../model/region-doc';
import type { DiagramDoc, DiagramNode, Direction, Id } from '../../model/types';
import { DEFAULT_THEME, type Theme } from '../../theme/theme';

/** What a kind's `look` reads: the unit a node stands in, as the
 *  document holds it. Nothing is drawn yet where it is asked, since the
 *  answer decides the node's size. */
export interface KindLookContext {
  /** The unit's own document: its members and the lines it owns. */
  readonly doc: DiagramDoc;
  /** The theme in force, for a look that takes its sizes or colours from
   *  it. */
  readonly theme: Theme;
  /** The direction the unit is drawn in. */
  readonly direction: Direction;
  /** An object of the look's own, the same for every node of one unit
   *  in one measuring and empty at its start: where a look keeps what it
   *  worked out once for the whole unit, as each node's place in a
   *  tree. */
  readonly memo: Record<string, unknown>;
}

const NONE: ReadonlyMap<Id, KindLook> = new Map();
const PLAIN: KindLook = Object.freeze({});

/** What `kind` says of `node`, or the node as it is when it says
 *  nothing, throws or answers with anything but an object. */
function ask(kind: Kind, node: DiagramNode, ctx: KindLookContext): KindLook {
  try {
    const look = (
      kind.look as
        | ((node: DiagramNode, ctx: KindLookContext) => KindLook | undefined)
        | undefined
    )?.(node, ctx);
    return look && typeof look === 'object' ? look : PLAIN;
  } catch {
    return PLAIN;
  }
}

/** What reading the looks of one unit needs of it. */
function contextOf(unit: DiagramDoc, theme: Theme): KindLookContext {
  return { doc: unit, theme, direction: unit.direction ?? 'TB', memo: {} };
}

/**
 * The look of every node of `doc` that stands in a unit of a kind with a
 * `look`: a whole document of the kind, or a region whose rule names it.
 * A node of such a unit is always in the answer, with an empty look when
 * its kind says nothing of it, so whatever asks knows the look is the
 * kind's to give. Empty when no kind given has a `look`.
 * @internal
 */
export function kindLooks(
  doc: DiagramDoc,
  kinds: readonly Kind[] | undefined,
  theme: Theme
): ReadonlyMap<Id, KindLook> {
  const looking = kinds?.filter(k => typeof k.look === 'function');
  if (!looking?.length) return NONE;
  const plan = regionsOf(doc);
  const out = new Map<Id, KindLook>();
  for (const r of [plan.root, ...plan.regions]) {
    const name = r.group ? r.rule : doc.kind;
    const kind = looking.find(k => k.name === name);
    if (!kind) continue;
    const unit = innerDoc(doc, r.group?.id ?? null);
    if (!unit) continue;
    const ctx = contextOf(unit, theme);
    for (const n of r.nodes) out.set(n.id, ask(kind, n, ctx));
  }
  return out.size > 0 ? out : NONE;
}

/**
 * The look of `node` as it would be in `doc`, where it stands in a unit
 * of a kind with a `look`: for a node measured on its own, changed from
 * the one the document holds or not in it yet. Undefined where no kind
 * gives its look.
 * @internal
 */
export function kindLookOf(
  doc: DiagramDoc,
  node: DiagramNode,
  kinds: readonly Kind[] | undefined,
  theme: Theme = DEFAULT_THEME
): KindLook | undefined {
  return lookAndKind(doc, node, kinds, theme)?.look;
}

/**
 * Whether the shape of `node` is its kind's look's to give, so choosing
 * one would change nothing drawn: its kind's look gives it a shape, and
 * the kind does not say `editing.reshape`. False for a node no kind with
 * a look holds.
 * @internal
 */
export function shapeByKind(
  doc: DiagramDoc,
  node: DiagramNode,
  kinds: readonly Kind[] | undefined
): boolean {
  const found = lookAndKind(doc, node, kinds, DEFAULT_THEME);
  return (
    found !== undefined &&
    found.look.shape !== undefined &&
    found.kind.editing?.reshape !== true
  );
}

function lookAndKind(
  doc: DiagramDoc,
  node: DiagramNode,
  kinds: readonly Kind[] | undefined,
  theme: Theme
): { kind: Kind; look: KindLook } | undefined {
  const looking = kinds?.filter(k => typeof k.look === 'function');
  if (!looking?.length) return undefined;
  const plan = regionsOf(doc);
  // By the group it names, so a node not in the document yet is read
  // where it is about to stand.
  const g = node.group;
  const r =
    (g === undefined ? undefined : (plan.byId.get(g) ?? plan.at.get(g))) ??
    plan.root;
  const name = r.group ? r.rule : doc.kind;
  const kind = looking.find(k => k.name === name);
  const unit = kind ? innerDoc(doc, r.group?.id ?? null) : undefined;
  if (!kind || !unit) return undefined;
  return { kind, look: ask(kind, node, contextOf(unit, theme)) };
}
