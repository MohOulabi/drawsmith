# Opening draw.io files

A diagram drawn in draw.io (diagrams.net) opens as a Drawsmith document: every box, line, label, group and position of one page, in the nearest form the document has, with a plain list of what could not be carried. Nothing is laid out again: each node keeps the place and size it had on the page.

The reader is `fromDrawio` in `@drawsmith/core/drawio`, an entry of its own. An editor loads it only when a draw.io file is opened or pasted, so a page that never opens one never downloads it.

## In the editor

The design system's editor opens draw.io files from its import dialog: drop a `.drawio` file on the text field, choose one, or paste draw.io's XML. The dialog says what it found and lists the warnings, as it does for Mermaid, then replaces the diagram or adds the page beside it, as one undo step.

Pasting on the canvas works too. When the clipboard holds draw.io's XML (draw.io puts a copied selection there as a page, often URI-encoded), the editor's clipboard reads it and adds it beside the diagram, keeping its spacing, as one undo step; `onClipboard` is told `format: 'drawio'` with the warnings.

## On the command line

`drawsmith convert` reads `.drawio`, `.drawio.xml` and `.xml` files, and standard input that starts with `<`:

```sh
drawsmith convert links.drawio --to json
drawsmith convert 'diagrams/*.drawio' --to mermaid --out mermaid
```

`--to json` writes the first page as a document; `--to mermaid` writes it as Mermaid through the document, with the Mermaid writer's own warnings after the reader's. Each warning is printed with the file and the id of the cell it is about. `render`, `check` and `layout` do not read draw.io files: convert one first.

## From code

```ts
import { fromDrawio } from '@drawsmith/core/drawio';

const result = await fromDrawio(text, { page: 'Overview' });
if (result.status === 'ok') {
  for (const w of result.warnings) console.warn(w.code, w.message);
  save(result.doc);
}
```

`fromDrawio(text, options)` takes the text of a whole `.drawio` file (`<mxfile>`), one page (`<diagram>` or `<mxGraphModel>`), or draw.io's clipboard text, compressed or not. It answers with a promise, because a compressed page is inflated with the platform's `DecompressionStream`, which browsers, Node and Bun all have; there is no synchronous form. It never throws and never rejects, and it reads in time linear in the text.

| Option | Meaning |
| --- | --- |
| `page` | The page to read: its place among the file's pages from 0, or its name. Absent: the first page. A page the file does not have reads the first, with a `page-not-found` warning. |

What it gives:

- `ok`, with `doc` (a valid document with every node placed, which `coerceDoc` returns unchanged), `warnings`, `page` (the `index` and `name` of the page read) and `pages` (every page of the file).
- `unsupported`, with `root`: XML that is not a draw.io diagram, named by its first element, such as `mxlibrary` for a shape library.
- `empty`, with `reason`: `empty` for no text, `not-drawio` for text that is not XML.

Ids are the cells' own. A cell with no id, or with an id another cell already has, is given another, with a warning.

## What is carried

**Shapes.** A vertex's shape is read from `shape=` in its style, else from a style name at its start (`ellipse;whiteSpace=wrap;`), else it is a rectangle. A rounded rectangle whose `arcSize` is 50 or more is a `stadium`, and one with any other `arcSize` keeps its corner radius. A vertex that holds other vertices, or whose style says `container=1`, is a frame (see Groups).

