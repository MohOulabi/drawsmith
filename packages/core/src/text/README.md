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
measurer.measure('Payment service', { size: 15, weight: 600 }); // 121
wrap('Payment service: authorise, capture', 160, { size: 15 }, measurer);
// { lines: ['Payment service:', 'authorise, capture'], widths: [122.33, 128.94] }
```

## Faces

The default font is "Inter Arabic": Inter 4.1 with Noto Sans Arabic 2.013
merged into one file per face (both SIL OFL 1.1, texts in
`packages/core/fonts/`). Each face
is its own module, so a page loads only what it uses:

| Import | Face | gzip |
| --- | --- | ---: |
| `@drawsmith/core/text/faces/400` (`INTER_ARABIC_400`) | Regular | 12.4 kB |
| `@drawsmith/core/text/faces/500` (`INTER_ARABIC_500`) | Medium | 13.3 kB |
| `@drawsmith/core/text/faces/600` (`INTER_ARABIC_600`) | SemiBold | 13.3 kB |
| `@drawsmith/core/text/faces/700` (`INTER_ARABIC_700`) | Bold | 13.3 kB |
| `@drawsmith/core/text/faces/400-italic` (`INTER_ARABIC_400_ITALIC`) | Italic (upright Arabic) | 12.4 kB |
| `@drawsmith/core/text/faces/default` (`DEFAULT_FACES`) | all five | 55 kB |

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

- Use the merged files in `packages/core/fonts/` (`InterArabic-*.ttf`), not
  Inter and Noto Sans Arabic as two families. The merge makes spaces, digits and some
  punctuation inside Arabic runs use Noto's glyphs (fontTools adds a `locl`
  lookup); with two separate families those lines come out up to 4 px
  different at 15 px.
- Set `font-feature-settings: 'calt' 0, 'liga' 0` on label text. Inter's
  contextual alternates narrow `->` and `=>`.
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

Needs Bun, `curl`, `unzip`, `shasum`, Python 3 with fontTools 4.60.1, and
`harfbuzzjs` (a dev dependency). From `packages/core`:

```sh
bun run fonts:fetch    # official Inter 4.1 and Noto Sans Arabic 2.013 zips, sha256 checked
python3 -m venv .venv && .venv/bin/pip install fonttools==4.60.1
bun run fonts:merge    # fonts/InterArabic-*.ttf, byte-reproducible
bun run fonts:check    # merged against original advances and kerning
bun run tables         # src/text/faces/*.ts from the merged files
bun run check:self     # HarfBuzz against the tables on every corpus line
```

Adding a face is one entry in `FACES` in `scripts/text/build-tables.ts` (and
in `scripts/text/merge-fonts.py` if it is merged with Arabic), plus its entry
in `packages/core/bunup.config.ts`. A monospace face would cost about 1 kB
gzipped per weight for Latin (one advance for every character, no kerning),
plus about 1.5 kB if Arabic is merged into it.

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
