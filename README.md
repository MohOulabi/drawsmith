# Drawsmith

A headless diagram engine for React that AI can write and people can edit.

Drawsmith renders flowcharts, sequence, class, ER and state diagrams, mind maps, org charts and network diagrams as SVG, from Mermaid or from its own JSON document. The same component views a diagram or edits it, with a toolbar, palette and inspector you can restyle or replace. An MCP server, a CLI and an AI kit let models and pipelines create, change and render diagrams. The engine itself has no React and no DOM, so it runs in Node, workers and browsers alike.

**Pre-release.** Nothing is published to npm yet, and the document format and APIs may still change.

## Packages

| Package | What it holds |
| --- | --- |
| `@drawsmith/core` | The engine, with no React and no DOM: the document and everything that lays it out, routes it, renders it to an SVG string, and reads and writes Mermaid |
| `@drawsmith/react` | The `Diagram` view, the `Drawsmith.*` editing parts, hooks and the default UI parts |
| `@drawsmith/export` | PNG and PDF from SVG, through resvg on servers and canvas in browsers |
| `@drawsmith/markdown` | A remark and rehype plugin that renders `mermaid` and `drawsmith` code blocks at build time |
| `@drawsmith/cli` | `render`, `convert`, `check` and `layout` for files and globs |
| `@drawsmith/mcp` | An MCP server over stdio, plus an HTTP handler to mount in any app |
| `@drawsmith/icons` | Lucide and Phosphor icons, Iconify sets and a loader for cloud icon sets |

## Working on it

Needs [Bun](https://bun.sh) 1.4 and Node 22.

```sh
bun install
bun run build        # every package, into dist/
bun run test         # vitest in every package
bun run type-check
bun run lint         # Biome; `bun run format` fixes what it can
```

The checks CI runs after those, each a root script:

| Command | What it checks |
| --- | --- |
| `bun run check:packages` | Each package as npm would publish it (`publint`, `attw`) |
| `bun run check:size` | Gzipped size of every entry point and self-contained module against its budget (build first) |
| `bun run check:licences` | Every installed dependency's licence against `scripts/licence-policy.json` |
| `bun run check:graph` | Declared dependencies between packages, and the boundaries of the modules inside them |

## Licence

MIT. The bundled font, Inter Arabic (Inter 4.1 merged with Noto Sans Arabic 2.013), is under the SIL Open Font License 1.1; both licence texts are in `packages/core/fonts/`.
