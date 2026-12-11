# Text measurement (`@drawsmith/core/text`)

Deterministic text metrics. Fonts are turned into compact metric tables at
build time (HarfBuzz, dev only); at runtime, text is measured and wrapped by
integer arithmetic over those tables, with an Arabic joining-forms shaper. The
same label gives the same widths and the same line breaks in Node, Bun and
every browser. No DOM, no canvas, no WASM, no dependencies, and no import
from the rest of Drawsmith: it is a self-contained module of
`@drawsmith/core`, and CI keeps it that way.

The main `@drawsmith/core` entry re-exports the measurer interface
(`TextMeasurer`, `TextStyle`, `FontMetrics`, `WrapResult`), `wrap` and
`roundPx`, and never loads a table.

```ts
import { createTableMeasurer, wrap } from '@drawsmith/core/text';
import { DEFAULT_FACES } from '@drawsmith/core/text/faces/default';

const measurer = createTableMeasurer(DEFAULT_FACES);
measurer.measure('Payment service', { size: 15, weight: 600 }); // 114.11
wrap('Payment service: authorise, capture', 160, { size: 15 }, measurer);
// { lines: ['Payment service:', 'authorise, capture'], widths: [114.41, 122.6] }
```

## Faces

The default font is Fustat 1.010, with Inter 4.1 merged with Noto Sans
Arabic 2.013 ("Inter Arabic") behind it for the Greek, Cyrillic and
symbols Fustat lacks (all SIL OFL 1.1, texts in `packages/core/fonts/`).
Each face is two tables, Fustat's and then Inter Arabic's for those code
points, each with the `unicode-range` its file is drawn for, so the first
table that has a character measures it as a page picks the file that draws
it. Latin and Arabic letters Fustat lacks are not taken from Inter (a word
set in two designs reads badly) and are estimated. Fustat has no italic:
a browser slants the upright, which keeps its advances in Chrome and
WebKit, so italic text is measured with the upright faces; resvg draws it
upright at the same advances, and the flattener leans the line for it.
Each face is its own module, so a page loads only what it uses:

| Import | Face | gzip |
| --- | --- | ---: |
| `@drawsmith/core/text/faces/400` (`FUSTAT_400`) | Regular | 8.0 kB |
| `@drawsmith/core/text/faces/500` (`FUSTAT_500`) | Medium | 8.3 kB |
| `@drawsmith/core/text/faces/600` (`FUSTAT_600`) | SemiBold | 8.3 kB |
| `@drawsmith/core/text/faces/700` (`FUSTAT_700`) | Bold | 8.3 kB |
| `@drawsmith/core/text/faces/default` (`DEFAULT_FACES`) | all four | 20.7 kB |

The optional monospace set, `@drawsmith/core/font-set/mono`
(`MONO_FONT_SET`), is a font set of Cascadia Mono 2407.024 (SIL OFL 1.1,
text in `packages/core/fonts/`) at 400, 500, 600 and 700, one table per face, built
by the same scripts from `fonts/CascadiaMono-*.ttf`: the Latin, Latin
Extended and Arabic files of `@fontsource/cascadia-mono` joined by glyph
name (`scripts/text/lib/merge-slices.ts`) and cut to the characters the
bundled faces measure. Its tables are about 1 kB gzipped together.

A measurer uses only the faces it is given, and snaps a style to them as CSS
Fonts 4 does: family (matched without regard to case), then italic (the
other style when none matches), then weight (`snapWeight`: 550 becomes 600,
650 becomes 700). A family with no face is measured with the first face's
family; `hasFamily(family)` says whether a family has faces, and `covers()`
answers false for text in a family that has none. A second family is a
`FaceData` with its own `family`, built from its font file as the bundled
faces are (see below), passed beside the default faces. Coverage: Latin,
Greek, Cyrillic and symbols (U+0020 to U+052F, U+1E00 to U+1FFF, U+2000 to
U+2BFF) and Arabic (U+0600 to U+06FF). Anything else (emoji, CJK, Hebrew,
Indic) is estimated, deterministically, at 1.29 em per emoji, 1 em per CJK
character and 0.6 em otherwise; `covers()` says when that happened.