| draw.io shape | Drawn as | Fit |
| --- | --- | --- |
| `rectangle` with `rounded=1` | `round` | exact |
| `rectangle` | `rect` | exact |
| `label` | `rect` | exact |
| `ellipse` | `ellipse` | exact |
| `doubleEllipse` | `circle` | nearest |
| `rhombus` | `diamond` | exact |
| `hexagon` | `hexagon` | exact |
| `parallelogram` | `parallelogram` | exact |
| `cylinder3` | `cylinder` | exact |
| `cylinder` | `cylinder` | exact |
| `datastore` | `cylinder` | nearest |
| `document` | `document` | exact |
| `cloud` | `cloud` | exact |
| `note` | `note` | exact |
| `text` | its label, with no box | exact |
| `swimlane` | a frame with its title | exact |
| `process` | `predefined` | exact |
| `step` | `step` | exact |
| `card` | `card` | exact |
| `tape` | `tape` | exact |
| `cube` | `cube` | exact |
| `trapezoid` | `trapezoid` | exact |
| `triangle` | `triangle` | exact |
| `cross` | `cross` | exact |
| `singleArrow` | `arrowRight` | nearest |
| `doubleArrow` | `arrowBi` | nearest |
| `callout` | `callout` | exact |
| `offPageConnector` | `offPage` | exact |
| `dataStorage` | `storedData` | exact |
| `internalStorage` | `internalStorage` | exact |
| `manualInput` | `manualInput` | exact |
| `delay` | `delay` | exact |
| `display` | `display` | exact |
| `orEllipse` | `or` | exact |
| `sumEllipse` | `summing` | exact |
| `xor` | `summing` | nearest |
| `collate` | `hourglass` | exact |
| `sortShape` | `diamond` | nearest |
| `loopLimit` | `rect` | nearest |
| `curlyBracket` | `note` | nearest |
| `line` | `bar` | nearest |
| `waypoint` | `rect` | nearest |
| `partialRectangle` | `rect` | nearest |
| `image` | a plain rectangle (the picture is left out) | nearest |
| `icon` | a plain rectangle (the picture is left out) | nearest |
| `mxgraph.flowchart.terminator` | `stadium` | exact |
| `mxgraph.flowchart.process` | `rect` | exact |
| `mxgraph.flowchart.decision` | `diamond` | exact |
| `mxgraph.flowchart.data` | `parallelogram` | exact |
| `mxgraph.flowchart.document` | `document` | exact |
| `mxgraph.flowchart.multi-document` | `multiDoc` | exact |
| `mxgraph.flowchart.predefined_process` | `predefined` | exact |
| `mxgraph.flowchart.stored_data` | `storedData` | exact |
| `mxgraph.flowchart.internal_storage` | `internalStorage` | exact |
| `mxgraph.flowchart.manual_input` | `manualInput` | exact |
| `mxgraph.flowchart.manual_operation` | `manualOp` | exact |
| `mxgraph.flowchart.delay` | `delay` | exact |
| `mxgraph.flowchart.display` | `display` | exact |
| `mxgraph.flowchart.preparation` | `hexagon` | exact |
| `mxgraph.flowchart.off-page_reference` | `offPage` | exact |
| `mxgraph.flowchart.on-page_reference` | `circle` | exact |
| `mxgraph.flowchart.merge_or_storage` | `merge` | exact |
| `mxgraph.flowchart.extract_or_measurement` | `triangle` | exact |
| `mxgraph.flowchart.collate` | `hourglass` | exact |
| `mxgraph.flowchart.or` | `or` | exact |
| `mxgraph.flowchart.summing_function` | `summing` | exact |
| `mxgraph.flowchart.card` | `card` | exact |
| `mxgraph.flowchart.paper_tape` | `tape` | exact |
| `mxgraph.flowchart.database` | `cylinder` | exact |
| `mxgraph.flowchart.direct_data` | `queue` | exact |
| `mxgraph.flowchart.sort` | `diamond` | nearest |
| `mxgraph.flowchart.sequential_data` | `circle` | nearest |
| `mxgraph.flowchart.loop_limit` | `rect` | nearest |
| `mxgraph.flowchart.start_1` | `stadium` | nearest |
| `mxgraph.flowchart.start_2` | `ellipse` | nearest |
| `mxgraph.flowchart.annotation_1` | `note` | nearest |
| `mxgraph.flowchart.annotation_2` | `note` | nearest |
| `mxgraph.flowchart.transfer` | `arrowRight` | nearest |
| `umlActor` | `icon`, the `actor` icon | nearest |
| `actor` | `icon`, the `actor` icon | nearest |
| `folder` | `package` | exact |
| `component` | `component` | exact |
| `module` | `component` | nearest |
| `lollipop` | `lollipop` | nearest |
| `providedRequiredInterface` | `lollipop` | nearest |
| `requiredInterface` | `socket` | nearest |
| `umlBoundary` | `boundary` | exact |
| `umlControl` | `control` | exact |
| `umlEntity` | `entityCircle` | exact |
| `umlFrame` | `fragment` | nearest |
| `umlLifeline` | `rect` | nearest |
| `startState` | `circle` | nearest |
| `endState` | `final` | exact |
| `mxgraph.basic.star` | `star` | exact |
| any other | `rect`, with an `unknown-shape` warning naming it | none |

