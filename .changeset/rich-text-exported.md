---
'@drawsmith/export': minor
---

Exports labels in several looks. `flattenSvg` keeps each run of a line as a `<tspan>` of its own, a stretch of characters the bundled family lacks a run of its own beside it with the same look, never a run inside a run, and leaves a run in italic to an oblique face rather than skewing its line. The package now ships oblique faces of Fustat and Inter Arabic in `dist/fonts` (`Fustat-Italic.ttf`, `Fustat-BoldItalic.ttf` and the rest): every outline leant as a browser leans an upright face, with the same advances. The server PNG entry draws with them when a picture holds a run in italic, and the wasm entry makes them in memory from the bundled fonts it is given. The PDF sets each run in its own weight, slant, size and colour, draws lines under and through runs, and writes a run's link as a link of its own. `checkFlatSvg` now names a run left inside another.
