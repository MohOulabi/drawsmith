/*
 * `@drawsmith/core/svg`: a document becomes sizes, then a scene of plain
 * records, then an SVG string.
 *
 *   const measured = measure(doc, { shapes, measurer });
 *   const geometry = await layout(doc, measured.sizes);   // the layout module
 *   const scene = buildScene(doc, measured, geometry, { shapes });
 *   const svg = renderSvg(scene);
 *
 * fmt, round2, drawsIcon, ReadGlyph, TitleCut, TextBlock, TextRole,
 * BlockRun, RunLook, linkParts, runLink,
 * LABEL_BELOW, innerBox, visibility, elementToSvg, and the turning
 * arithmetic with `angleOf`, `anglesOf` and `mayTurn`, are the drawing's own working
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
export {
  angleOf,
  anglesOf,
  type FlipShapes,
  flipOf,
  flipsOf,
  mayTurn,
  type TurnRefusal,
  turnRefusal,
} from '../model/angle';
export { backdropIds, isBackdrop } from '../model/backdrop';
export { lockedBy } from '../model/locked';
export {
  hasSeatingRegions,
  regionLines,
  regionOf,
  seatsMembers,
} from '../model/region';
export { kindWithin } from '../model/region-doc';
export {
  type ColumnRole,
  type Member,
  type RowRef,
  type Rows,
  readMember,
  readRows,
  rowName,
  writeMember,
  writeRows,
} from '../model/rows';
export { isSeated, stackOf } from '../model/stack';
export { mirroredPath } from '../shapes/mirror';
export {
  type ColorMode,
  type Colors,
  type CompartmentTheme,
  createTheme,
  DEFAULT_THEME,
  type DeepPartial,
  type EdgeTheme,
  embeddedCss,
  type FrameTheme,
  fontSetTheme,
  type MarkPiece,
  type MarkStyle,
  markCss,
  type NodeTheme,
  type SequenceTheme,
  type Shadow,
  type Swatch,
  type SwatchColors,
  scopedThemeCss,
  shadowLooks,
  shadowVariables,
  type TextRole,
  type Theme,
  type ThemeColors,
  type ThemeOverrides,
  themeCss,
  themeSwatches,
  themeVariables,
} from '../theme';
export type {
  DrawingOptions,
  MarkOptions,
  MarkStore,
  Marks,
  NodeSizer,
  ShowingOptions,
} from './drawing-options';
export { fmt, round2 } from './format';
export {
  combineIcons,
  docIconSet,
  drawsIcon,
  type IconGlyph,
  type IconPath,
  type IconSet,
  type ReadGlyph,
} from './icons';
export { innerBox } from './measure/fit';
export {
  type KindLookContext,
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
export { combinePacks, type Pack } from './packs';
export {
  type ItemTags,
  itemAttributes,
  itemLink,
  itemRotation,
  linkParts,
  runLink,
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
} from './scene/build';
export { isShadowCopies, ownElements } from './scene/copies';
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
  SceneGroup,
  SceneItem,
  SceneKind,
  SceneLine,
  ScenePart,
  ScenePath,
  SceneRotation,
  SceneShadow,
  SceneText,
  SceneTextDecoration,
  SceneTextRun,
} from './scene/types';
export * from './shapes';
export { type Visibility, visibility } from './visibility';
