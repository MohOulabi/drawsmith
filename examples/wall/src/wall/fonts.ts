import { createFontSet, type FontSet } from '@drawsmith/core/font-set';
import monoFile400 from '@fontsource/cascadia-mono/files/cascadia-mono-latin-400-normal.woff?url';
import mono400 from '@fontsource/cascadia-mono/files/cascadia-mono-latin-400-normal.woff2?url';
import monoFile700 from '@fontsource/cascadia-mono/files/cascadia-mono-latin-700-normal.woff?url';
import mono700 from '@fontsource/cascadia-mono/files/cascadia-mono-latin-700-normal.woff2?url';
import { CASCADIA_MONO_400 } from '../fonts/cascadia-mono-400';
import { CASCADIA_MONO_700 } from '../fonts/cascadia-mono-700';

/*
 * The theme's `mono` key names Cascadia Mono first, and the engine
 * bundles only Fustat (with Inter Arabic behind it). Without a face for
 * Cascadia Mono, text in `mono` is measured and drawn in Fustat. This set
 * gives the engine Cascadia Mono's tables, built with `drawsmith font add`
 * from the Latin files of the npm package, so the boxes' words are drawn
 * in a monospace face and measured in it. Arabic falls back to the bundled
 * stack after it. A PDF made in the page reads each face's WOFF file.
 */
export const WALL_FONTS: FontSet = createFontSet({
  faces: [
    { face: CASCADIA_MONO_400, url: mono400, file: monoFile400 },
    { face: CASCADIA_MONO_700, url: mono700, file: monoFile700 },
  ],
  keys: { mono: 'Cascadia Mono' },
});
