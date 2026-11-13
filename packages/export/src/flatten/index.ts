/*
 * The flattener: an SVG from `renderSvg` as a plain, self-contained SVG
 * that a strict renderer such as resvg draws as a browser does. It is the
 * main entry, `@drawsmith/export`.
 */
export { checkFlatSvg, type FlatCheckOptions } from './check';
export { type FlattenSvgOptions, flattenSvg } from './flatten';
export {
  DEFAULT_EMOJI_FAMILY,
  DEFAULT_FALLBACK_FAMILY,
  DEFAULT_FONT_FAMILY,
  DEFAULT_ITALIC_WEIGHTS,
  DEFAULT_WEIGHTS,
  type FlattenFonts,
} from './fonts';
