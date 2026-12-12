/**
 * The v1 document as `zod/mini` schemas: the first, per-field pass of
 * `validateDoc`. Cross-references (unique ids, edge ends, groups, lifelines,
 * nesting cycles) and field pairings are checked by the second pass in
 * `structure.ts`, because they need the whole document.
 *
 * Every object is strict: an unknown key is an issue, never silently dropped.
 * Where a failure should report a specific issue code, the schema's `error`
 * is that code, and `toIssues` turns it back into a code and a message.
 */

import * as z from 'zod/mini';

import {
  ALIGNS,
  ARROW_HEADS,
  BUILTIN_KINDS,
  BUILTIN_LAYOUTS,
  BUILTIN_SHAPES,
  DASH_STYLES,
  DIRECTIONS,
  EDGE_JUMPS,
  EDGE_VARIANTS,
  FONT_KEYS,
  FONT_WEIGHTS,
  GRADIENT_DIRECTIONS,
  GROUP_LAYOUTS,
  ICON_PLACES,
  LIMITS,
  LOOP_SIDES,
  MESSAGE_TYPES,
  NOTE_SIDES,
  PALETTE_KEYS,
  RAIL_STYLES,
  ROUTINGS,
  SCHEMA_VERSION,
  SIDES,
  STACK_AXES,
  VALIGNS,
} from '../model/constants';
import type {
  ArrowHead,
  Color,
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  DocIcon,
  EdgeStyle,
  FontName,
  GroupLayout,
  GroupLayoutName,
  GroupStyle,
  IconPath,
  KindName,
  LayoutName,
  Meta,
  NodeStyle,
  Notation,
  Padding,
  PortName,
  ShapeName,
  TextRun,
} from '../model/types';
import { checkMeta } from './meta';
import {
  CUSTOM_NAME_RE,
  DOC_ICON_ID_RE,
  FONT_FAMILY_RE,
  HEX_COLOR_RE,
  ICON_PATH_RE,
  ICON_RE,
  LINK_RE,
  NOTATION_RE,
  PORT_NAME_RE,
  SHADOW_RE,
} from './patterns';

// ------------------------------------------------------------ primitives ---

const text = z.string().check(z.maxLength(LIMITS.textLength));

export const IdSchema: z.ZodMiniType<string> = z
  .string()
  .check(z.minLength(1), z.maxLength(LIMITS.idLength));

const coordinate = z
  .number()
  .check(z.gte(-LIMITS.coordinate), z.lte(LIMITS.coordinate));
const size = z.number().check(z.gt(0), z.lte(LIMITS.size));
const inset = z.number().check(z.gte(0), z.lte(LIMITS.inset));
const messageIndex = z.int().check(z.gte(0), z.lte(LIMITS.messageIndex));
/** How far along something, from 0 to 1. */
const fraction = z.number().check(z.gte(0), z.lte(1));

export const ColorSchema: z.ZodMiniType<Color> = z.union(
  [
    z.enum(PALETTE_KEYS),
    z
      .string()
      .check(
        z.regex(HEX_COLOR_RE, { error: 'invalid-color' })
      ) as unknown as z.ZodMiniType<`#${string}`>,
  ],
  { error: 'invalid-color' }
);

export const ShapeSchema: z.ZodMiniType<ShapeName> = z.union(
  [
    z.enum(BUILTIN_SHAPES),
    z
      .string()
      .check(
        z.regex(CUSTOM_NAME_RE, { error: 'invalid-shape' })
      ) as unknown as z.ZodMiniType<`custom:${string}`>,
  ],
  { error: 'invalid-shape' }
);

export const KindSchema: z.ZodMiniType<KindName> = z.union(
  [
    z.enum(BUILTIN_KINDS),
    z
      .string()
      .check(
        z.regex(CUSTOM_NAME_RE, { error: 'invalid-kind' })
      ) as unknown as z.ZodMiniType<`custom:${string}`>,
  ],
  { error: 'invalid-kind' }
);

export const LayoutSchema: z.ZodMiniType<LayoutName> = z.union(
  [
    z.enum(BUILTIN_LAYOUTS),
    z
      .string()
      .check(
        z.regex(CUSTOM_NAME_RE, { error: 'invalid-layout' })
      ) as unknown as z.ZodMiniType<`custom:${string}`>,
  ],
  { error: 'invalid-layout' }
);

