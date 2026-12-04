---
'@drawsmith/cli': patch
---

`drawsmith --help` and `drawsmith render --help` now say that `render` draws SVG, PNG or PDF, and which file each gives (`flow.svg`, `flow.png` with `--to png`, `flow.pdf` with `--to pdf`). They said it wrote SVG files only. The README's `render` section says the same, with `--paper` and PDF output.
