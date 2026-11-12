/*
 * `@drawsmith/core/svg`: a document becomes sizes, then a scene of plain
 * records, then an SVG string.
 *
 *   const measured = measure(doc, { shapes, measurer });
 *   const geometry = await layout(doc, measured.sizes);   // the layout module
 *   const scene = buildScene(doc, measured, geometry, { shapes });
 *   const svg = renderSvg(scene);
 */
export {
  type ColorMode,
  type CompartmentTheme,
  createTheme,
  DEFAULT_THEME,
  type DeepPartial,
  type EdgeTheme,
  type EmbeddedMode,
  embeddedCss,
  type FrameTheme,
  type NodeTheme,
  type SequenceTheme,
  type TextRole,
  type Theme,
  type ThemeColors,
  type ThemeOverrides,
  themeCss,
  themeVariables,
} from '../theme';
export { fmt, round2 } from './format';
export {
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
export type { TextBlock, TextFont } from './measure/text-block';
export {
  elementToSvg,
  type RenderOptions,
  renderSvg,
} from './render/render-svg';
export {
  buildScene,
  buildSceneItems,
  type SceneOptions,
} from './scene/build';
export type {
  Scene,
  SceneElement,
  SceneGroup,
  SceneItem,
  SceneKind,
  SceneLine,
  ScenePart,
  ScenePath,
  SceneText,
} from './scene/types';
export * from './shapes';
export { type Visibility, visibility } from './visibility';