export const FontSchema: z.ZodMiniType<FontName> = z.union(
  [
    z.enum(FONT_KEYS),
    z.string().check(z.regex(FONT_FAMILY_RE, { error: 'invalid-font' })),
  ],
  { error: 'invalid-font' }
);

export const PortSchema: z.ZodMiniType<PortName> = z.union(
  [
    z.enum(SIDES),
    z
      .string()
      .check(
        z.maxLength(LIMITS.portNameLength),
        z.regex(PORT_NAME_RE, { error: 'invalid-port' })
      ),
  ],
  { error: 'invalid-port' }
);

const fontWeight = z.literal(FONT_WEIGHTS);
const icon = z.string().check(z.regex(ICON_RE, { error: 'invalid-icon' }));
const shadowName = z
  .string()
  .check(z.maxLength(LIMITS.shadowNameLength), z.regex(SHADOW_RE));
const link = z
  .string()
  .check(
    z.maxLength(LIMITS.linkLength),
    z.regex(LINK_RE, { error: 'invalid-link' })
  );

/** `meta`: checked by hand (see `meta.ts`), so that hostile nesting cannot
 *  overflow the stack and every problem gets its own path. */
export const MetaSchema: z.ZodMiniType<Meta> = z
  .custom<Meta>(() => true)
  .check(ctx => {
    for (const p of checkMeta(ctx.value)) {
      ctx.issues.push({
        code: 'custom',
        input: ctx.value,
        path: p.path,
        message: p.message,
        params: { code: p.code },
      });
    }
  });

export const ArrowHeadSchema: z.ZodMiniType<ArrowHead> = z.enum(ARROW_HEADS);

export const PointSchema: z.ZodMiniType<{ x: number; y: number }> =
  z.strictObject({ x: coordinate, y: coordinate });

// ---------------------------------------------------------------- styles ---

export const PaddingSchema: z.ZodMiniType<Padding> = z.strictObject({
  t: z.optional(inset),
  r: z.optional(inset),
  b: z.optional(inset),
  l: z.optional(inset),
});

export const NodeStyleSchema: z.ZodMiniType<NodeStyle> = z.strictObject({
  color: z.optional(ColorSchema),
  fill: z.optional(ColorSchema),
  gradient: z.optional(ColorSchema),
  gradientDirection: z.optional(z.enum(GRADIENT_DIRECTIONS)),
  textColor: z.optional(ColorSchema),
  strokeWidth: z.optional(
    z.number().check(z.gte(0), z.lte(LIMITS.strokeWidth))
  ),
  dash: z.optional(z.boolean()),
  dashStyle: z.optional(z.enum(DASH_STYLES)),
  radius: z.optional(inset),
  opacity: z.optional(fraction),
  shadow: z.optional(shadowName),
  padding: z.optional(z.union([inset, PaddingSchema])),
  align: z.optional(z.enum(ALIGNS)),
  valign: z.optional(z.enum(VALIGNS)),
  font: z.optional(FontSchema),
  fontSize: z.optional(z.number().check(z.gt(0), z.lte(LIMITS.fontSize))),
  fontWeight: z.optional(fontWeight),
  italic: z.optional(z.boolean()),
  underline: z.optional(z.boolean()),
  strikethrough: z.optional(z.boolean()),
  iconColor: z.optional(ColorSchema),
  iconSize: z.optional(z.number().check(z.gt(0), z.lte(LIMITS.inset))),
  iconGap: z.optional(inset),
  iconPlace: z.optional(z.enum(ICON_PLACES)),
});

export const EdgeStyleSchema: z.ZodMiniType<EdgeStyle> = z.strictObject({
  color: z.optional(ColorSchema),
  strokeWidth: z.optional(z.number().check(z.gt(0), z.lte(LIMITS.strokeWidth))),
  opacity: z.optional(fraction),
  textColor: z.optional(ColorSchema),
  labelFill: z.optional(ColorSchema),
  jumps: z.optional(z.enum(EDGE_JUMPS)),
  font: z.optional(FontSchema),
  fontSize: z.optional(z.number().check(z.gt(0), z.lte(LIMITS.fontSize))),
  fontWeight: z.optional(fontWeight),
  italic: z.optional(z.boolean()),
  underline: z.optional(z.boolean()),
  strikethrough: z.optional(z.boolean()),
});

