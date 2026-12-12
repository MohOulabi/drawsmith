# @drawsmith/cli

The `drawsmith` command. It draws Mermaid files and Drawsmith documents as SVG, PNG or PDF, converts between Mermaid, PlantUML, draw.io files and documents, checks them, and writes laid out positions into documents, over files and glob patterns. Use it in build steps and CI: the same input always gives the same bytes, problems are printed with the file, line and column, and the exit code says whether anything was wrong.

This is a beta before version 1, so its options may still change.

```sh
drawsmith render 'docs/**/*.mmd' --out docs/img --colors light,dark
drawsmith check 'docs/**/*.drawsmith.json'
```

## Install

```sh
npm install --save-dev @drawsmith/cli
```

It needs Node 22 or later, or Bun. It never uses the network. PNG and PDF need `@drawsmith/export` installed beside it, and PDF needs `harfbuzzjs` too.

## Commands

### `drawsmith render <files...>`

Draws each input as a picture named after it: `flow.mmd` gives `flow.svg`, or `flow.png` with `--to png` and `flow.pdf` with `--to pdf`. Inputs are Mermaid (`.mmd`, `.mermaid`), Drawsmith documents (`.json`, `.drawsmith.json`) and files of pages (`.drawsmith`, or a `.json` file that holds one). With `-` the diagram is read from standard input and the picture written to standard output.

A file of pages gives a picture for each page, named after the input and then the page: `flow.drawsmith` with the pages Overview and Details gives `flow.Overview.svg` and `flow.Details.svg`, and with `--colors light,dark` gives `flow.Overview.light.svg` and so on. A page's name is used, or its id when it has none. Characters a file name cannot safely hold become `-`, and two pages whose names would match, even in a different case, get `-2`, `-3` after the later one, so the names are the same on every run. With `--to pdf` the file gives one PDF with a page for each, a link to another page (`#page=details`) jumps to it inside the PDF, and the pages' names are the PDF's bookmarks. `--page` draws one page, named as a single diagram is (`flow.svg`). Standard output holds one picture, so a file of several pages read from `-` needs `--page`, unless the output is a PDF.

| Option | Meaning |
| --- | --- |
| `-o, --out <folder>` | Where to write. Default: beside each input. Inputs in different folders keep their folders below it, counted from the deepest folder they all share, so `docs/a.mmd` and `docs/api/b.mmd` with `--out img` give `img/a.svg` and `img/api/b.svg`. The folder is made if needed. |
| `--colors <list>` | Which colours to draw with, comma-separated. One file for each: `--colors light,dark` writes `flow.light.svg` and `flow.dark.svg`. A single one writes `flow.svg`. Default: `system`. See below. |
| `--no-background` | Leave the background transparent. |
| `--direction <dir>` | Flow direction instead of the diagram's own: `TB`, `BT`, `LR` or `RL`. |
| `--title <text>` | The accessible name of each picture. Default: the kind of diagram. |
| `--to <format>` | `svg` (the default), `png` or `pdf`. See below. |
| `--scale <number>` | For PNG: pixels per unit. Default: 1. |
| `--paper <size>` | For PDF: `fit` (a page the diagram's own size, the default), `a4`, `letter` or `a3`, with the diagram centred and scaled down to fit inside a margin. |
| `--fallback-font <file>` | For PNG and PDF: a TrueType, OpenType or WOFF font (not WOFF2) to draw with after the bundled ones. Repeatable. A missing file, a file that is not such a font, or the option with SVG output is a usage mistake (exit code 2). |
| `--font-set <module>` | A module whose default export, or `fontSet` export, is a font set made with `createFontSet` from `@drawsmith/core/font-set` (the faces `drawsmith font add` writes go into one). Labels are measured and drawn with its faces, and a PNG or PDF draws with their files. Also taken by `layout`. A module that cannot be loaded or exports no font set is a usage mistake (exit code 2). |
| `--theme <file>` | A JSON file of theme overrides, such as `{"node": {"fontSize": 16}}`, drawn with in place of the defaults. A file that cannot be read or does not hold an object is a usage mistake (exit code 2). |
| `--marks <file>` | A JSON file of marks by element id, such as `{"build": "running"}`: each marked element is drawn in the style its words have in the theme's `marks` (give the theme with `--theme`), as a still picture of a live state. A file that cannot be read, is not a JSON object, or holds a value that is not a mark is a usage mistake (exit code 2). |
| `--page <page>` | For a file of pages: draw only this page, named by its id, its name or its place counted from 1, tried in that order. A page that is not there fails the file with `no-page`, which lists the pages. |
| `--strict` | Count a Mermaid type that is not drawn yet (`gantt`, `pie`, ...) as a failure. Without it such a file is skipped with a warning. |

The four colour modes, by the names `renderDiagram`'s `colors` option uses:

- **`light`** and **`dark`**: fixed colours inside the SVG. Use these for an image in a README, or anywhere the page's own styles cannot reach the picture (an SVG shown through `<img>` never sees the page's CSS).
- **`system`**: both sets inside the SVG, chosen by the reader's light or dark system setting.
- **`page`**: no colours of its own. The page's theme stylesheet, `@drawsmith/core/theme.css`, colours it, so it follows the page's own light and dark switch. Use this for an SVG placed inline in a web page that loads that stylesheet.

