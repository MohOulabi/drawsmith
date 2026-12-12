/* Styling the selection from the toolbar: one patch, applied to each
   selected element where its fields make sense. */

import type {
  Align,
  ArrowHead,
  Color,
  DashStyle,
  DiagramDoc,
  EdgeJumps,
  FontName,
  FontWeight,
  GradientDirection,
  IconPlace,
  Id,
  MessageType,
  Padding,
  Routing,
  ShapeName,
  VAlign,
} from '../model/types';
import type { Op } from '../ops/types';
import type { TargetArgs } from './elements';
import { childrenOf, isLocked, lookup, targets } from './model';
import type { Command } from './types';

/** A style change. A field left out is left alone; `null` clears the field,
 *  so the default applies again. */
export interface StylePatch {
  /** Accent colour of nodes and frames, line colour of edges. */
  color?: Color | null;
  /** Fill of nodes and frames. */
  fill?: Color | null;
  /** The colour a node's or frame's fill fades into (`style.gradient`).
   *  Null: one colour. */
  gradient?: Color | null;
  /** The side a gradient runs to (`style.gradientDirection`). Null: to
   *  the bottom. */
  gradientDirection?: GradientDirection | null;
  /** Text colour. */
  textColor?: Color | null;
  /** The ground an edge's labels sit on (`style.labelFill`). Null: the
   *  theme's. Nodes and frames take none. */
  labelFill?: Color | null;
  /** How an edge is drawn where it crosses a line painted before it
   *  (`style.jumps`). Null: the theme's. Nodes and frames take none. */
  jumps?: EdgeJumps | null;
  /** Outline or line thickness. */
  strokeWidth?: number | null;
  /** Corner radius of nodes and frames. */
  radius?: number | null;
  /** How opaque the element is drawn, from 0 to 1. */
  opacity?: number | null;
  /** The shadow under nodes and frames, by the name the theme gives it.
   *  Edges take none. */
  shadow?: string | null;
  /** Label inset of nodes. */
  padding?: number | Padding | null;
  /** Label font. */
  font?: FontName | null;
  /** Label font size. */
  fontSize?: number | null;
  /** Label font weight. */
  fontWeight?: FontWeight | null;
  /** The whole label slanted. */
  italic?: boolean | null;
  /** The whole label underlined. */
  underline?: boolean | null;
  /** The whole label with a line through it. */
  strikethrough?: boolean | null;
  /** Node shape. Lifelines keep theirs, and no node becomes one, because a
   *  lifeline carries messages; the parts of a sequence diagram (a
   *  fragment, and a bar or a note that names a lifeline or spans
   *  messages) keep theirs too, because their shape says what they are. A
   *  new shape clears an explicit height, so the node fits its new shape. */
  shape?: ShapeName;
  /** Node icon. */
  icon?: string | null;
  /** Colour of a node's icon. Null: the node's colour. */
  iconColor?: Color | null;
  /** Side of a node's icon. Null: the theme's. */
  iconSize?: number | null;
  /** Where a node's icon stands by its label. Null: above it. */
  iconPlace?: IconPlace | null;
  /** Flow edge routing. */
  routing?: Routing | null;
  /** Edge marker at the `from` end. */
  fromHead?: ArrowHead | null;
  /** Edge marker at the `to` end. */
  toHead?: ArrowHead | null;
  /** Dashed: an edge's line, or a node's or frame's outline
   *  (`style.dash`). */
  dash?: boolean | null;
  /** How a dashed line or outline is broken (`dashStyle`, on an edge
   *  itself and under a node's or frame's `style`). Null: dashed. */
  dashStyle?: DashStyle | null;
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
  'opacity',
  'font',
  'fontSize',
  'fontWeight',
  'italic',
  'underline',
  'strikethrough',
] as const;
const STYLE_KEYS = {
  node: [
    ...SHARED,
    'fill',
    'gradient',
    'gradientDirection',
    'radius',
    'shadow',
    'padding',
    'dash',
    'dashStyle',
  ],
  group: [
    ...SHARED,
    'fill',
    'gradient',
    'gradientDirection',
    'radius',
    'shadow',
    'dash',
    'dashStyle',
  ],
  edge: [...SHARED, 'labelFill', 'jumps'],
} as const;

/** Where a node's label sits and how its icon is drawn: set by
 *  `styleSelection`, not part of the look `elementStyle` copies. */
const PLACE = ['align', 'valign', 'iconColor', 'iconSize', 'iconPlace'];

type Fields = Record<string, unknown>;

/** The fields of an edge's own (not under `style`) that make its look. */
const EDGE_LOOK = ['fromHead', 'toHead', 'dash', 'dashStyle'] as const;

/**
 * The elements a style change on `ids` reaches, each once, in the order
 * met: a node, an edge or a frame stands for itself (a frame has its own
 * border, fill and title, and what it holds is left alone), while a group
 * that is not drawn has no look of its own and stands for what it holds,
 * frames inside it standing for themselves again. Elements `skip` says
 * yes to are left out, and a skipped group passes nothing on; the commands
 * skip locked elements. A host that wants a frame's members styled too
 * names them.
 */
export function styleReach(
  doc: DiagramDoc,
  ids: readonly Id[],
  skip: (id: Id) => boolean = () => false
): Id[] {
  const out: Id[] = [];
  const seen = new Set<Id>();
  const visit = (id: Id) => {
    if (seen.has(id)) return;
    seen.add(id);
    const found = lookup(doc, id);
    if (!found || skip(id)) return;
    if (found.kind === 'group' && found.el.frame === false)
      for (const c of childrenOf(doc, id)) visit(c);
    else out.push(id);
  };
  for (const id of ids) visit(id);
  return out;
}

/**
 * The look of one element as a patch that gives another element the same
 * look: every field its kind takes, with `null` for those it leaves to
 * the theme, so pasting it clears what the source does not set. A node's
 * shape and icon and a message's kind say what something is rather than
 * how it looks, so they are left out. Null when `id` names nothing, or a
 * group that is not drawn, which has no look of its own.
 */
export function elementStyle(doc: DiagramDoc, id: Id): StylePatch | null {
  const found = lookup(doc, id);
  if (!found) return null;
  if (found.kind === 'group' && found.el.frame === false) return null;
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

/** Whether a node keeps its shape whatever a style asks: a lifeline, a
 *  fragment, and a bar or a note tied to a lifeline or to messages. */
function keepsShape(el: Fields): boolean {
  return (
    el.shape === 'lifeline' ||
    el.shape === 'fragment' ||
    el.lifeline !== undefined ||
    el.messageRange !== undefined
  );
}

/**
 * Styles elements, or the selection, as `styleReach` reaches them: a frame
 * alone, a group that is not drawn through everything in it, as selecting
 * such a group stands for its contents. Locked elements are left as they
 * are, and a locked group passes nothing on.
 */
export const styleSelection: Command<StyleArgs> = (ctx, args) => {
  const s = args.style as Fields;
  const ops: Op[] = [];
  const reach = styleReach(ctx.doc, targets(ctx, args.ids), id =>
    isLocked(ctx, id)
  );
  for (const id of reach) {
    const found = lookup(ctx.doc, id);
    if (!found) continue;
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
        !keepsShape(el)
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
      change('dashStyle', s.dashStyle, el.dashStyle);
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