export const GroupStyleSchema: z.ZodMiniType<GroupStyle> = z.strictObject({
  color: z.optional(ColorSchema),
  fill: z.optional(ColorSchema),
  gradient: z.optional(ColorSchema),
  gradientDirection: z.optional(z.enum(GRADIENT_DIRECTIONS)),
  textColor: z.optional(ColorSchema),
  strokeWidth: z.optional(
    z.number().check(z.gte(0), z.lte(LIMITS.strokeWidth))
  ),
  dash: z.optional(z.boolean()),
  dashStyle: z.optional(z.enum(DASH_STYLES)),
  padding: z.optional(z.union([inset, PaddingSchema])),
  radius: z.optional(inset),
  opacity: z.optional(fraction),
  shadow: z.optional(shadowName),
  header: z.optional(z.boolean()),
  rail: z.optional(z.enum(RAIL_STYLES)),
  font: z.optional(FontSchema),
  fontSize: z.optional(z.number().check(z.gt(0), z.lte(LIMITS.fontSize))),
  fontWeight: z.optional(fontWeight),
  italic: z.optional(z.boolean()),
  underline: z.optional(z.boolean()),
  strikethrough: z.optional(z.boolean()),
});

export const TextRunSchema: z.ZodMiniType<TextRun> = z.strictObject({
  text: z.string().check(z.minLength(1), z.maxLength(LIMITS.textLength)),
  fontWeight: z.optional(fontWeight),
  italic: z.optional(z.boolean()),
  underline: z.optional(z.boolean()),
  strikethrough: z.optional(z.boolean()),
  textColor: z.optional(ColorSchema),
  fontScale: z.optional(
    z.number().check(z.gte(LIMITS.fontScaleMin), z.lte(LIMITS.fontScaleMax))
  ),
  font: z.optional(FontSchema),
  link: z.optional(link),
});

const runs = z.optional(
  z.array(TextRunSchema).check(z.minLength(1), z.maxLength(LIMITS.textRuns))
);

// -------------------------------------------------------------- elements ---

export const MessageRangeSchema: z.ZodMiniType<{ from: number; to: number }> =
  z.strictObject({ from: messageIndex, to: messageIndex });

export const FragmentBranchSchema: z.ZodMiniType<{
  at: number;
  label: string;
}> = z.strictObject({ at: messageIndex, label: text });

export const NodeSchema: z.ZodMiniType<DiagramNode> = z.strictObject({
  id: IdSchema,
  label: z.optional(text),
  labelRuns: runs,
  shape: z.optional(ShapeSchema),
  x: z.optional(coordinate),
  y: z.optional(coordinate),
  w: z.optional(size),
  h: z.optional(size),
  angle: z.optional(z.number().check(z.gte(0), z.lt(360))),
  flipX: z.optional(z.boolean()),
  flipY: z.optional(z.boolean()),
  group: z.optional(IdSchema),
  style: z.optional(NodeStyleSchema),
  icon: z.optional(icon),
  compartments: z.optional(z.array(z.array(text))),
  stereotype: z.optional(text),
  name: z.optional(text),
  link: z.optional(link),
  hidden: z.optional(z.boolean()),
  locked: z.optional(z.boolean()),
  backdrop: z.optional(z.boolean()),
  collapsed: z.optional(z.boolean()),
  stem: z.optional(size),
  room: z.optional(coordinate),
  drop: z.optional(coordinate),
  createAt: z.optional(messageIndex),
  destroyAt: z.optional(messageIndex),
  lifeline: z.optional(IdSchema),
  lifelineTo: z.optional(IdSchema),
  noteSide: z.optional(z.enum(NOTE_SIDES)),
  messageRange: z.optional(MessageRangeSchema),
  guard: z.optional(text),
  branches: z.optional(z.array(FragmentBranchSchema)),
  meta: z.optional(MetaSchema),
});

