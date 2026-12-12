/* Every help text the command prints, in one place. */

export const TOOL_HELP: string = `drawsmith: draw, convert, check and lay out diagrams.

Usage:
  drawsmith <command> [options] <files...>

Commands:
  render    Draw Mermaid files and Drawsmith documents as SVG, PNG or PDF.
  convert   Turn Mermaid, draw.io, PlantUML and documents into one another.
  check     Check files for problems without writing anything.
  layout    Work out where every node goes and save it in the document.
  font add  Build a font file into a module a font set imports.

Files may be paths or glob patterns such as 'docs/**/*.mmd'. Quote a
pattern so it is read the same way on every system. Use - for standard input.

Options for every command:
  -h, --help      Show help for the command.
  -q, --quiet     Print only problems.
      --json      Print one JSON object describing the run, for scripts.
      --verbose   Also print notes, and details when something unexpected fails.
      --from <format>
                  What every input holds, whatever its name says: mermaid,
                  json, drawsmith (a file of pages, as a .drawsmith file
                  holds), drawio or plantuml. Only convert reads drawio
                  and plantuml.
  -v, --version   Print the version.

Exit codes:
  0  Everything went well.
  1  At least one input could not be read, was invalid or failed.
  2  The command was called wrongly, for example with an unknown option.

Examples:
  drawsmith render 'docs/**/*.mmd' --out docs/img --colors light,dark
  drawsmith check 'docs/**/*.drawsmith.json'

Run drawsmith <command> --help for the options of one command.
`;

export const RENDER_HELP: string = `drawsmith render: draw diagrams as SVG, PNG or PDF files.

Usage:
  drawsmith render [options] <files...>

Reads Mermaid files (.mmd, .mermaid) and Drawsmith documents (.json,
.drawsmith.json) and writes one picture for each, named after the input:
flow.mmd gives flow.svg, or flow.png with --to png and flow.pdf with
--to pdf. The same input and options always give the same bytes. With -
the diagram is read from standard input and the picture written to
standard output.

A file of pages (.drawsmith, or a .json file that holds one) gives a
picture for each page, named after the input and the page: flow.drawsmith
with the pages Overview and Details gives flow.Overview.svg and
flow.Details.svg. With --to pdf it gives one PDF with a page each, links
between pages jumping inside it and the pages' names as its bookmarks.
--page draws one page, named as one diagram is.

Icons are drawn from the built-in set of @drawsmith/icons. A node that
names an icon the set does not have is drawn without one, with a warning.

Options:
  -o, --out <folder>      Where to write. Default: beside each input. Inputs
                          in different folders keep their folders below it,
                          counted from the folder they all share.
      --colors <list>     Which colours to draw with, as a comma-separated list.
                          One file is written for each: with light,dark,
                          flow.light.svg and flow.dark.svg; with one,
                          flow.svg. Default: system.
          light   Fixed light colours. Use this, or dark, for an image in a
                  README or anywhere the page's styles do not reach it.
          dark    Fixed dark colours.
          system  Both sets, chosen by the reader's light or dark setting.
          page    No colours of its own: the page's theme stylesheet
                  (@drawsmith/core/theme.css) colours it. For an SVG placed
                  inline in a web page that loads that stylesheet.
      --no-background     Leave the background transparent.
      --direction <dir>   Flow direction instead of the diagram's own: TB, BT,
                          LR or RL.
      --title <text>      The accessible name of each picture.
      --to <format>       svg (the default), png or pdf. A PDF needs
                          harfbuzzjs installed beside the command line.
      --scale <number>    For png: pixels per unit. Default: 1.
      --paper <size>      For pdf: fit (a page the diagram's own size, the
                          default), a4, letter or a3, with the diagram
                          centred and scaled down to fit inside a margin.
      --fallback-font <file>
                          For png and pdf: a TrueType, OpenType or WOFF font
                          to draw with after the bundled ones, for Chinese,
                          Japanese or Korean text or a font of your own.
                          Repeatable.
      --font-set <module> A module whose default export (or fontSet export)
                          is a font set made with createFontSet: labels are
                          measured and drawn with its faces, and a PNG or
                          PDF draws with their files.
      --pack <module>     A module whose default export (or pack export) is
                          a pack: your own shapes, layouts and icons are
                          drawn with. Repeatable. The module is run as your
                          own code is, so name only a file you trust.
      --theme <file>      A JSON file of theme overrides: sizes, weights and
                          colours to draw with in place of the defaults, such
                          as {"node": {"fontSize": 16}}.
      --marks <file>      A JSON file of marks by element id, such as
                          {"build": "running"}: each element is drawn in the
                          style its words have in the theme's "marks", as a
                          still picture of a live state.
      --page <page>       For a file of pages: draw only this page, named by
                          its id, its name or its place counted from 1.
      --strict            Count a Mermaid type that is not drawn yet as a
                          failure instead of skipping it with a warning.

Examples:
  drawsmith render 'docs/**/*.mmd' --out docs/img --colors light,dark
  cat flow.mmd | drawsmith render - --colors light > flow.svg
`;