A README that shows the right picture in each mode:

```html
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/flow.dark.svg">
  <img alt="Checkout flow" src="docs/img/flow.light.svg">
</picture>
```

Icons are drawn from the built-in set of `@drawsmith/icons`, which is installed with the command. A node that names an icon the set does not have is drawn without one, with an `icon-not-drawn` warning. Icons of your own are given with `--pack` (see Packs), or from code (see From code).

Labels are measured with the bundled font, Fustat (with Inter Arabic for Greek, Cyrillic and the symbols Fustat lacks). An SVG shown as an image cannot load fonts, so it draws with Fustat if the reader has it and with the system font otherwise, which may make labels a little wider or narrower than their boxes.

**PNG** comes from `@drawsmith/export`, an optional package: install it beside `@drawsmith/cli` and `--to png` draws each colour mode as a PNG, at `--scale` pixels per unit, with the fonts that package ships. Without it, `--to png` stops with exit code 2 and says so. `--colors system` gives the light picture as a PNG. `--no-background` gives a transparent one. Colour emoji are drawn as outlines, and Chinese, Japanese and Korean text needs a font of your own, given with `--fallback-font` (Noto Sans CJK, for example).

**PDF** comes from the same package's `@drawsmith/export/pdf`, and also needs `harfbuzzjs` installed beside the command line to set its text: `--to pdf` writes a PDF for each colour mode, on the paper `--paper` names: one page for a diagram, and a page each for a file of pages. Without either package it stops with exit code 2 and says what to install.

### `drawsmith convert <files...> --to mermaid|json|drawio`

`--to json` turns Mermaid into Drawsmith documents (`flow.mmd` gives `flow.drawsmith.json`). `--to mermaid` turns documents into Mermaid (`flow.drawsmith.json` gives `flow.mmd`). Mermaid cannot hold everything a document can, such as positions, sizes or nodes a sequence diagram has no place for, so whatever is left out is printed as a warning naming the element.

A document made from Mermaid remembers the type it was read from, so a timeline, a kanban board or a C4 diagram goes back as what it was. `--type` writes every document as the type you name instead.

It also reads draw.io files (`.drawio`, `.drawio.xml`, `.xml`, or standard input that starts with `<`). A file of one page becomes a document with every node placed (`flow.drawio` gives `flow.drawsmith.json` with `--to json`), and `--to mermaid` writes it as Mermaid through the document. A file of several pages becomes a file of pages (`flow.drawio` gives `flow.drawsmith`), its links between pages kept, and `--to mermaid` writes a text for each page. `--page` picks one page by its id, its name or its place counted from 1, which is then converted as a file of one page is. Whatever the document cannot hold of the page is printed as a warning naming the cell. `render`, `check` and `layout` do not read draw.io files. Convert one first.

PlantUML is read the same way (`.puml`, `.plantuml`, `.pu`, or standard input with an `@startuml` line): `--to json` writes its first diagram as a document and `--to mermaid` writes it as Mermaid through the document, each warning printed with its line and column. `--from plantuml` reads a file as PlantUML whatever its name, and `--from` takes `mermaid`, `json` and `drawio` too. `render`, `check` and `layout` do not read PlantUML. Convert it first.

`--to drawio` writes Mermaid, PlantUML and documents as draw.io files (`flow.mmd` gives `flow.drawio`): one page of plain XML, each input laid out as `render` lays it out, with whatever draw.io cannot hold printed as a warning naming the element. With `--pack`, a pack's shapes are written as their stand-ins.

A file of pages (`.drawsmith`, or a `.json` file that holds one) is written whole: `--to drawio` gives one draw.io file with every page, and `--to mermaid` a text for each page, named as `render` names its pictures (`flow.Overview.mmd`), so a file of several pages needs `--out`. With `--page`, the page picked is converted as a document is, and `--to json` writes that page's document.