**Class and entity boxes.** A swimlane laid out as a stack (`childLayout=stackLayout`), every child a plain row, is one node with compartments: its title is the swimlane's label, each row a row, and a `line` among them starts the next compartment. A `table` is one node whose rows are its rows, each row's cells joined. A line that ends on a row or a cell ends on the box, with an `end-moved` warning.

**Style.** Fill (`fillColor`; `none` is a transparent fill), outline colour (`strokeColor`; `none` is no outline), outline width, font size, bold (`fontStyle` 1), font colour, font family (except draw.io's default, Helvetica), horizontal and vertical alignment, and corner radius. Colours are written as hex. Opacity (`opacity`, `fillOpacity`, `strokeOpacity`, `textOpacity`) goes into the alpha of a colour the style gives; on a colour left to the theme it is dropped with a warning. A swimlane's body (`swimlaneFillColor`) is its frame's fill, and its outline (or its title band's colour, when it has no outline) the frame's colour. Italic, underline, strikethrough, shadow, gradients, glass, the sketched look, rotation, flips, `direction`, a dashed outline on a box and a label placed outside its shape are left out, each named in one `style-dropped` warning per cell.

**Labels.** A cell's value, or the `label` of the `object` or `UserObject` around it. An HTML label (`html=1`) is reduced to its text: `<br>` and block elements (`div`, `p`, `li` and the like) become line breaks, every other tag is taken out, entities are decoded, and runs of white space become one space. When formatting such as bold, a colour or a list's bullets is taken out, one `formatting-reduced` warning says so for the whole document. A label longer than the document allows is cut, with a warning.

