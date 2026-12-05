/*
 * `@drawsmith/core/kind-kit`: helpers for writing a diagram kind. A kind
 * is a plain object and needs none of them: each returns what the kind
 * could have written by hand, for the cases that come up most.
 */
export { between, type Gap, type GapsOptions } from './between';
export {
  type CommandDescription,
  describeKind,
  type KeyDescription,
  type KindDescription,
  type MoveDescription,
  type NodeDescription,
} from './describe';
export {
  aroundPoints,
  fillWord,
  nearestTo,
  type Place,
  type Placed,
  placed,
  readingOrder,
  turnAt,
} from './places';
export {
  type SlideOptions,
  type SlideRange,
  type SlideStop,
  slide,
} from './slide';
export { type KindTree, rolesIn, type TreeRole, treeOf } from './tree';