An input already in the format asked for (a document with `--to json`, Mermaid with `--to mermaid`, a draw.io file with `--to drawio`, a file of pages with `--to json` and no `--page`) is refused with `same-kind`.

| Option | Meaning |
| --- | --- |
| `--to <format>` | `mermaid`, `json` or `drawio`. Required. |
| `--type <type>` | With `--to mermaid`, the Mermaid type to write: `flowchart`, `sequence`, `class`, `er`, `state`, `mindmap`, `architecture`, `requirement`, `timeline`, `c4`, `journey` or `kanban`. Without it each document is written as the type it was read from, or the one chosen from what it holds. With `--to json`, or with a type not in this list, the command stops with exit code 2. |
| `-o, --out <folder>` | Where to write, as for `render`. Without it a single input goes to standard output. Several inputs need a folder. |
| `--page <page>` | For a file of pages or a draw.io file: convert only this page, as for `render`. |
| `--strict` | As for `render`. |

### `drawsmith check <files...>`

Writes nothing. A document is checked strictly against the schema, and every problem is listed at once with its path in the document and its line and column in the file. Mermaid is read, and anything the reader had to skip or guess is a warning. A Mermaid type that is not drawn yet is a warning (an error with `--strict`). A diagram with nothing to draw is an error, as it is for `render`, so a file that passes `check` also renders. Every page of a file of pages is checked, each must have something to draw, and every problem names its page (`page "details"`) as well as its path in the file (`pages[1].doc.nodes[0].shape`).

| Option | Meaning |
| --- | --- |
| `--strict` | As for `render`. |

### `drawsmith layout <files...>`

Lays each document out and writes each node's `x` and `y`, in whole units, into it, so a repository can keep laid-out documents and review moved nodes as changes to the file. Only the positions change: the rest of the file stays as it was, byte for byte, and a node written on one line gets its position on that line. Running it again on its own output changes nothing.

- A document whose nodes all have positions is left as it is.
- When only some nodes have positions, those stay exactly where they are and the others are placed beside their neighbours.
- `--fresh` ignores the positions and lays every node out again. It still writes only places: unlike the editor's Auto layout it never takes anything out of a file, so a line's bends (`waypoints`), its ends' places along their sides (`fromAt`, `toAt`) and its label's place (`labelAt`, `labelOffset`) stay as written.
- Sequence diagrams and mind maps are laid out the same way every time, so no positions are written for them.
- A member of a stack (a group with `layout: { name: 'stack' }`), such as a card on a kanban board, gets no position, since the stack places it, and the stacking group keeps its bounds, which say where it stands.
- A Mermaid file is read into a document first and written with `--out` as `name.drawsmith.json`.
- A document must be valid (see `check`) before positions are written into it.
- In a file of pages, each page is laid out on its own and its places are written into it where it stands in the file. Nothing else in the file changes.

| Option | Meaning |
| --- | --- |
| `-w, --write` | Write each document back to its own file. A file that would not change is not touched. |
| `-o, --out <folder>` | Write to this folder instead. Without `--write` or `--out`, a single input goes to standard output. |
| `--fresh` | Lay every node out again. |

### Every command

| Option | Meaning |
| --- | --- |
| `--pack <module>` | A module whose default export, or `pack` export, is a pack: an object with any of `shapes`, `layouts`, `kinds`, `rules`, `commands` and `icons`. `render` draws with its shapes, layouts, kinds and icons, `layout` lays out with them, `check` runs its rules, and `convert --to mermaid` and `--to drawio` write each of its shapes as its stand-in. Repeatable: the packs are joined in the order given. See Packs below. |
| `--from <format>` | What every input holds, whatever its name says: `mermaid`, `json`, `drawsmith` (a file of pages, as a `.drawsmith` file holds), `drawio` or `plantuml`. Only `convert` reads `drawio` and `plantuml`. The other commands refuse them with `convert-first`. Any other name is a usage mistake (exit code 2). |
| `-h, --help` | Help for the tool, or for one command (`drawsmith render --help`). |
| `-q, --quiet` | Print only problems. |
| `--json` | Print one JSON object describing the run on standard output, and nothing else. Not allowed when a diagram is written to standard output. |
| `--verbose` | Also print notes (things that change nothing drawn), and a stack trace if something unexpected fails. |
| `-v, --version` | Print the version. |

## Packs

A node whose shape is `custom:<name>` is drawn as a plain rectangle, with a `shape-not-drawn` warning, until the command is given the shape's definition. `--pack` gives it one, with the layouts, rules and icons that go with it:

