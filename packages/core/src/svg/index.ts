/*
 * `@drawsmith/core/svg`: a document becomes sizes, then a scene of plain
 * records, then an SVG string.
 *
 *   const measured = measure(doc, { shapes, measurer });
 *   const geometry = await layout(doc, measured.sizes);   // the layout module
 *   const scene = buildScene(doc, measured, geometry, { shapes });
 *   const svg = renderSvg(scene);
 *
 * The theme these steps take is made with `@drawsmith/core/theme`, and
 * the questions they ask of a document are `@drawsmith/core/document`.
 *
 * fmt, round2, drawsIcon, ReadGlyph, TitleCut, TextBlock,
 * BlockRun, RunLook, linkParts, runLink,
 * LABEL_BELOW, innerBox, visibility, elementToSvg, and the turning
 * arithmetic, are the drawing's own working
 * parts, which the editing entry and the content layer reach
 * through this one; they are not for hosts, so each is tagged @internal
 * and left out of the declaration files.
 */

export {
  cosSin,
  facingSide,
  isTurned,
  normalAngle,
  type Rotated,
  resizedAbout,
  rotatedBounds,
  rotatedCorners,
  sameBox,
  toOwn,
  toPage,
  turnedWay,
} from '../geometry/angle';
export {
  contentToPage,
  type Flips,
  flipFields,
  isFlipped,
  mirrorAt,
  mirrorSide,
  mirrorWay,
  pageToContent,
  sameFlips,
} from '../geometry/flip';
export { mirroredPath } from '../shapes/mirror';
export { fmt, round2 } from './format';
export {
  combineIcons,
  drawsIcon,
  type ReadGlyph,
} from './icons';
export { innerBox } from './measure/fit';
export {
  kindLookOf,
  shapeByKind,
} from './measure/kind-look';
export {
  type CompartmentText,
  type EdgeText,
  type GroupText,
  LABEL_BELOW,
  type LabelPlacement,
  type Measured,
  type MeasureOptions,
  measure,
  type NodeIcon,
  type NodeText,
  type TitleCut,
} from './measure/measure';
export type { MeasureNote } from './measure/not-drawn';
export type { BlockRun, RunLook } from './measure/rich';
export type { TextBlock, TextFont } from './measure/text-block';
export { combinePacks } from './packs';
export {
  gradientId,
  type ItemTags,
  itemAttributes,
  itemLink,
  itemRotation,
  linkParts,
  runLink,
  scopedPaint,
} from './render/item';
export {
  elementToSvg,
  type RenderSvgOptions,
  renderSvg,
} from './render/render-svg';
export { rotatedPath } from './render/rotated-path';
export { shadowNames } from './render/shadow';
export {
  type BuildSceneOptions,
  buildScene,
  buildSceneItems,
  sceneJumps,
} from './scene/build';
export { isShadowCopies, ownElements } from './scene/copies';
export type { LineJumps } from './scene/jumps';
export { markScene, marksOf } from './scene/marks';
export { type RowBox, rowAtPoint, rowBoxes } from './scene/rows';
export { castShadows } from './scene/shadow';
export {
  applySceneTransform,
  type SceneTransform,
  type SceneTransformContext,
} from './scene/transform';
export type {
  Scene,
  SceneElement,
  SceneGradient,
  SceneGroup,
  SceneItem,
  SceneKind,
  SceneLine,
  ScenePart,
  ScenePath,
  SceneRotation,
  SceneShadow,
  SceneStop,
  SceneText,
  SceneTextDecoration,
  SceneTextRun,
} from './scene/types';
export * from './shapes';
export { type Visibility, visibility } from './visibility';
