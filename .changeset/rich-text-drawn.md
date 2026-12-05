---
'@drawsmith/core': minor
'@drawsmith/react': minor
---

Draws labels in several looks. A line of text in the scene may carry `runs` (`SceneTextRun`: its text with any of `fill`, `fontFamily`, `fontSize`, `fontWeight`, `fontStyle`, `textDecoration` and `href`), which `renderSvg`, `SceneSvg`, `<Diagram>` and the canvas write as `<tspan>` elements in the line's `<text>`, a linked run in its own `<a>`. An element's own `style.italic`, `underline` and `strikethrough` are drawn too (`SceneText.textDecoration`), and lines are drawn solid across the letters (`text-decoration-skip-ink: none`). A node with a link of its own and a linked run writes that line beside its link rather than inside it, since a link may not hold another. The canvas and the far drawing never draw a run's link. A document with no runs draws byte for byte as before. `labelRuns`, `fromLabelRuns` and `toLabelRuns` are no longer listed as not drawn.
