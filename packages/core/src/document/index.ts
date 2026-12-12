/*
 * `@drawsmith/core/document`: questions about a document, answered without
 * drawing it. Which stack or region holds an element, which nodes lie
 * beneath the lines, what locks a node, how the document is laid out and
 * edited, how far a node is turned and whether it may be, the rows a
 * node's label holds, and the icons it carries.
 *
 *   const stack = stackOf(doc, 'a');           // the group stacking `a`
 *   const { model, bends } = editingOf(doc);   // how a person edits it
 *   const rows = readRows(node.rows ?? []);    // a class's members
 *
 * The drawing (`@drawsmith/core/svg`), the diagram index and the editor
 * ask the same questions, and a page that loads them loads these answers
 * once. The types the answers come in are in `@drawsmith/core`.
 *
 * `isSeated`, `hasSeatingRegions`, `regionLines`, `seatsMembers`,
 * `kindWithin`, `flipOf`, `flipsOf`, `angleOf`, `anglesOf` and `mayTurn`
 * are the engine's own working parts, which the editing entry reaches
 * through this one; they are not for hosts, so each is tagged @internal
 * and left out of the declaration files.
 */

export {
  angleOf,
  anglesOf,
  type FlipShapes,
  flipOf,
  flipsOf,
  mayTurn,
  turnRefusal,
} from '../model/angle';
export { backdropIds, isBackdrop } from '../model/backdrop';
export {
  directionsOf,
  editingOf,
  placesByHand,
} from '../model/editing';
export { docIconSet } from '../model/icons';
export { layoutOf } from '../model/layout-of';
export { lockedBy } from '../model/locked';
export {
  hasSeatingRegions,
  regionLines,
  regionOf,
  regionsOf,
  seatsMembers,
} from '../model/region';
export { kindWithin } from '../model/region-doc';
export {
  readMember,
  readRows,
  rowName,
  writeMember,
  writeRows,
} from '../model/rows';
export { isSeated, stackOf } from '../model/stack';
export { isTimelineDoc } from '../model/timeline';
