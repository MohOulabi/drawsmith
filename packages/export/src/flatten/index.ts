/*
 * `@drawsmith/export/flatten`: an SVG from `renderSvg` as a plain,
 * self-contained SVG that a strict renderer such as resvg draws as a
 * browser does.
 */
export { checkFlatSvg, type FlatCheckOptions } from './check';
export { type FlattenOptions, flattenSvg } from './flatten';
export {
  DEFAULT_EMOJI_FAMILY,
  DEFAULT_FONT_FAMILY,
  DEFAULT_ITALIC_WEIGHTS,
  DEFAULT_WEIGHTS,
  type FlattenFonts,
} from './fonts';
