import { fileURLToPath } from 'node:url';
import { createFontSet } from '@drawsmith/core/font-set';
// The two modules drawsmith font add wrote, beside this file.
import { ATKINSON_HYPERLEGIBLE_400 } from './brand-400.mjs';
import { ATKINSON_HYPERLEGIBLE_700 } from './brand-700.mjs';

// A path to a file beside this module, wherever the command runs from.
const file = name => fileURLToPath(new URL(name, import.meta.url));

// Each face's table measures the text, and its file draws it in a PNG or PDF.
export default createFontSet({
  faces: [
    {
      face: ATKINSON_HYPERLEGIBLE_400,
      file: file('./AtkinsonHyperlegible-Regular.ttf'),
    },
    {
      face: ATKINSON_HYPERLEGIBLE_700,
      file: file('./AtkinsonHyperlegible-Bold.ttf'),
    },
  ],
  keys: { sans: 'Atkinson Hyperlegible' },
});
