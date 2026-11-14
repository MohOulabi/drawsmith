import { createFontSet, type FontSet } from '@drawsmith/core/font-set';
import mono400 from '@fontsource/cascadia-mono/files/cascadia-mono-latin-400-normal.woff2?url';
import mono500 from '@fontsource/cascadia-mono/files/cascadia-mono-latin-500-normal.woff2?url';
import mono600 from '@fontsource/cascadia-mono/files/cascadia-mono-latin-600-normal.woff2?url';
import mono700 from '@fontsource/cascadia-mono/files/cascadia-mono-latin-700-normal.woff2?url';
import serif400 from '@fontsource/source-serif-4/files/source-serif-4-latin-400-normal.woff2?url';
import serif500 from '@fontsource/source-serif-4/files/source-serif-4-latin-500-normal.woff2?url';
import serif600 from '@fontsource/source-serif-4/files/source-serif-4-latin-600-normal.woff2?url';
import serif700 from '@fontsource/source-serif-4/files/source-serif-4-latin-700-normal.woff2?url';
import { CASCADIA_MONO_400 } from './cascadia-mono-400';
import { CASCADIA_MONO_500 } from './cascadia-mono-500';
import { CASCADIA_MONO_600 } from './cascadia-mono-600';
import { CASCADIA_MONO_700 } from './cascadia-mono-700';
import { SOURCE_SERIF_4_400 } from './source-serif-4-400';
import { SOURCE_SERIF_4_500 } from './source-serif-4-500';
import { SOURCE_SERIF_4_600 } from './source-serif-4-600';
import { SOURCE_SERIF_4_700 } from './source-serif-4-700';

/*
 * The editor page's own fonts: a serif and a monospace family beside the
 * bundled one, so the inspector's font field has choices that change the
 * drawing. The tables were built from the npm packages' Latin files with
 * `drawsmith font add --unicode-range`, and each face loads only that
 * file: text in other scripts falls back to the bundled family, as the
 * stack after each key's family says. Each has the four weights the
 * inspector offers.
 */
export const EDITOR_FONTS: FontSet = createFontSet({
  faces: [
    { face: SOURCE_SERIF_4_400, url: serif400 },
    { face: SOURCE_SERIF_4_500, url: serif500 },
    { face: SOURCE_SERIF_4_600, url: serif600 },
    { face: SOURCE_SERIF_4_700, url: serif700 },
    { face: CASCADIA_MONO_400, url: mono400 },
    { face: CASCADIA_MONO_500, url: mono500 },
    { face: CASCADIA_MONO_600, url: mono600 },
    { face: CASCADIA_MONO_700, url: mono700 },
  ],
  keys: { serif: 'Source Serif 4', mono: 'Cascadia Mono' },
});
