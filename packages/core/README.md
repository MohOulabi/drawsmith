# @drawsmith/core

The whole Drawsmith engine, with no React and no DOM: the document and everything that lays it out, routes it, renders it to an SVG string, and reads and writes Mermaid. Built so far: the document model, schema v1 with strict validation and its JSON Schema (`@drawsmith/core/schema.json`), and deterministic text measurement (`@drawsmith/core/text`, described in [src/text/README.md](src/text/README.md)).
