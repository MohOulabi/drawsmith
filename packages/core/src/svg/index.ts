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
 * LABEL_BELOW, visibility and elementToSvg are the drawing's own working
 * parts, which the editing entry reaches through this one; they are not for
 * hosts, so each is tagged @internal and left out of the declaration files.
 */

export { backdropIds, isBackdrop } from '../model/backdrop';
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
  scopedThemeCss,
  shadowLooks,
  shadowVariables,
  type TextRole,
  type Theme,
  type ThemeColors,
  type ThemeOverrides,
  themeCss,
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
export type { TextBlock, TextFont } from './measure/text-block';
export { combinePacks, type Pack } from './packs';
export { type ItemTags, itemAttributes, itemLink } from './render/item';
export {
  elementToSvg,
  type RenderSvgOptions,
  renderSvg,
  shadowFilterSvg,
} from './render/render-svg';
export {
  collectShadows,
  type ShadowFilter,
  type ShadowFilters,
  shadowNames,
} from './render/shadow';
export {
  type BuildSceneOptions,
  buildScene,
  buildSceneItems,
} from './scene/build';
export { markScene, marksOf } from './scene/marks';
export { settleShadows } from './scene/shadow';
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
  SceneShadow,
  SceneText,
} from './scene/types';
export * from './shapes';
export { type Visibility, visibility } from './visibility';