**Lines.** Each edge is a line between its ends, which may be nodes or frames. Its own label and the label cells inside it are placed by where they sit along it: before a third of the way they are the start label, past two thirds the end label, and between them the middle label; two at one place are joined with a line break. The heads, the dash (`dashed=1`), colour, width and label font come across. Bends (the edge's `points`) are kept as bends, in absolute places. A fixed connection point (`exitX`, `exitY`, `entryX`, `entryY`) that lies on a side of its box is that side and a place along it (`fromPort` and `fromAt`, `toPort` and `toAt`); one inside the box, or on a frame, is left to the router with a warning. A line with an end attached to nothing is left out with a warning, unless that end lies on the border of a box, where it is attached at that place.

| draw.io arrow | Filled | Not filled | Fit |
| --- | --- | --- | --- |
| `none` | `none` | `none` | exact |
| `classic` | `solid` | `triangle` | exact |
| `block` | `solid` | `triangle` | exact |
| `classicThin` | `solid` | `triangle` | nearest |
| `blockThin` | `solid` | `triangle` | nearest |
| `open` | `open` | `open` | exact |
| `openThin` | `open` | `open` | nearest |
| `async` | `open` | `open` | nearest |
| `openAsync` | `open` | `open` | nearest |
| `diamond` | `diamondFilled` | `diamond` | exact |
| `diamondThin` | `diamondFilled` | `diamond` | nearest |
| `oval` | `dot` | `circle` | exact |
| `circle` | `dot` | `circle` | nearest |
| `circlePlus` | `circle` | `circle` | nearest |
| `halfCircle` | `lollipop` | `lollipop` | nearest |
| `cross` | `cross` | `cross` | exact |
| `dash` | `bar` | `bar` | exact |
| `box` | `bar` | `bar` | nearest |
| `ERmandOne` | `one` | `one` | exact |
| `ERone` | `one` | `one` | nearest |
| `ERoneToMany` | `oneOrMany` | `oneOrMany` | exact |
| `ERzeroToOne` | `zeroOrOne` | `zeroOrOne` | exact |
| `ERzeroToMany` | `zeroOrMany` | `zeroOrMany` | exact |
| `ERmany` | `oneOrMany` | `oneOrMany` | nearest |

| draw.io `edgeStyle` | Routing | Fit |
| --- | --- | --- |
| absent | `straight` | exact |
| `none` | `straight` | exact |
| `orthogonalEdgeStyle` | `orthogonal` | exact |
| `elbowEdgeStyle` | `orthogonal` | exact |
| `segmentEdgeStyle` | `orthogonal` | exact |
| `sideToSideEdgeStyle` | `orthogonal` | exact |
| `topToBottomEdgeStyle` | `orthogonal` | exact |
| `entityRelationEdgeStyle` | `orthogonal` | nearest |
| `isometricEdgeStyle` | `orthogonal` | nearest |
| `loopEdgeStyle` | `orthogonal` | nearest |
| any of them with `curved=1` | `curved` | exact |

**Groups.** A vertex that holds other vertices, or a container, is a frame with its members, their places made absolute; a swimlane is a titled frame. A draw.io group (the `group` style) is a group that is not drawn. A collapsed container is a collapsed frame. A container whose shape is not a box is drawn as a frame, with an `approximate-container` warning.

**Layers.** Every layer is read, in order, as one; a hidden layer's cells are hidden and a locked layer's locked, and more than one layer gives one `layers-flattened` note. A hidden cell (`visible="0"`) is hidden, and one inside a hidden container too.

**Pages.** One page is read: the first, or the one `page` names. When the file has more, an `other-pages` warning names the others.

**Links.** A link on an `object` is the node's link when it is `http`, `https`, `mailto` or relative; any other is left out with a warning. Links on lines and frames, tooltips and placeholders are not carried.

## Warning codes

Each warning has a stable `code`, a `severity` (`warning` when something drawn is lost or guessed, `info` when what is drawn does not change), a `message` in words, and the `id` of the cell it is about when there is one.

| Code | Severity | What it means |
| --- | --- | --- |
| `approximate-shape` | warning | A shape drawn as the nearest built-in. |
| `unknown-shape` | warning | A shape the table does not have, drawn as a rectangle; the message names it. |
| `image-not-carried` | warning | A picture drawn as a plain rectangle. |
| `approximate-container` | warning | A container whose shape is not a box, drawn as a frame. |
| `style-dropped` | warning | Style the document has no place for, named in the message. |
| `invalid-value` | warning | A colour or number that could not be read; the default is used. |
| `formatting-reduced` | warning | HTML labels reduced to text and line breaks; once per document. |
| `truncated` | warning | A label longer than the document allows, cut. |
| `approximate-head` | warning | An arrowhead drawn as the nearest built-in, or one the table does not have, drawn as the default. |
| `approximate-routing` | warning | A line style drawn with the nearest routing. |
| `connection-point-dropped` | warning | A fixed connection point not on a side, or on a frame, left to the router. |
| `free-end` | warning | A line with an end attached to nothing, left out. |
| `end-moved` | warning | A line's end on a row or a table cell, attached to the box. |
| `labels-joined` | warning | Several labels at one place along a line, joined. |
| `layers-flattened` | info | More than one layer, read as one. |
| `other-pages` | warning | More than one page; the others are named. |
| `page-not-found` | warning | The page asked for is not in the file; the first is read. |
| `page-unreadable` | warning | A compressed page that could not be inflated. |
| `malformed-xml` | warning | The XML ends early or its tags do not match; what could be read was read. |
| `duplicate-id` | info | Two cells with one id; the second was given another. |
| `renamed-id` | info | A cell with no id, or one too long, given another. |
| `parent-cycle` | warning | A cell inside itself through its parents, read at the top. |
| `unsafe-link` | warning | A link that is not http, https, mailto or relative, left out. |
| `unsupported-feature` | either | Something the document cannot express: a tooltip (info), placeholders, a link on a line or a frame. |
| `value-clamped` | warning | A position or size beyond the document's limits, brought within them. |
| `too-many-warnings` | info | More warnings than are listed; the last counts the rest. |
| `internal-error` | either | The reader failed and read nothing (warning), or the document had to be repaired (info). |

## What it does not do

- It does not write draw.io files.
- It does not read Visio or Lucidchart files, draw.io's shape libraries, or diagrams embedded in a PNG or SVG export.
- It reads one page at a time.
- It does not draw pictures, rotation, gradients, shadows or rich text inside labels.
