/* @drawsmith/core/font-set: a host's own fonts as one font set, and what is
   derived from it: the measurer, the page's @font-face rules, the
   families and files an exporter needs, and the list a font picker shows.
   The theme its keys give is `fontSetTheme` in `@drawsmith/core/theme`.
   A page that uses only the bundled font never loads it. */
export { type FontFaceCssOptions, fontFaceCss } from './css';
export { fontSetMeasurer, missingFaceOf } from './measurer';
export {
  createFontSet,
  type FontChoice,
  type FontFaceInput,
  type FontSet,
  type FontSetFace,
  type FontSetFamily,
  type FontSetFile,
  type FontSetInput,
  findFamily,
  fontChoices,
  fontSetFamilies,
  fontSetFiles,
  fontSetForPage,
} from './set';
