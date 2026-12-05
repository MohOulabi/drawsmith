---
'@drawsmith/core': minor
---

Measures labels in several looks. A label's runs are broken into lines where its plain text breaks, each line measured stretch by stretch of one face, with a zero width joiner measured and drawn on both sides of an edge where an Arabic letter joins across a change of face, so the letters keep their joined forms in every engine. A line holding a larger run or another face takes its own height. `@drawsmith/core/text` gains `wrapRanges`, the same line breaking by offsets of the text with any width function of a stretch.