export const CONVERT_HELP: string = `drawsmith convert: Mermaid, draw.io, PlantUML and documents into one another.

Usage:
  drawsmith convert --to <mermaid|json|drawio> [options] <files...>

With --to json, Mermaid files and draw.io files become Drawsmith documents
(flow.mmd gives flow.drawsmith.json, flow.drawio the same). With --to
mermaid, documents become Mermaid text (flow.drawsmith.json gives flow.mmd),
and draw.io files too, through the document. Neither Mermaid nor the
document can hold everything draw.io can, and Mermaid cannot hold
everything a document can, so whatever is left out is listed as a warning.
A draw.io file of several pages becomes a file of pages (flow.drawio
gives flow.drawsmith), its links between pages kept.
PlantUML (.puml, .plantuml, .pu, or text with an @startuml line) is read
the same way: its first diagram becomes a document, and with --to mermaid
it is written as Mermaid through the document.
With --to drawio, Mermaid files, PlantUML and documents become draw.io files
(flow.mmd gives flow.drawio), laid out as render lays them out, with what
draw.io cannot hold listed as a warning.
A file of pages (.drawsmith, or a .json file that holds one) becomes one
draw.io file with every page, or with --to mermaid a text for each page
(flow.Overview.mmd and flow.Details.mmd), so it needs --out when it has
several pages.

Options:
      --to <format>     mermaid, json or drawio. Required.
      --pack <module>   A module whose default export (or pack export) is
                        a pack: with --to mermaid or drawio, each of its
                        shapes is written as its stand-in. Repeatable.
                        The module is run as your own code is, so name
                        only a file you trust.
      --type <type>     With --to mermaid, the Mermaid type to write:
                        flowchart, sequence, class, er, state, mindmap,
                        architecture, requirement, timeline, c4, journey or
                        kanban. Without it, each document is written as the
                        type it was read from, or the one chosen for it.
  -o, --out <folder>    Where to write. Without it, a single input is written
                        to standard output; several inputs need a folder.
      --page <page>     For a file of pages or a draw.io file: convert only
                        this page, named by its id, its name or its place
                        counted from 1, as one diagram is converted.
      --strict          Count a Mermaid type that cannot be read yet as a
                        failure instead of skipping it with a warning.

Examples:
  drawsmith convert flow.mmd --to drawio > flow.drawio
  drawsmith convert 'diagrams/*.drawio' --to mermaid --out mermaid
`;