```js
// diagrams/pack.mjs
export default {
  shapes: [
    {
      name: 'custom:service',
      size: { w: 160, h: 64 },
      standIn: 'round',
      outline: (w, h) => `M0,0 H${w} V${h} H0 Z`,
      parts: w => [
        { type: 'path', d: `M0,0 H${w} V10 H0 Z`, paint: 'solid', opacity: 0.25 },
      ],
    },
  ],
};
```

```sh
drawsmith render 'docs/**/*.drawsmith.json' --out docs/img --pack diagrams/pack.mjs
```

- The path is read from the folder the command runs in. The pack is the module's default export, or its export named `pack`.
- The flag may repeat. The packs are joined as `combinePacks` joins them, in the order given, after any lists given to `run` from code. Two definitions of one kind with one name are refused, naming both.
- A pack's icons are drawn first and the built-in icons after them, so a pack adds names and may replace a built-in one.
- A module that cannot be loaded, that exports no pack, or whose definitions cannot be used is a usage mistake (exit code 2). Nothing is read or written.

**The module is imported and run.** It runs with the rights of whoever runs the command, as any script would. Name only a file you trust, and never a path taken from a document, a diagram or a request.

Which modules load depends on what runs the command. JavaScript loads everywhere: `.mjs`, `.cjs`, and `.js` read as its nearest `package.json` says. TypeScript (`.ts`, `.mts`) loads under Bun, and under a Node that strips types without a flag (22.18 and later), where it may hold only types that can be erased. On an older Node, give JavaScript.

### `drawsmith font add <files...>`

Builds the metric table Drawsmith measures labels with from a TrueType, OpenType, WOFF or WOFF 2.0 file, and writes it as a module that exports the face for `createFontSet`. Several files are one face split by script, in the order given. It needs `harfbuzzjs`.

```sh
drawsmith font add BrandSans-Bold.ttf --out src/fonts/brand-700.ts
```

| Option | Meaning |
| --- | --- |
| `-o, --out <file>` | Where to write. Default: named from the font's family and weight. |
| `--format <ts\|js\|json>` | How to write it. `js` is an ES module, written as `.mjs`. Default: `ts`. |
| `--family <name>`, `--weight <n>`, `--italic`, `--upright` | The family, weight and style, in place of the font's own. |
| `--unicode-range <range>` | For each file in order, the characters to measure from it. |
| `--instance` | Also write a static TrueType instance of each file beside the module, for PNG. |
| `--allow-restricted` | Build a font whose embedding bits forbid embedding. Without it such a font fails with exit code 1. |

## Files and patterns

Arguments are paths or glob patterns: `*`, `?`, `[abc]`, `{mmd,json}` and `**` for any number of folders. The command expands patterns itself, the same way on every system, so quote them (`'docs/**/*.mmd'`) rather than leave them to the shell, which may not know `**`. Names starting with a dot are matched only by a pattern that starts with one. A pattern that matches nothing is an error.

Files are read and reported in sorted order. The command writes only where it is told, never over one of its inputs (except `layout --write`), and never two inputs to one file. Both are errors.

## The same bytes every time

The same inputs and options give the same files, in Node and in Bun, on every run: no dates, no absolute paths, JSON with its keys in a fixed order and a newline at the end. Committed images can therefore be checked in CI by drawing them again and comparing, as the workflow below does.

## Exit codes

| Code | Meaning |
| --- | --- |
| `0` | Everything went well. Warnings do not change this. |
| `1` | At least one input could not be read, was invalid, or could not be drawn or written. |
| `2` | The command was called wrongly: an unknown option, a missing value, a colour mode that does not exist, PNG without the export package. |

Bad input never prints a stack trace. If something unexpected fails, the command says so in one line and exits with 1. `--verbose` prints the details.

## Messages

Problems go to standard error, one a line:

```
docs/flow.drawsmith.json:4:18: error: nodes[0].shape: Expected a built-in shape or custom:<name>. [invalid-shape]
docs/pie.mmd:1:1: warning: Drawsmith does not draw pie diagrams yet, so this file was skipped. [unsupported-diagram]
```

