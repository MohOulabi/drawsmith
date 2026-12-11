# @drawsmith/core

The whole Drawsmith engine, with no React and no DOM: the document and everything that lays it out, routes it, renders it to an SVG string, reads and writes Mermaid and draw.io files, and reads PlantUML. It runs in Node, Bun, workers and browsers, and the same input gives the same bytes in each.

```ts
import { renderDiagram } from '@drawsmith/core/render';

const result = await renderDiagram('flowchart LR\n  A --> B', { colors: 'light' });
if (result.status === 'ok') console.log(result.svg);
```

Each part is an entry of its own, so an app bundles only what it imports:

| Entry | What it holds |
| --- | --- |
| `@drawsmith/core` | The document types, `coerceDoc` (any JSON repaired into a valid document), the shapes (`shapeRegistry` turns a list of your own into what the drawing steps look shapes up in), the types of your own layouts and rules with `runRules`, `describeDoc` and the text measurer interface with `wrap` |
| `@drawsmith/core/edit` | Everything that changes a document: ops, the commands, the store with its history, and `EditingOptions`, the options every editor takes |
| `@drawsmith/core/validate` | `validateDoc`, strict validation against schema v1; `@drawsmith/core/schema.json` and `ops.schema.json` are its JSON Schemas |
| `@drawsmith/core/text` | Deterministic text measurement over metric tables; each face is `@drawsmith/core/text/faces/*` |
| `@drawsmith/core/svg` | `measure`, `buildScene` and `renderSvg`: a document to sizes, to a scene of plain records, to an SVG string; the theme; and `DrawingOptions`, the options everything that draws takes |
| `@drawsmith/core/svg/selection` | `selectionScene`, the scene of part of a diagram |
| `@drawsmith/core/layout` | `layoutDoc`: ELK, loaded on demand and run in the worker `@drawsmith/core/layout/elk-worker`, or the sequence, radial and keeper layouts, loaded on demand |
| `@drawsmith/core/routing` | `routeDoc`, the orthogonal edge router over boxes already placed; `@drawsmith/core/routing/edit` keeps one router for an editing session |
| `@drawsmith/core/diagram-index` | `createDiagramIndex`: what is under a point, inside a rectangle or in view |
| `@drawsmith/core/graph` | `readGraph`: a document read as a graph, for a program that runs what is drawn: the edges at each node by the points they leave and arrive at, the starts and ends (with `hasIns`, the nodes waiting for a line in apart from the starts), what no start reaches, the edges that close loops and an order to walk (see [Run what you drew](https://github.com/MohOulabi/drawsmith/blob/main/examples/workflow/README.md)) |
| `@drawsmith/core/kind-kit` | What writing a diagram kind of your own takes. `between` and `slide` write a move, for things that land in a gap and things that slide along one axis. `placed`, `nearestTo`, `turnAt`, `readingOrder`, `aroundPoints`, `fillWord`, `treeOf` and `rolesIn` are the small sums a kind's layout and moves are made of. `describeKind` says what a kind brings as plain data, for docs, a prompt or a tool of your own |
| `@drawsmith/core/kind-kit/test` | `testKind`: your kind asked what an editor asks it, with no browser and no test runner. `.checks()` runs the standard set and throws an error naming each one that failed (see [the kinds example](https://github.com/MohOulabi/drawsmith/tree/main/examples/kinds)) |
| `@drawsmith/core/kinds` | `mindMap` and `sequence`: the library's mind map and sequence diagram as diagram kinds. Give `mindMap` to an editor for its plus handles, and start a mind map or a sequence diagram of your own from either |
| `@drawsmith/core/mermaid` | `fromMermaid`, every Mermaid type read at once; `@drawsmith/core/mermaid/load` gives the same as a promise, loading one reader per type; `@drawsmith/core/mermaid/write` has `toMermaid` |
| `@drawsmith/core/json` | `fromDocText`, a Drawsmith document written as JSON text read into a valid document, whole or while it is still being written: each element of `nodes`, `edges` and `groups` is given once it is whole and keeps its id and its fields as the text grows. The viewer and an editor's writing load it for a `source` that starts with `{` |
| `@drawsmith/core/drawio` | `fromDrawio`, a draw.io (diagrams.net) file, compressed or not, read into a document with its places, and what could not be carried as warnings; see "Open draw.io files" in the docs; `@drawsmith/core/drawio/write` has `toDrawio`, a document written as a draw.io file laid out as its picture is, with what draw.io cannot hold as warnings; see "Write draw.io files" |
| `@drawsmith/core/plantuml` | `fromPlantUML`, PlantUML sequence, class, activity, state, component, deployment, use case, entity, mind map and work breakdown diagrams read into a document, and what could not be carried as warnings; `@drawsmith/core/plantuml/load` gives the same as a promise, loading one reader per type; see "Open PlantUML" in the docs |
| `@drawsmith/core/render` | `renderDiagram`: Mermaid text or a document to an SVG string in one call, for servers and build steps |
| `@drawsmith/core/font-set/mono` | `MONO_FONT_SET`: an optional font set of Cascadia Mono at 400, 500, 600 and 700, for the `mono` key. Give it as `fontSet` and text set in `mono` is measured and drawn alike on a page, in PNG and in PDF, Arabic included. Nothing loads it unless you import it |

Pages that draw need `@drawsmith/core/theme.css` and `@drawsmith/core/fonts.css`. Entries under `@drawsmith/core/internal/` are loaded by other entries and are not for hosts.

## What a person may do

The store holds the editor's policy, given to `createDiagramStore` (and to every editor in React) under three names:

- `abilities`, six switches, each on unless given as `false`: `move`, `resize`, `rotate`, `connect`, `editText` and `delete`. While a switch is off, the built-in commands `ABILITY_COMMANDS` lists under it give no ops (`patch` by the fields it sets, in `PATCH_FIELDS`), so every control built on them turns off by itself.
- `readOnly`: every ability off, and nothing a person does changes the document. No command run through `store.run` gives ops, a host's included, and undo and redo do nothing.
- `canConnect`, asked about each connection `connect`, `reconnect` and `connectSelected` would make, answering `true`, `false` or `{ allowed, reason }`.

A locked element is one no ability applies to. `store.setPolicy` changes the policy in place.

`store.run` obeys the editor's policy (`locked`, `abilities`, `readOnly`, and whatever it later includes); a program's own edits use `applyOps`, or `store.run` with `ignorePolicy`.

## Your own shapes in an export

A shape of your own is a definition named `custom:<name>`, given as `shapes` to everything that draws. What becomes of it when a diagram leaves the product depends on the format, which is one of three grades:

- **Whole.** The product's own JSON keeps everything: the shape's name, the ports its lines end at, your settings under the node's `meta`. A reader that has not been given the definition draws a rectangle and keeps the name, so the file comes back to you unharmed. SVG and PNG are pictures of what is drawn, your shapes' outlines and parts included.
- **Nearest, with what was lost listed.** Mermaid has a fixed set of shapes. `toMermaid(doc, { shapes })` writes each of yours as its **stand-in**, the built-in its definition names (`standIn: 'diamond'`; a rectangle without one, or without the definition), keeps labels and connections, and says what it could not carry in one `stand-in` warning per shape: its `hostShape` names the stand-in, the shape's nodes, those whose settings under `meta` are lost and those whose lines ended at the shape's own named points (they end on the stand-in's nearest side, as a line naming a port its shape lacks always does). In every type with classes the shape's name travels as the class `drawsmith-custom-<name>`, which `fromMermaid` turns back into the shape, so a round trip keeps the shape though not its settings; sequence and architecture diagrams have no classes, and their warning says the name is lost too.
- **Your own.** A format of yours, such as that of the engine that runs a workflow, is an exporter you write and give the editor beside its own.

The stand-in is part of the definition, not of the document: a document read where the definition is absent cannot know it, and draws the rectangle every unknown shape is drawn as. Give the definitions to whatever reads your documents, and they draw your shapes.

## Documents from other releases

The format is at version 1, and later releases add optional fields to it without a new version. `coerceDoc` is how any release reads a document, so that one written by a newer release survives being opened, edited and saved by an older one:

- A field it does not know, or a value it does not know in a closed list (a shape, an arrowhead, a colour name), is kept under the element's `meta.$drawsmith`, in the element's own shape: `{ "meta": { "$drawsmith": { "shape": "blob", "style": { "bevel": true } } } }`. The field takes its default meanwhile.
- When an item of a list (`waypoints`, `branches`, `compartments`) holds a field or a value it does not know, the whole list is kept there as written, once, beside the list read from it.
- An edge whose end names another edge is left out of the drawing and kept under the document's `meta.$drawsmith.edges` as `{ "at": <its place in the list>, "edge": { ... } }`.
- A value of the wrong type for a field it knows is dropped, as before: the format never widens a field's type, it adds a sibling field.

A release that knows a kept field or value puts it back (note `lifted-kept-value`). This is the one change `coerceDoc` makes to a document that is otherwise valid. When the element has a value of its own for the field, an older editor set it since, so the element's value wins and the kept one is dropped (`dropped-kept-value`); a kept list comes back only while the element's list still matches it, item by item, and is dropped otherwise; a kept edge comes back once both its ends name a node or a group, and is dropped once an end names nothing at all. Whatever a release still cannot read stays exactly as it is, with no note, so reading a document twice gives the same bytes as reading it once, and a document with nothing kept comes back unchanged. `validateDoc` stays strict and refuses unknown fields.

Which closed lists may gain values in a minor release (shapes, arrowheads, routings, warning and note codes, scene parts and the rest), what code should do with a value it does not know, and which names are reserved, is in [COMPATIBILITY.md](https://github.com/MohOulabi/drawsmith/blob/main/COMPATIBILITY.md).
