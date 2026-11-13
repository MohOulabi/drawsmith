/* Styling the selection from the toolbar: one patch, applied to each
   selected element where its fields make sense. */

import type {
  Align,
  ArrowHead,
  Color,
  DiagramDoc,
  FontName,
  FontWeight,
  Id,
  MessageType,
  Padding,
  Routing,
  ShapeName,
  VAlign,
} from '../model/types';
import type { Op } from '../ops/types';
import type { TargetArgs } from './elements';
import { isLocked, lookup, targets, withDescendants } from './model';
import type { Command } from './types';

/** A style change. A field left out is left alone; `null` clears the field,
 *  so the default applies again. */
export interface StylePatch {
  /** Accent colour of nodes and frames, line colour of edges. */
  color?: Color | null;
  /** Fill of nodes and frames. */
  fill?: Color | null;
  /** Text colour. */
  textColor?: Color | null;
  /** Outline or line thickness. */
  strokeWidth?: number | null;
  /** Corner radius of nodes and frames. */
  radius?: number | null;
  /** Label inset of nodes. */
  padding?: number | Padding | null;
  /** Label font. */
  font?: FontName | null;
  /** Label font size. */
  fontSize?: number | null;
  /** Label font weight. */
  fontWeight?: FontWeight | null;
  /** Node shape. Lifelines keep theirs, and no node becomes one, because a
   *  lifeline carries messages. A new shape clears an explicit height, so
   *  the node fits its new shape. */
  shape?: ShapeName;
  /** Node icon. */
  icon?: string | null;
  /** Flow edge routing. */
  routing?: Routing | null;
  /** Edge marker at the `from` end. */
  fromHead?: ArrowHead | null;
  /** Edge marker at the `to` end. */
  toHead?: ArrowHead | null;
  /** Dashed edge line. */
  dash?: boolean | null;
  /** Message kind. It sets the default marker and dash, so a new kind
   *  clears the message's own `toHead` and `dash` unless this patch sets
   *  them. */
  messageType?: MessageType | null;
  /** Horizontal alignment of node labels. */
  align?: Align | null;
  /** Vertical alignment of node labels. */
  valign?: VAlign | null;
  /** A node's link (`DiagramNode.link`). It is not part of a look, so
   *  `elementStyle` leaves it out, as it leaves out alignment. A link the
   *  document would not keep (see `isUsableLink`) is refused with the
   *  rest of the batch. */
  link?: string | null;
}

/** Arguments of `styleSelection`. */
export interface StyleArgs extends TargetArgs {
  /** The change. */
  style: StylePatch;
}

const SHARED = [
  'color',
  'textColor',
  'strokeWidth',
  'font',
  'fontSize',
  'fontWeight',
] as const;
const STYLE_KEYS = {
  node: [...SHARED, 'fill', 'radius', 'padding'],
  group: [...SHARED, 'fill', 'radius'],
  edge: SHARED,
} as const;

/** Where a node's label sits: set by `styleSelection`, not part of the
 *  look `elementStyle` copies. */
const PLACE = ['align', 'valign'];

type Fields = Record<string, unknown>;

/** The fields of an edge's own (not under `style`) that make its look. */
const EDGE_LOOK = ['fromHead', 'toHead', 'dash'] as const;

/**
 * The look of one element as a patch that gives another element the same
 * look: every field its kind takes, with `null` for those it leaves to
 * the theme, so pasting it clears what the source does not set. A node's
 * shape and icon and a message's kind say what something is rather than
 * how it looks, so they are left out. Null when `id` names nothing.
 */
export function elementStyle(doc: DiagramDoc, id: Id): StylePatch | null {
  const found = lookup(doc, id);
  if (!found) return null;
  const el = found.el as unknown as Fields;
  const style = (el.style ?? {}) as Fields;
  const out: Fields = {};
  for (const key of STYLE_KEYS[found.kind]) out[key] = style[key] ?? null;
  if (found.kind === 'edge') {
    if (el.variant !== 'message') out.routing = el.routing ?? null;
    for (const key of EDGE_LOOK) out[key] = el[key] ?? null;
  }
  return out as StylePatch;
}

/**
 * Styles elements, or the selection. A group passes the change on to
 * everything in it, as selecting a group stands for its contents. Locked
 * elements are left as they are.
 */
export const styleSelection: Command<StyleArgs> = (ctx, args) => {
  const s = args.style as Fields;
  const ops: Op[] = [];
  for (const id of withDescendants(ctx.doc, targets(ctx, args.ids))) {
    const found = lookup(ctx.doc, id);
    if (!found || isLocked(ctx, id)) continue;
    const el = found.el as unknown as Fields;
    const style = (el.style ?? {}) as Fields;
    const set: Fields = {};
    const unset: string[] = [];
    const change = (key: string, value: unknown, now: unknown) => {
      if (value === undefined || value === now) return;
      if (value === null) {
        if (now !== undefined) unset.push(key);
      } else set[key] = value;
    };
    const styleSet: Fields = {};
    const keys: readonly string[] = STYLE_KEYS[found.kind];
    for (const key of found.kind === 'node' ? [...keys, ...PLACE] : keys)
      if (s[key] !== undefined && s[key] !== style[key]) {
        if (s[key] !== null) styleSet[key] = s[key];
        else if (style[key] !== undefined) unset.push(`style.${key}`);
      }
    if (Object.keys(styleSet).length > 0) set.style = styleSet;
    if (found.kind === 'node') {
      const shape = args.style.shape;
      if (
        shape !== undefined &&
        shape !== el.shape &&
        shape !== 'lifeline' &&
        el.shape !== 'lifeline'
      ) {
        set.shape = shape;
        if (el.h !== undefined) unset.push('h');
      }
      change('icon', s.icon, el.icon);
      change('link', s.link, el.link);
    } else if (found.kind === 'edge') {
      const message = el.variant === 'message';
      if (!message) change('routing', s.routing, el.routing);
      change('fromHead', s.fromHead, el.fromHead);
      change('toHead', s.toHead, el.toHead);
      change('dash', s.dash, el.dash);
      if (message && s.messageType !== undefined) {
        const before = unset.length + Object.keys(set).length;
        change('messageType', s.messageType, el.messageType);
        if (unset.length + Object.keys(set).length > before)
          for (const key of ['toHead', 'dash'])
            if (s[key] === undefined && el[key] !== undefined) unset.push(key);
      }
    }
    if (Object.keys(set).length === 0 && unset.length === 0) continue;
    const op: Op = { op: 'update', id };
    if (unset.length > 0) op.unset = unset;
    if (Object.keys(set).length > 0) op.set = set;
    ops.push(op);
  }
  return { ops };
};
