# Working on @drawsmith/export

Notes for changing this package inside the repository. Run these from `packages/export`, after `bun run build` at the root.

```sh
bun run test               # unit tests, the corpus in every colors mode, golden flat SVGs, the PNG entries
bun run check:determinism  # the same flat SVG in Node, Bun and headless Chrome, and the same PNG bytes in Node and Bun
bun run check:pixels       # each PNG of the server entry against Chrome's picture of the original, and wasm against server
bun run stock-take         # what renderSvg writes, against what resvg draws wrongly
bun run pixel-hashes       # record the pixel hashes of the small diagrams the tests hold, for this machine
```

The pixel comparison writes a page of the worst cases to `.check/compare/index.html`. Both browser checks skip when Chrome is not found. Set `CHROME_PATH` to point at one.

The tests hold a few small diagrams to a hash of their decoded pixels, recorded for each platform in `src/node/__golden__/pixels.json`. On a platform with none recorded they are skipped. After a deliberate change to drawing, fonts or resvg, look at the comparison page, then run `bun run pixel-hashes` and commit the file.

The golden flat SVGs in `src/flatten/__golden__` flatten core's goldens. Update them with `bun run test -u` and look at what changed before you commit.