That is `file:line:column: severity: message [code]`, the form editors and CI tools read. The line and column are left out where no place is known, the page (`page "details": `) and a path into the document come before the message where there are some, and `<stdin>` stands for standard input. Severities are `error`, `warning` and `info` (shown with `--verbose`). Codes are stable. Messages may be reworded (see [COMPATIBILITY.md](https://github.com/MohOulabi/drawsmith/blob/main/COMPATIBILITY.md) for what else is kept between releases).

What was written goes to standard output as `wrote docs/img/flow.svg`, then one summary line, unless `--quiet`. When a diagram is written to standard output, those lines go to standard error instead.

### `--json`

One object on standard output, keys always in this order: `reportVersion`, `command`, `exitCode`, `error` (for exit code 2 only), `files` and `summary`.

```json
{
  "reportVersion": 1,
  "command": "check",
  "exitCode": 1,
  "files": [
    {
      "file": "docs/flow.drawsmith.json",
      "status": "failed",
      "outputs": [],
      "problems": [
        {
          "severity": "error",
          "code": "invalid-shape",
          "message": "Expected a built-in shape or custom:<name>.",
          "line": 4,
          "column": 18,
          "path": "nodes[0].shape"
        }
      ]
    }
  ],
  "summary": {
    "files": 1,
    "ok": 0,
    "unchanged": 0,
    "skipped": 0,
    "failed": 1,
    "written": 0,
    "errors": 1,
    "warnings": 0
  }
}
```

- `reportVersion` changes only if a field changes meaning or goes away.
- `status` is `ok`, `unchanged` (`layout --write` found nothing to change), `skipped` (a Mermaid type not drawn yet) or `failed`.
- `outputs` are the files written, shown like `file`. `-` is standard output.
- A problem has `severity`, `code` and `message`, and `line`, `column`, `path` (a place in a document), `id` (the element it is about) and `page` (the id of the page of a file of pages it is about) when they are known. `page` was added without changing `reportVersion`, since no field changed meaning.
- For exit code 2 the object has `error`, the sentence that says what was wrong, after `exitCode`, and `files` is empty. The sentence is also printed to standard error:

```json
{
  "reportVersion": 1,
  "command": "check",
  "exitCode": 2,
  "error": "Unknown option --bogus. See drawsmith check --help.",
  "files": [],
  "summary": {
    "files": 0,
    "ok": 0,
    "unchanged": 0,
    "skipped": 0,
    "failed": 0,
    "written": 0,
    "errors": 0,
    "warnings": 0
  }
}
```

### GitHub Actions

When the `GITHUB_ACTIONS` variable is set, as it is in every GitHub Actions job, each error and warning is also printed as a workflow command (`::error file=docs/flow.drawsmith.json,line=4,col=18,title=drawsmith invalid-shape::...`), so it is marked on the pull request beside the line. Nothing else is read from the environment.

## In a workflow

This renders a repository's diagrams, fails the build on an invalid one, and fails it again if the committed images are not the ones the diagrams give. It has not been tried on GitHub yet.

```yaml
name: Diagrams

on:
  pull_request:
  push:
    branches: [main]

jobs:
  diagrams:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
      - uses: actions/setup-node@v5
        with:
          node-version: 22
      - run: npm ci
      # Fails with exit code 1, and marks each problem on the pull request.
      - run: npx drawsmith check 'docs/**/*.drawsmith.json' 'docs/**/*.mmd'
      - run: npx drawsmith render 'docs/**/*.mmd' 'docs/**/*.drawsmith.json' --out docs/img --colors light,dark
      # The output is the same every time, so any difference means an image
      # was not drawn again after its diagram changed.
      - run: git diff --exit-code -- docs/img
```

## From code

`run(argv, io)` runs a command line and gives its exit code, without exiting. `io` stands in for the working folder, the streams and the environment. To draw one diagram in code, use `renderDiagram` from `@drawsmith/core/render`, which this command draws with.

`run(argv, io, options)` takes what a command line cannot: the drawing options `renderDiagram` takes (your own `shapes` and `layouts`, `defaultLayout`, `icons`, `nodeSize`, `stackLeavesOver`, `transformScene`, a `theme` or a `fontSet`), which `render` draws with and `layout` lays out with (a `--theme` file wins over `theme`, and `icons` replaces the built-in set), the `marks` `render` draws (a `--marks` file wins over them), and your own `rules`, which `check` runs over every file it reads. A rule's findings are errors among the file's problems, at the place its path names, with the rule's name after the message:

```
services.json:5:5: error: nodes[0]: api has no owner. (custom:owner) [no-owner]
```

A list that cannot be used is a usage mistake (exit 2), with each problem named. A document laid out by a layout of your own is laid out by it every time, so `layout` writes no places for it.

## Docs

The Drawsmith docs have guides, "The command line" and "Check diagrams in CI", and a reference page for every command and flag.

## Licence

MIT
