import { createFontSet } from '@drawsmith/core/font-set';
import { SOURCE_SERIF_4_500 } from './source-serif-4-500';
import { SOURCE_SERIF_4_600 } from './source-serif-4-600';

// [!note The tables drawsmith font add wrote from the two font files, which every label is measured with. The files sit in your public folder.]
export const SERIF_FONTS = createFontSet({
  faces: [
    { face: SOURCE_SERIF_4_500, url: '/fonts/source-serif-4-500.woff2' },
    { face: SOURCE_SERIF_4_600, url: '/fonts/source-serif-4-600.woff2' },
  ],
  keys: { serif: 'Source Serif 4' },
});
