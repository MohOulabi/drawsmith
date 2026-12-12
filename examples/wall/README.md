# A wall of front end patterns

Fifteen small diagrams of front end patterns, such as a streamed render, islands, an edge cache and a queue in between, written once as data and drawn twice. The poster at `/` shows each pattern as a card drawn by `Diagram`, in four looks and in English and Arabic. The editor at `/editor/` opens all fifteen as one document, a frame per card, in the design system's editor, where every box can be moved, restyled and exported.

From a clone of the repository, run `bun install` and `bun run build` at its root first: the example imports the packages' built files. Then:

```sh
bun run --cwd examples/wall dev     # http://localhost:3157, the editor at /editor/
bun run --cwd examples/wall test    # the documents, checked with no browser
bun run --cwd examples/wall check   # the tests, then both pages in headless Chrome
```

To start your own app from it, copy the folder and change each `workspace:*` version in `package.json` to the version you installed from npm. The editor is the design system's, which the example reads from the repository through the `@/` alias in `vite.config.ts`. In your own app, add it with shadcn as [registry/README.md](../../registry/README.md) says, and point `@/` at your own `src`.

Add `?look=blueprint` (or `paper`, `contrast`) and `?lang=ar` to either address. On the editor, `?card=6` opens close up on the sixth card.

## What it shows

- **One source, two pages.** A card says what its boxes are, where they sit on a small grid and what joins them. Nothing is drawn by hand: the library lays out the lines and draws every shape.
- **Looks are themes.** Each look is one theme made with `createTheme`. The documents name colours by role through palette keys, so the same document is drawn in navy, blueprint blue, warm paper or high contrast with no change to it.
- **The theme's own font.** Every look sets `font: 'mono'`, so every box, line label and frame title is set in the monospace font without the documents naming it. The only words in the plain font are the captions and the card frames' titles, which say `font: 'sans'`.
- **A font of your own.** The monospace font is Cascadia Mono from npm, given as a font set made with `createFontSet`. The engine measures the words in the face they are drawn in, so no label is cut short, and an exported PNG or PDF uses the same face.
- **Dashed boxes.** A step that is planned or optional is a plain rounded box with `style: { dash: true }`. Its outline is drawn in the theme's dash, the same as a dashed line beside it, in every picture and export.
- **Room inside a frame.** Each card's frame in the editor is fitted round its card, with `style.padding` giving it more room than the default. A frame that is moved or a box dragged out of it is fitted again with the same room.
- **The palette as data.** The poster's own panels read the theme's palette through `themeSwatches`, and words in a palette colour use its text form, which reads on the ground. The editor paints its colour swatches from the theme it is given, so each swatch is the colour the diagram draws for that key with nothing set by the page.
- **Both directions.** The Arabic pages run right to left, and each card is mirrored so it reads from the right.

## How it is put together

```
src/
  wall/
    cards.ts            the fifteen patterns: boxes on a grid, lines, notes, inner frames, words in both languages
    documents.ts        cards made into documents: one per card for the poster, and the whole wall with a frame per card
    looks.ts            the four looks, each one theme
    fonts.ts            the font set for Cascadia Mono
    documents.test.ts   the documents checked with no browser
  fonts/                the font's measured tables, written by `drawsmith font add`
  poster/
    app.tsx             the poster: the look and language switches and a card per pattern
    main.tsx            the poster's entry, which puts the font set's @font-face rules on the page
    poster.css          the poster's own panels, coloured from the theme
    words.ts            the poster's own words
  editor/
    page.tsx            the editor page: the registry's Editor on the wall's document, its tokens set from the theme
    main.tsx            the editor's entry
    editor.css          the design system's stylesheet
scripts/
  check.ts              the browser check
  page.ts               opening the two pages and waiting until they are drawn
index.html              the poster
editor/index.html       the editor
```

A card in `cards.ts` looks like this:

<!-- check: excerpt src/wall/cards.ts -->
```ts
{
  id: 'edge-cache',
  title: { en: 'Edge cache', ar: 'ذاكرة مؤقتة على الحافة' },
  caption: {
    en: 'Responses are kept close to the visitor. Only a miss travels on to the origin.',
    ar: 'تُحفظ الاستجابات قريبًا من الزائر، ولا يذهب إلى الخادم الأصلي إلا ما لم يُعثر عليه.',
  },
  nodes: [
    {
      id: 'visitor',
      label: { en: 'visitor', ar: 'الزائر' },
      at: [0, 0],
      shape: 'stadium',
    },
    {
      id: 'edge',
      label: { en: 'edge cache', ar: 'ذاكرة الحافة' },
      at: [1, 0],
      accent: true,
    },
    // ...
  ],
```

`documents.ts` turns `at` into places on the grid, `accent` into the palette keys `emerald` and `teal`, and `planned` into `style.dash`. The poster makes each card's document once with `cardDoc` and hands it to `Diagram` with the look's theme and the font set:

<!-- check: excerpt src/poster/app.tsx -->
```tsx
<Diagram
  doc={DOCS[lang][index]}
  theme={theme}
  fontSet={WALL_FONTS}
  interactive={false}
  title={card.title[lang]}
/>
```

The editor page hands the whole wall to the registry's `Editor` the same way, with the document `wallDoc(lang)` makes, and adds PNG and PDF to its export dialog with `pngExporter` and `pdfExporter` from `@drawsmith/export`.

## The check

`bun run check` builds the example, serves it and opens both pages in headless Chrome. On the poster, in every look and both languages, it holds that the fifteen patterns are drawn, that nothing is logged as an error, that no box's words are cut short, that every card is drawn in the look's theme, that the planned steps and no other boxes are drawn dashed, and that axe finds nothing. It switches the look and the language on the page and holds that every card is drawn again. At 390 pixels wide it holds that nothing runs past the page's edge. In the editor it holds that the wall opens as fifteen frames with every box in one, in both languages, that `?card=6` opens close up on that card, and that the colour swatches are painted in the look's palette in every look. `--pictures <folder>` keeps a picture of each page it opens.
