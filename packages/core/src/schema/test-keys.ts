/* Test support: the key tables that tie the model interfaces to the zod
   schemas. Nothing in the package entry imports this. */

import type {
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  DocIcon,
  EdgeStyle,
  FragmentBranch,
  GroupLayout,
  GroupStyle,
  IconPath,
  MessageRange,
  NodeStyle,
  Notation,
  Padding,
  Point,
} from '../model/types';
import {
  DocIconSchema,
  DocSchema,
  EdgeSchema,
  EdgeStyleSchema,
  FragmentBranchSchema,
  GroupLayoutSchema,
  GroupSchema,
  GroupStyleSchema,
  IconPathSchema,
  MessageRangeSchema,
  NodeSchema,
  NodeStyleSchema,
  NotationSchema,
  PaddingSchema,
  PointSchema,
} from './schemas';

/* The interfaces and the zod schemas are written separately. Each `Record<keyof T, true>` must list every key of the
   interface and nothing else, or this file does not compile, and each test
   checks that the schema has exactly those keys. */

const DOC: Record<keyof DiagramDoc, true> = {
  $schema: true,
  version: true,
  kind: true,
  notation: true,
  direction: true,
  layout: true,
  oneSided: true,
  background: true,
  nodes: true,
  edges: true,
  groups: true,
  icons: true,
  meta: true,
};
const NODE: Record<keyof DiagramNode, true> = {
  id: true,
  label: true,
  shape: true,
  x: true,
  y: true,
  w: true,
  h: true,
  angle: true,
  group: true,
  style: true,
  icon: true,
  compartments: true,
  stereotype: true,
  name: true,
  link: true,
  hidden: true,
  locked: true,
  backdrop: true,
  collapsed: true,
  stem: true,
  createAt: true,
  destroyAt: true,
  lifeline: true,
  lifelineTo: true,
  noteSide: true,
  messageRange: true,
  guard: true,
  branches: true,
  meta: true,
};
const EDGE: Record<keyof DiagramEdge, true> = {
  id: true,
  from: true,
  to: true,
  variant: true,
  label: true,
  fromLabel: true,
  toLabel: true,
  fromPort: true,
  toPort: true,
  fromAt: true,
  toAt: true,
  labelAt: true,
  labelOffset: true,
  routing: true,
  fromHead: true,
  toHead: true,
  dash: true,
  waypoints: true,
  style: true,
  name: true,
  hidden: true,
  locked: true,
  messageType: true,
  y: true,
  loopSide: true,
  meta: true,
};
const GROUP: Record<keyof DiagramGroup, true> = {
  id: true,
  label: true,
  group: true,
  frame: true,
  collapsed: true,
  hidden: true,
  locked: true,
  x: true,
  y: true,
  w: true,
  h: true,
  style: true,
  layout: true,
  name: true,
  meta: true,
};
const GROUP_LAYOUT: Record<keyof GroupLayout, true> = {
  name: true,
  direction: true,
  oneSided: true,
  axis: true,
  gap: true,
};
const NODE_STYLE: Record<keyof NodeStyle, true> = {
  color: true,
  fill: true,
  textColor: true,
  strokeWidth: true,
  radius: true,
  opacity: true,
  shadow: true,
  padding: true,
  align: true,
  valign: true,
  font: true,
  fontSize: true,
  fontWeight: true,
  iconColor: true,
  iconSize: true,
  iconGap: true,
  iconPlace: true,
};
const EDGE_STYLE: Record<keyof EdgeStyle, true> = {
  color: true,
  strokeWidth: true,
  opacity: true,
  textColor: true,
  font: true,
  fontSize: true,
  fontWeight: true,
};
const GROUP_STYLE: Record<keyof GroupStyle, true> = {
  color: true,
  fill: true,
  textColor: true,
  strokeWidth: true,
  radius: true,
  opacity: true,
  shadow: true,
  font: true,
  fontSize: true,
  fontWeight: true,
};
const PADDING: Record<keyof Padding, true> = {
  t: true,
  r: true,
  b: true,
  l: true,
};
const POINT: Record<keyof Point, true> = { x: true, y: true };
const RANGE: Record<keyof MessageRange, true> = { from: true, to: true };
const BRANCH: Record<keyof FragmentBranch, true> = { at: true, label: true };
const DOC_ICON: Record<keyof DocIcon, true> = {
  id: true,
  viewBox: true,
  paths: true,
  colors: true,
};
const NOTATION: Record<keyof Notation, true> = {
  name: true,
  type: true,
  variant: true,
};
const ICON_PATH: Record<keyof IconPath, true> = {
  d: true,
  paint: true,
  strokeWidth: true,
  fillRule: true,
  color: true,
};

/** Every object type in the document: its name, its keys, its schema. */
export const OBJECT_TYPES: readonly [string, readonly string[], unknown][] = [
  ['DiagramDoc', Object.keys(DOC), DocSchema],
  ['DiagramNode', Object.keys(NODE), NodeSchema],
  ['DiagramEdge', Object.keys(EDGE), EdgeSchema],
  ['DiagramGroup', Object.keys(GROUP), GroupSchema],
  ['NodeStyle', Object.keys(NODE_STYLE), NodeStyleSchema],
  ['EdgeStyle', Object.keys(EDGE_STYLE), EdgeStyleSchema],
  ['GroupStyle', Object.keys(GROUP_STYLE), GroupStyleSchema],
  ['GroupLayout', Object.keys(GROUP_LAYOUT), GroupLayoutSchema],
  ['Padding', Object.keys(PADDING), PaddingSchema],
  ['Point', Object.keys(POINT), PointSchema],
  ['MessageRange', Object.keys(RANGE), MessageRangeSchema],
  ['FragmentBranch', Object.keys(BRANCH), FragmentBranchSchema],
  ['DocIcon', Object.keys(DOC_ICON), DocIconSchema],
  ['IconPath', Object.keys(ICON_PATH), IconPathSchema],
  ['Notation', Object.keys(NOTATION), NotationSchema],
];

/** The keys of a zod object schema, in declared order. */
export function schemaKeys(schema: unknown): string[] {
  const def = (schema as { _zod: { def: { shape?: object } } })._zod.def;
  return Object.keys(def.shape ?? {});
}