export const EdgeSchema: z.ZodMiniType<DiagramEdge> = z.strictObject({
  id: IdSchema,
  from: IdSchema,
  to: IdSchema,
  variant: z.optional(z.enum(EDGE_VARIANTS)),
  label: z.optional(text),
  labelRuns: runs,
  fromLabel: z.optional(text),
  fromLabelRuns: runs,
  toLabel: z.optional(text),
  toLabelRuns: runs,
  fromPort: z.optional(PortSchema),
  toPort: z.optional(PortSchema),
  fromAt: z.optional(fraction),
  toAt: z.optional(fraction),
  labelAt: z.optional(fraction),
  labelOffset: z.optional(coordinate),
  routing: z.optional(z.enum(ROUTINGS)),
  fromHead: z.optional(ArrowHeadSchema),
  toHead: z.optional(ArrowHeadSchema),
  dash: z.optional(z.boolean()),
  dashStyle: z.optional(z.enum(DASH_STYLES)),
  waypoints: z.optional(z.array(PointSchema)),
  style: z.optional(EdgeStyleSchema),
  name: z.optional(text),
  hidden: z.optional(z.boolean()),
  locked: z.optional(z.boolean()),
  messageType: z.optional(z.enum(MESSAGE_TYPES)),
  y: z.optional(coordinate),
  room: z.optional(coordinate),
  loopSide: z.optional(z.enum(LOOP_SIDES)),
  meta: z.optional(MetaSchema),
});

export const GroupLayoutNameSchema: z.ZodMiniType<GroupLayoutName> = z.union(
  [
    z.enum(GROUP_LAYOUTS),
    z
      .string()
      .check(
        z.regex(CUSTOM_NAME_RE, { error: 'invalid-layout' })
      ) as unknown as z.ZodMiniType<`custom:${string}`>,
  ],
  { error: 'invalid-layout' }
);

export const GroupLayoutSchema: z.ZodMiniType<GroupLayout> = z.strictObject({
  name: GroupLayoutNameSchema,
  direction: z.optional(z.enum(DIRECTIONS)),
  oneSided: z.optional(z.boolean()),
  axis: z.optional(z.enum(STACK_AXES)),
  gap: z.optional(inset),
});

export const GroupSchema: z.ZodMiniType<DiagramGroup> = z.strictObject({
  id: IdSchema,
  label: z.optional(text),
  labelRuns: runs,
  group: z.optional(IdSchema),
  frame: z.optional(z.boolean()),
  collapsed: z.optional(z.boolean()),
  hidden: z.optional(z.boolean()),
  locked: z.optional(z.boolean()),
  x: z.optional(coordinate),
  y: z.optional(coordinate),
  w: z.optional(size),
  h: z.optional(size),
  style: z.optional(GroupStyleSchema),
  layout: z.optional(GroupLayoutSchema),
  name: z.optional(text),
  meta: z.optional(MetaSchema),
});

export const IconPathSchema: z.ZodMiniType<IconPath> = z.strictObject({
  d: z
    .string()
    .check(z.maxLength(LIMITS.iconPathLength), z.regex(ICON_PATH_RE)),
  paint: z.enum(['fill', 'stroke']),
  strokeWidth: z.optional(size),
  fillRule: z.optional(z.literal('evenodd')),
  color: z.optional(
    z.string().check(z.regex(HEX_COLOR_RE, { error: 'invalid-color' }))
  ),
});

export const DocIconSchema: z.ZodMiniType<DocIcon> = z.strictObject({
  id: z.string().check(z.regex(DOC_ICON_ID_RE)),
  viewBox: z.tuple([coordinate, coordinate, size, size]),
  paths: z
    .array(IconPathSchema)
    .check(z.minLength(1), z.maxLength(LIMITS.iconPaths)),
  colors: z.optional(z.literal('keep')),
});

const notationWord = z
  .string()
  .check(z.maxLength(LIMITS.notationLength), z.regex(NOTATION_RE));

export const NotationSchema: z.ZodMiniType<Notation> = z.strictObject({
  name: notationWord,
  type: z.optional(notationWord),
  variant: z.optional(notationWord),
});

export const DocSchema: z.ZodMiniType<DiagramDoc> = z.strictObject({
  $schema: z.optional(z.string().check(z.maxLength(LIMITS.linkLength))),
  version: z.literal(SCHEMA_VERSION),
  kind: z.optional(KindSchema),
  notation: z.optional(NotationSchema),
  direction: z.optional(z.enum(DIRECTIONS)),
  layout: z.optional(LayoutSchema),
  oneSided: z.optional(z.boolean()),
  background: z.optional(ColorSchema),
  nodes: z.array(NodeSchema),
  edges: z.array(EdgeSchema),
  groups: z.optional(z.array(GroupSchema)),
  icons: z.optional(z.array(DocIconSchema).check(z.maxLength(LIMITS.docIcons))),
  meta: z.optional(MetaSchema),
});
