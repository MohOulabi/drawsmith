/* @drawsmith/cli/font: `drawsmith font add` from code, for a build script:
   a font file to the module a font set imports. Needs harfbuzzjs, an
   optional peer, which it loads on the first call. */
export {
  type BuildFontOptions,
  type BuiltFontModule,
  buildFontModule,
  type FontInput,
  MissingHarfBuzz,
} from './build';
