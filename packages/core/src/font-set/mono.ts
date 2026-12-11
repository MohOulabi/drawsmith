// The optional monospace font set: Cascadia Mono 2407.024 (SIL Open Font
// License 1.1, Microsoft), its Latin, Latin Extended and Arabic letters in
// one file per face, cut to the characters the bundled faces measure, in
// weights 400, 500, 600 and 700. A host that wants measured `mono` text imports it
// and gives it as `fontSet`; nothing else imports this entry, so a host
// that does not ask for it loads none of it.
//
// Each file is named by a literal URL beside this module, so a bundler
// copies it and a server reads it from its folder. In the source the files
// are in the package's fonts folder; the build copies them to dist/fonts
// and names them from there (bunup.config.ts).

import { createFontSet, type FontSet } from './index';
import {
  CASCADIA_MONO_400,
  CASCADIA_MONO_500,
  CASCADIA_MONO_600,
  CASCADIA_MONO_700,
} from './mono-faces';

/** The monospace font set: Cascadia Mono at 400, 500, 600 and 700, the
 *  weights the theme draws with, standing for the theme's `mono` key. Text
 *  set in `mono` is measured from its tables and drawn in its faces on a
 *  page, in PNG and in PDF, Latin and Arabic alike. A character it lacks
 *  (an arrow such as →) is estimated, which `deterministic` reports, and
 *  drawn by the rest of the key's stack. Give it as `fontSet`, and put
 *  `fontFaceCss(MONO_FONT_SET)` in a page that shows it. */
export const MONO_FONT_SET: FontSet = createFontSet({
  faces: [
    {
      face: CASCADIA_MONO_400,
      url: new URL('../../fonts/CascadiaMono-Regular.woff2', import.meta.url)
        .href,
      file: new URL('../../fonts/CascadiaMono-Regular.ttf', import.meta.url)
        .href,
    },
    {
      face: CASCADIA_MONO_500,
      url: new URL('../../fonts/CascadiaMono-Medium.woff2', import.meta.url)
        .href,
      file: new URL('../../fonts/CascadiaMono-Medium.ttf', import.meta.url)
        .href,
    },
    {
      face: CASCADIA_MONO_600,
      url: new URL('../../fonts/CascadiaMono-SemiBold.woff2', import.meta.url)
        .href,
      file: new URL('../../fonts/CascadiaMono-SemiBold.ttf', import.meta.url)
        .href,
    },
    {
      face: CASCADIA_MONO_700,
      url: new URL('../../fonts/CascadiaMono-Bold.woff2', import.meta.url).href,
      file: new URL('../../fonts/CascadiaMono-Bold.ttf', import.meta.url).href,
    },
  ],
  keys: { mono: 'Cascadia Mono' },
});