## What the renderer must do

The tables match what is drawn only when the text is drawn with the same font
files and features:

- Use the files in `packages/core/fonts/` (or `@drawsmith/core/fonts.css`):
  `Fustat-*` for the code points of each face's first table and the merged
  `InterArabic-*` for those of its second, as two families in that order
  (the theme's stack names them so). The merged Inter Arabic file, not
  Inter and Noto Sans Arabic apart, is what the second table measures.
- Set `font-feature-settings: 'calt' 0, 'liga' 0` on label text. Contextual
  alternates would change `->` and `=>`.
- Emit weights 400, 500, 600 and 700 only, or let the browser snap them as
  `snapWeight` does.

## Rules

**Rounding** (`roundPx`, in `rules.ts`): font units are summed per run,
each run is converted once (`units * size / upem`), runs are added left to
right and the total is rounded to 0.01 px. Line fitting compares rounded
widths with `<=` against the rounded limit.

**Line breaks** (`wrap`, `wrapLines`, `breakUnits`, in `wrap.ts`): a line
may break after white space, and between CJK characters (not before closing or
after opening punctuation). A unit wider than the line breaks after the last
`/ . _ - : ? & = , ; @` that fits, else at a grapheme. Newlines always break;
trailing spaces do not count. `Intl.Segmenter` is used for graphemes only:
its word boundaries differ between Chrome and Node.

**Shaping**: text is split into font runs and script runs as Chrome and
HarfBuzz do (weak characters join the run they are in). Latin, Greek and
Cyrillic runs add class-compressed pair kerning; Arabic runs pick each
letter's joining form, treat lam-alef as one unit and add a pair correction
per joining context, with ZWNJ handled. Input is NFC-normalised first, as
HarfBuzz composes base and mark.

## The font build (dev only)

Needs Bun, `curl`, `unzip`, `shasum`, `harfbuzzjs` (a dev dependency), and
for the merge only Python 3 with fontTools 4.60.1. From `packages/core`:

```sh
bun run fonts:fetch    # official Inter 4.1, Noto Sans Arabic 2.013 and Fustat 1.010 zips, sha256 checked
python3 -m venv .venv && .venv/bin/pip install fonttools==4.60.1
bun run fonts:merge    # fonts/InterArabic-*.ttf, byte-reproducible
bun run fonts:check    # merged against original advances and kerning
bun run fonts:build    # fonts/Fustat-* and fonts/InterArabicFallback-*, .ttf and .woff2
bun run tables         # src/text/faces/*.ts from those files
bun run check:self     # HarfBuzz against the tables on every corpus line
```

`fonts:build` makes Fustat's static instances with HarfBuzz's subsetter
(`instanceFont`), without their `calt` and `liga` lookups (labels are
drawn with both off, and resvg cannot turn them off), cuts Inter Arabic to the code points its tables measure
(also without `calt` and `liga`) for pages and exports, and writes WOFF2 with every table stored as it is in one Brotli
stream (`scripts/text/lib/woff2.ts`), so a page draws exactly the
TrueType file's glyphs.

Adding a weight is one entry in `DEFAULT_FACE_FILES` in
`scripts/text/lib/fonts.ts` (and in `scripts/text/merge-fonts.py` for its
Inter Arabic file), plus its entry in `packages/core/bunup.config.ts`. A
monospace face would cost about 1 kB gzipped per weight for Latin (one
advance for every character, no kerning), plus about 1.5 kB with Arabic.

## Checks

| Command | What |
| --- | --- |
| `bun run test` | unit tests (vitest) |
| `bun run check:self` | tables against HarfBuzz on every corpus line, fails above 0.01 px at 15 px |
| `bun run check:determinism` | the same bundle in Node, Bun and headless Chrome, against `scripts/text/determinism.expected.json` |
| `bun run check:accuracy` | tables against Chrome's SVG text, and the wraps that differ from wraps made with Chrome's widths |
| `bun run check:text-size` | gzipped sizes; the runtime budget is 3 kB |

The Chrome checks use `puppeteer-core` with Chrome at `CHROME_PATH` or the
standard macOS and Linux paths, and skip, saying so, when there is none.
