/* Icons a document carries (`DiagramDoc.icons`): giving nodes one, keeping
   each glyph once, and taking them along with copied nodes. */

import { DOC_ICON_PREFIX, LIMITS } from '../model/constants';
import type {
  DiagramDoc,
  DiagramNode,
  DocIcon,
  IconPath,
} from '../model/types';
import type { Op } from '../ops/types';
import type { TargetArgs } from './elements';
import { isLocked, lookup, targets } from './model';
import { styleReach } from './style';
import type { Command } from './types';

/** An icon to keep in a document: a glyph as `DocIcon` holds it, before
 *  it has an id. */
export type DocIconContent = Omit<DocIcon, 'id'>;

/** Arguments of `setDocIcon`. */
export interface SetDocIconArgs extends TargetArgs {
  /** The glyph to keep in the document and draw on the nodes. */
  icon: DocIconContent;
}

/** `icon` with its fields in one order and nothing else, so equal glyphs
 *  are written, compared and named alike. */
function plain(icon: DocIconContent): DocIconContent {
  const out: DocIconContent = {
    viewBox: [...icon.viewBox] as DocIcon['viewBox'],
    paths: icon.paths.map(p => {
      const path: IconPath = { d: p.d, paint: p.paint };
      if (p.strokeWidth !== undefined) path.strokeWidth = p.strokeWidth;
      if (p.fillRule !== undefined) path.fillRule = p.fillRule;
      if (p.color !== undefined) path.color = p.color;
      return path;
    }),
  };
  if (icon.colors === 'keep') out.colors = 'keep';
  return out;
}

/** A name for `text` made from its characters: the same text gives the
 *  same name in every engine. Two 32 bit sums, written in base 36. */
function nameOf(text: string): string {
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b + c, 0x85ebca6b) ^ (b >>> 13);
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

/** The name a node's `icon` takes to draw the document's icon `id`. */
export function docIconName(id: string): string {
  return DOC_ICON_PREFIX + id;
}

/** The document icons the given nodes draw, in the document's order. */
function iconsUsed(
  doc: DiagramDoc,
  nodes: readonly DiagramNode[]
): readonly DocIcon[] {
  const all = doc.icons;
  if (!all || all.length === 0) return [];
  const names = new Set(nodes.map(n => n.icon));
  return all.filter(icon => names.has(docIconName(icon.id)));
}

/**
 * Where `icon` is kept in `icons`: the id of an equal glyph already there,
 * else an id for it, which is `wish` when no icon has that, else one made
 * from its content, with `-2`, `-3` and so on in the rare case that
 * another glyph has it.
 */
function place(
  icons: readonly DocIcon[],
  icon: DocIconContent,
  wish?: string
): { id: string; kept: boolean } {
  const text = JSON.stringify(icon);
  const ids = new Set<string>();
  for (const there of icons) {
    const { id, ...content } = there;
    if (JSON.stringify(plain(content)) === text) return { id, kept: true };
    ids.add(id);
  }
  if (wish !== undefined && !ids.has(wish)) return { id: wish, kept: false };
  const base = nameOf(text);
  let id = base;
  for (let n = 2; ids.has(id); n++) id = `${base}-${n}`;
  return { id, kept: false };
}

/** The `document` op that leaves the document carrying `icons`, or none
 *  when it already does. */
function writeIcons(doc: DiagramDoc, icons: readonly DocIcon[]): Op[] {
  const now = doc.icons ?? [];
  if (now.length === icons.length && now.every((icon, i) => icon === icons[i]))
    return [];
  return [
    icons.length === 0
      ? { op: 'document', unset: ['icons'] }
      : { op: 'document', set: { icons: [...icons] } },
  ];
}

/**
 * Keeps a glyph in the document and draws it on nodes, or on the selected
 * ones, as `styleReach` reaches them, as one step. A glyph the document
 * already carries is not kept twice, and icons no node draws any more are
 * taken out of the document. Locked nodes are left as they are. Nothing
 * changes when no node is reached, or when the document would carry more
 * than `LIMITS.docIcons` icons.
 */
export const setDocIcon: Command<SetDocIconArgs> = (ctx, args) => {
  const icon = plain(args.icon);
  const reach = new Set(
    styleReach(ctx.doc, targets(ctx, args.ids), id => isLocked(ctx, id)).filter(
      id => lookup(ctx.doc, id)?.kind === 'node'
    )
  );
  if (reach.size === 0) return { ops: [] };
  const { id, kept } = place(ctx.doc.icons ?? [], icon);
  const name = docIconName(id);
  const ops: Op[] = [];
  const after: DiagramNode[] = [];
  for (const node of ctx.doc.nodes) {
    if (!reach.has(node.id) || node.icon === name) after.push(node);
    else {
      after.push({ ...node, icon: name });
      ops.push({ op: 'update', id: node.id, set: { icon: name } });
    }
  }
  const all = kept
    ? (ctx.doc.icons ?? [])
    : [...(ctx.doc.icons ?? []), { id, ...icon }];
  const used = iconsUsed({ ...ctx.doc, icons: all }, after);
  if (used.length > LIMITS.docIcons) return { ops: [] };
  return { ops: [...writeIcons(ctx.doc, used), ...ops] };
};

/** The document icons a copy of `nodes` takes with it. @internal */
export function copiedIcons(
  doc: DiagramDoc,
  nodes: readonly DiagramNode[]
): readonly DocIcon[] {
  return iconsUsed(doc, nodes);
}

/**
 * What pasting nodes that draw `icons` does to a document: the op that
 * adds the glyphs it lacks, and the name each pasted node's icon takes
 * where the document already has another glyph under that id. Icons past
 * `LIMITS.docIcons` are not added. @internal
 */
export function pastedIcons(
  doc: DiagramDoc,
  icons: readonly DocIcon[]
): { ops: Op[]; rename(icon: string | undefined): string | undefined } {
  const all = [...(doc.icons ?? [])];
  const names = new Map<string, string>();
  for (const given of icons) {
    const { id: was, ...content } = given;
    const { id, kept } = place(all, plain(content), was);
    if (!kept) {
      if (all.length >= LIMITS.docIcons) continue;
      all.push({ id, ...plain(content) });
    }
    if (id !== was) names.set(docIconName(was), docIconName(id));
  }
  return {
    ops: all.length === (doc.icons ?? []).length ? [] : writeIcons(doc, all),
    rename: icon => (icon === undefined ? icon : (names.get(icon) ?? icon)),
  };
}
