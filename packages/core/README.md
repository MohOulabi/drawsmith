# @drawsmith/core

The whole Drawsmith engine, with no React and no DOM: the document and everything that lays it out, routes it, renders it to an SVG string, and reads and writes Mermaid. It runs in Node, Bun, workers and browsers, and the same input gives the same bytes in each.

```ts
import { renderDiagram } from '@drawsmith/core/render';

const result = await renderDiagram('flowchart LR\n  A --> B', { colors: 'light' });
if (result.status === 'ok') console.log(result.svg);
```

Each part is an entry of its own, so an app bundles only what it imports:

| Entry | What it holds |
| --- | --- |
| `@drawsmith/core` | The document types, `coerceDoc` (any JSON repaired into a valid document), the shape registry, `describeDoc` and the text measurer interface with `wrap` |
| `@drawsmith/core/edit` | Everything that changes a document: ops, the commands, the store with its history |
| `@drawsmith/core/validate` | `validateDoc`, strict validation against schema v1; `@drawsmith/core/schema.json` and `ops.schema.json` are its JSON Schemas |
| `@drawsmith/core/text` | Deterministic text measurement over metric tables; each face is `@drawsmith/core/text/faces/*` (see [src/text/README.md](src/text/README.md)) |
| `@drawsmith/core/svg` | `measure`, `buildScene` and `renderSvg`: a document to sizes, to a scene of plain records, to an SVG string; and the theme |
| `@drawsmith/core/svg/selection` | `selectionScene`, the scene of part of a diagram |
| `@drawsmith/core/layout` | `layoutDoc`: ELK, loaded on demand and run in the worker `@drawsmith/core/layout/elk-worker`, or the sequence, radial and keeper layouts, loaded on demand |
| `@drawsmith/core/routing` | `routeDoc`, the orthogonal edge router over boxes already placed; `@drawsmith/core/routing/edit` keeps one router for an editing session |
| `@drawsmith/core/diagram-index` | `createDiagramIndex`: what is under a point, inside a rectangle or in view |
| `@drawsmith/core/mermaid` | `fromMermaid`, every Mermaid type read at once; `@drawsmith/core/mermaid/load` gives the same as a promise, loading one reader per type; `@drawsmith/core/mermaid/write` has `toMermaid` |
| `@drawsmith/core/render` | `renderDiagram`: Mermaid text or a document to an SVG string in one call, for servers and build steps |

Pages that draw need `@drawsmith/core/theme.css` and `@drawsmith/core/fonts.css`. Entries under `@drawsmith/core/internal/` are loaded by other entries and are not for hosts.