export const CHECK_HELP: string = `drawsmith check: look for problems without writing anything.

Usage:
  drawsmith check [options] <files...>

A Drawsmith document is checked strictly against the schema, and every
problem is listed at once with the line and column where it is. Mermaid
files are read and anything the reader had to skip or guess is listed as a
warning. A Mermaid type that is not drawn yet is a warning too. Every
page of a file of pages is checked, and each problem names its page.

Exits with 1 when any file is invalid, so a build can stop on it.

Options:
      --strict    Count a Mermaid type that is not drawn yet as a failure.
      --pack <module>
                  A module whose default export (or pack export) is a pack:
                  its rules are run over every input, and what they find
                  is listed as errors. Repeatable. The module is run as
                  your own code is, so name only a file you trust.

Examples:
  drawsmith check 'docs/**/*.drawsmith.json'
  drawsmith check 'docs/**/*.{mmd,json}' --json > report.json
`;

export const LAYOUT_HELP: string = `drawsmith layout: save where every node goes in the document.

Usage:
  drawsmith layout [options] <files...>

Lays out each Drawsmith document and writes each node's position (x and y,
in whole units) into it, so a repository can keep laid-out documents and
review moved nodes as changes to the file. Running it again on its own
output changes nothing.

A document whose nodes all have positions is left as it is. When only some
nodes have positions, those stay exactly where they are and the others are
placed beside their neighbours. Use --fresh to lay out every node again.
Sequence diagrams and mind maps are laid out the same way every time, so no
positions are written for them. Each page of a file of pages is laid out
and written in its place in the file, and nothing else in it changes.

Only places are written, even with --fresh: unlike the editor's Auto layout,
it never takes anything out of a file, so a line's bends, its ends' places
along their sides and its label's place stay as they are written.

A Mermaid file is read into a document first; write it with --out.

Options:
  -w, --write           Write each document back to its own file. Files that
                        would not change are not touched.
  -o, --out <folder>    Write to this folder instead. Without --write or --out,
                        a single input is written to standard output.
      --fresh           Ignore the positions in the document and lay out every
                        node again.
      --font-set <module>
                        A module whose default export (or fontSet export) is
                        a font set made with createFontSet, to measure with.
      --pack <module>   A module whose default export (or pack export) is
                        a pack: your own shapes and layouts are laid out
                        with. Repeatable. The module is run as your own code
                        is, so name only a file you trust.

Examples:
  drawsmith layout 'diagrams/**/*.drawsmith.json' --write
  drawsmith layout flow.mmd --out diagrams
`;

export const FONT_HELP: string = `drawsmith font add: build a font into a module a font set imports.

Usage:
  drawsmith font add [options] <files...>

Reads a TrueType, OpenType, WOFF or WOFF 2.0 file and builds the metric
table Drawsmith measures labels with, using the same builder as its own
fonts. Several files are one face split by script (Latin, then Arabic),
in the order given. The module is named from the font's own family,
weight and style, and exports the face for createFontSet in
@drawsmith/core/font-set. Needs harfbuzzjs: npm install harfbuzzjs.

Options:
  -o, --out <file>             Where to write. Absent: <family>-<weight>.<format>,
                               with .mjs for js.
      --format <ts|js|json>    How to write it; js is an ES module. Absent: ts.
      --family <name>          The family, in place of the font's own.
      --weight <n>             The weight; for a variable font, the instance built.
      --italic, --upright      The style, in place of the font's own.
      --constant <NAME>        The exported name. Absent: from family and weight.
      --unicode-range <range>  For each file in order: the characters to measure
                               from it, as CSS unicode-range (U+0000-00FF,U+0131).
      --instance               Also write a static TrueType instance of each file
                               beside the module, for PNG export.
      --allow-restricted       Build a font whose embedding bits forbid embedding.
  -q, --quiet                  Print nothing when it works.
  -h, --help                   Show this help.

Exit codes: 0 built, 1 the font forbids embedding, 2 a usage mistake, a file
that is not a font, or harfbuzzjs missing.

Examples:
  drawsmith font add BrandSans-Bold.ttf --out src/fonts/brand-700.ts
  drawsmith font add Fustat.woff2 --weight 700 --instance
`;
