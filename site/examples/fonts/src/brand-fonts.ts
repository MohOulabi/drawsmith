import { createFontSet } from '@drawsmith/core/font-set';
import { SOURCE_SERIF_4_500 } from './fonts/source-serif-4-500';
import { SOURCE_SERIF_4_600 } from './fonts/source-serif-4-600';

// [!mark set:15]
export const brandFonts = createFontSet({
  faces: [
    {
      face: SOURCE_SERIF_4_500, // [!note The table drawsmith font add wrote, which every label is measured with.]
      url: '/fonts/source-serif-4-500.woff2', // [!note Where the browser loads the font from, in your public folder.]
      file: 'src/fonts/source-serif-4-500.ttf', // [!note Where your server reads it for a PNG, from the folder your server runs in.]
    },
    {
      face: SOURCE_SERIF_4_600,
      url: '/fonts/source-serif-4-600.woff2',
      file: 'src/fonts/source-serif-4-600.ttf',
    },
  ],
  keys: { sans: 'Source Serif 4' }, // [!note Makes it the diagram's own font, used wherever a label names none.]
});
